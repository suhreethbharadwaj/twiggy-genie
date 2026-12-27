import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import {
  formatSseEvent,
  InMemoryConversationStore,
  streamGenieChat,
  type AgentStreamEvent
} from "@twiggy/agent";
import { prisma } from "@twiggy/database";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { AppError } from "../middleware/error-handler.js";
import { validateBody } from "../middleware/validate.js";
import { signGenieChatProof } from "../utils/chat-proof.js";
import { hashConfirmationToken } from "../utils/tokens.js";

const chatRequestSchema = z.object({
  message: z.string().trim().min(1, "Message is required.").max(2000),
  conversationId: z.string().trim().min(1).max(120).optional(),
  selectedCity: z.string().trim().min(1).max(60).optional()
});

const confirmPreviewActionSchema = z.object({
  confirmationToken: z.string().trim().min(10, "confirmationToken is required.")
});

// Per-process conversation store strictly keyed by userId:conversationId.
const sharedConversationStore = new InMemoryConversationStore();

function summarizeToolOutput(toolName: string, output: unknown): unknown {
  if (!output || typeof output !== "object") {
    return output;
  }
  const obj = output as Record<string, unknown>;
  if (toolName === "search_restaurants" && Array.isArray(obj.restaurants)) {
    return {
      total: obj.total,
      restaurants: obj.restaurants.slice(0, 6)
    };
  }
  if ((toolName === "get_menu" || toolName === "search_dishes") && Array.isArray(obj.dishes)) {
    return {
      total: obj.total,
      ...(obj.restaurant ? { restaurant: obj.restaurant } : {}),
      ...(obj.appliedDiet ? { appliedDiet: obj.appliedDiet } : {}),
      ...(obj.appliedExcludedAllergens
        ? { appliedExcludedAllergens: obj.appliedExcludedAllergens }
        : {}),
      dishes: obj.dishes.slice(0, 8)
    };
  }
  return output;
}

export function createAgentRouter(jwtSecret?: string): Router {
  const router = Router();
  router.use(requireAuth(jwtSecret));

  router.get("/conversations", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const conversations = await sharedConversationStore.listByUser(userId);
      res.status(200).json({
        data: {
          conversations: conversations.map((c) => ({
            conversationId: c.conversationId,
            messageCount: c.messages.length,
            lastMessage: c.messages[c.messages.length - 1]?.content.slice(0, 120) ?? "",
            updatedAt: c.updatedAt
          }))
        }
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/conversations/:id", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const conversationId = String(req.params.id ?? "");
      const state = await sharedConversationStore.get(userId, conversationId);
      if (!state) {
        throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found.");
      }
      res.status(200).json({ data: state });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Explicit USER action inside Genie Chat confirming a previewed order summary.
   * This endpoint is NOT exposed as an MCP tool — the LLM cannot forge user confirmation.
   */
  router.post(
    "/conversations/:id/confirm-preview",
    validateBody(confirmPreviewActionSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.user!.userId;
        const conversationId = String(req.params.id ?? "");
        const body = req.body as z.infer<typeof confirmPreviewActionSchema>;
        const tokenHash = hashConfirmationToken(body.confirmationToken);
        const now = new Date();

        const confirmation = await prisma.orderConfirmation.findUnique({ where: { tokenHash } });
        if (!confirmation || confirmation.userId !== userId) {
          throw new AppError(404, "CONFIRMATION_NOT_FOUND", "Order confirmation not found.");
        }
        if (confirmation.channel !== "genie_chat" || confirmation.conversationId !== conversationId) {
          throw new AppError(
            403,
            "CONVERSATION_MISMATCH",
            "Confirmation token does not belong to this active Genie Chat conversation."
          );
        }
        if (confirmation.consumedAt !== null || confirmation.orderId !== null) {
          throw new AppError(409, "TOKEN_ALREADY_USED", "This confirmation token was already used.");
        }
        if (confirmation.expiresAt.getTime() <= now.getTime()) {
          throw new AppError(410, "CONFIRMATION_EXPIRED", "Order confirmation has expired. Preview again.");
        }

        const updated = await prisma.orderConfirmation.update({
          where: { id: confirmation.id },
          data: { chatConfirmedAt: confirmation.chatConfirmedAt ?? now }
        });

        res.status(200).json({
          data: {
            confirmed: true,
            conversationId,
            requiresExtraApproval: updated.requiresExtraApproval,
            highValueApproved: updated.highValueApprovedAt !== null,
            expectedTotalInr: updated.expectedTotalInr
          }
        });
      } catch (error) {
        next(error);
      }
    }
  );

  /**
   * Separate explicit SECOND USER action inside Genie Chat approving orders above Rs. 2,000.
   * Only accepted after `confirm-preview` has already been explicitly clicked.
   */
  router.post(
    "/conversations/:id/approve-high-value",
    validateBody(confirmPreviewActionSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.user!.userId;
        const conversationId = String(req.params.id ?? "");
        const body = req.body as z.infer<typeof confirmPreviewActionSchema>;
        const tokenHash = hashConfirmationToken(body.confirmationToken);
        const now = new Date();

        const confirmation = await prisma.orderConfirmation.findUnique({ where: { tokenHash } });
        if (!confirmation || confirmation.userId !== userId) {
          throw new AppError(404, "CONFIRMATION_NOT_FOUND", "Order confirmation not found.");
        }
        if (confirmation.channel !== "genie_chat" || confirmation.conversationId !== conversationId) {
          throw new AppError(
            403,
            "CONVERSATION_MISMATCH",
            "Confirmation token does not belong to this active Genie Chat conversation."
          );
        }
        if (confirmation.consumedAt !== null || confirmation.orderId !== null) {
          throw new AppError(409, "TOKEN_ALREADY_USED", "This confirmation token was already used.");
        }
        if (confirmation.expiresAt.getTime() <= now.getTime()) {
          throw new AppError(410, "CONFIRMATION_EXPIRED", "Order confirmation has expired. Preview again.");
        }
        if (!confirmation.chatConfirmedAt) {
          throw new AppError(
            403,
            "EXPLICIT_CHAT_CONFIRMATION_REQUIRED",
            "First confirm the order summary before approving the high-value amount."
          );
        }

        await prisma.orderConfirmation.update({
          where: { id: confirmation.id },
          data: {
            highValueApprovedAt: confirmation.highValueApprovedAt ?? now,
            extraApprovedAt: confirmation.extraApprovedAt ?? now
          }
        });

        res.status(200).json({
          data: {
            approved: true,
            conversationId,
            expectedTotalInr: confirmation.expectedTotalInr
          }
        });
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    "/chat",
    validateBody(chatRequestSchema),
    async (req: AuthenticatedRequest, res) => {
      const userId = req.user!.userId;
      const bearerToken = req.bearerToken;
      const body = req.body as z.infer<typeof chatRequestSchema>;

      if (!bearerToken) {
        res.status(401).json({
          error: {
            code: "UNAUTHORIZED",
            message: "Verified Bearer token is required for agent chat."
          }
        });
        return;
      }

      // Resolve stable conversationId up front so the signed chat proof binds to this exact chat.
      const conversationId = body.conversationId?.trim() || randomUUID();
      const genieChatProof = signGenieChatProof({ userId, conversationId }, jwtSecret);

      // Configure SSE streaming headers immediately.
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();

      const abortController = new AbortController();
      let closed = false;

      const writeEvent = (event: AgentStreamEvent) => {
        if (closed || res.writableEnded) {
          return;
        }
        res.write(formatSseEvent(event));
      };

      res.on("close", () => {
        closed = true;
        abortController.abort();
      });

      try {
        await streamGenieChat({
          userId,
          bearerToken,
          genieChatProof,
          message: body.message,
          activeCity: body.selectedCity,
          conversationId,
          conversationStore: sharedConversationStore,
          abortSignal: abortController.signal,
          env: {
            ...(process.env.GEMINI_API_KEY ? { GEMINI_API_KEY: process.env.GEMINI_API_KEY } : {}),
            ...(process.env.GEMINI_MODEL ? { GEMINI_MODEL: process.env.GEMINI_MODEL } : {}),
            ...(process.env.MCP_URL ? { MCP_URL: process.env.MCP_URL } : {})
          },
          onEvent: (event) => {
            if (event.type === "tool-result") {
              writeEvent({
                type: "tool-result",
                toolName: event.toolName,
                output: summarizeToolOutput(event.toolName, event.output)
              });
            } else {
              writeEvent(event);
            }
          }
        });
      } catch (error) {
        if (!abortController.signal.aborted) {
          writeEvent({
            type: "error",
            message:
              error instanceof Error
                ? error.message
                : "An unexpected error occurred while processing your message."
          });
          writeEvent({ type: "done" });
        }
      } finally {
        if (!res.writableEnded) {
          res.end();
        }
      }
    }
  );

  return router;
}
