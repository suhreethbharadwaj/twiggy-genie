import { randomUUID } from "node:crypto";
import { stepCountIs, streamText, type ModelMessage } from "ai";
import { loadAgentEnv, type AgentEnv } from "./config/env.js";
import { createMcpToolSession } from "./mcp/client.js";
import { GENIE_SYSTEM_PROMPT_FOUNDATION } from "./prompts/system.js";
import { getGeminiModel } from "./providers/gemini.js";
import {
  InMemoryConversationStore,
  type ConversationMessage,
  type ConversationState,
  type ConversationStore
} from "./state/conversation.js";
import type { AgentStreamEvent } from "./streaming/stream-handler.js";

const MAX_AGENT_STEPS = 8;
const MAX_HISTORY_MESSAGES = 24;

export interface StreamGenieChatOptions {
  userId: string;
  bearerToken: string;
  genieChatProof?: string;
  message: string;
  activeCity?: string;
  conversationId?: string;
  env?: Partial<AgentEnv>;
  conversationStore?: ConversationStore;
  abortSignal?: AbortSignal;
  onEvent?: (event: AgentStreamEvent) => void;
}

export interface RunGenieChatResult {
  conversationId: string;
  text: string;
  toolCalls: Array<{ toolName: string; input: unknown }>;
  toolResults: Array<{ toolName: string; output: unknown }>;
  events: AgentStreamEvent[];
}

function toModelMessages(messages: ConversationMessage[]): ModelMessage[] {
  return messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .slice(-MAX_HISTORY_MESSAGES)
    .map((m) => {
      const ctx = m.metadata?.toolContextSummary;
      const content =
        m.role === "assistant" && typeof ctx === "string" && ctx.length > 0
          ? `${m.content}\n\n[Previous tool results: ${ctx}]`
          : m.content;
      return {
        role: m.role as "user" | "assistant",
        content
      };
    });
}

function buildToolContextSummary(
  toolResults: Array<{ toolName: string; output: unknown }>
): string {
  const parts: string[] = [];
  for (const entry of toolResults) {
    if (!entry.output || typeof entry.output !== "object") continue;
    const obj = entry.output as Record<string, unknown>;
    if (entry.toolName === "search_restaurants" && Array.isArray(obj.restaurants)) {
      const rList = (obj.restaurants as Array<{ id?: string; name?: string; city?: string }>)
        .slice(0, 6)
        .map((r) => `${r.id ?? "?"}:${r.name ?? "?"}(${r.city ?? "?"})`);
      if (rList.length > 0) parts.push(`restaurants=[${rList.join(", ")}]`);
    }
    if (
      (entry.toolName === "get_menu" || entry.toolName === "search_dishes") &&
      Array.isArray(obj.dishes)
    ) {
      const dList = (
        obj.dishes as Array<{
          id?: string;
          name?: string;
          price?: number;
          restaurant?: { name?: string };
        }>
      )
        .slice(0, 8)
        .map(
          (d) =>
            `${d.id ?? "?"}:${d.name ?? "?"} ₹${d.price ?? "?"}${
              d.restaurant?.name ? ` @ ${d.restaurant.name}` : ""
            }`
        );
      if (dList.length > 0) parts.push(`dishes=[${dList.join(", ")}]`);
    }
    if (entry.toolName === "manage_cart" && obj.cart && typeof obj.cart === "object") {
      const cart = obj.cart as { items?: Array<{ id?: string; dishId?: string; dishName?: string; quantity?: number }> };
      if (Array.isArray(cart.items) && cart.items.length > 0) {
        const cList = cart.items.map(
          (i) => `${i.id ?? "?"}/${i.dishId ?? "?"}:${i.dishName ?? "?"} x${i.quantity ?? 1}`
        );
        parts.push(`cart=[${cList.join(", ")}]`);
      }
    }
  }
  return parts.join("; ").slice(0, 1200);
}

function buildFallbackSummaryFromTools(
  toolResults: Array<{ toolName: string; output: unknown }>
): string {
  for (let i = toolResults.length - 1; i >= 0; i -= 1) {
    const entry = toolResults[i]!;
    if (!entry.output || typeof entry.output !== "object") {
      continue;
    }
    const obj = entry.output as Record<string, unknown>;

    if (entry.toolName === "preview_order" && typeof obj.totalInr === "number") {
      return `Here is your order preview (Total: ₹${obj.totalInr}). Please review the summary card below and confirm explicitly inside Genie Chat before placing the order.`;
    }
    if (entry.toolName === "manage_cart" && obj.cart && typeof obj.cart === "object") {
      const cart = obj.cart as { itemCount?: number; subtotalInr?: number };
      return `I updated your cart (${cart.itemCount ?? 0} item(s), subtotal ₹${cart.subtotalInr ?? 0}). Would you like to add anything else or preview your order?`;
    }
    if (
      (entry.toolName === "get_menu" || entry.toolName === "search_dishes") &&
      Array.isArray(obj.dishes)
    ) {
      if (obj.dishes.length === 0) {
        return "I couldn't find matching safe dishes with those filters. Would you like to try a different cuisine, city, or budget?";
      }
      const preview = (obj.dishes as Array<{ name?: string; price?: number }>)
        .slice(0, 5)
        .map((d) => `• **${d.name ?? "Dish"}** — ₹${d.price ?? "?"}`)
        .join("\n");
      return `Here are the matching safe options I found:\n${preview}\n\nTap **+ Add to cart** on any dish card, or let me know which one you'd like to add!`;
    }
    if (entry.toolName === "search_restaurants" && Array.isArray(obj.restaurants)) {
      if (obj.restaurants.length === 0) {
        return "I couldn't find any open restaurants matching that search. Which city or cuisine would you like to try?";
      }
      const preview = (obj.restaurants as Array<{ name?: string; city?: string; rating?: number }>)
        .slice(0, 5)
        .map((r) => `• **${r.name ?? "Restaurant"}** (${r.city ?? ""}, ★ ${r.rating ?? "-"})`)
        .join("\n");
      return `Here are matching restaurants:\n${preview}\n\nSelect a restaurant card below to view its menu!`;
    }
    if (entry.toolName === "track_order" && typeof obj.status === "string") {
      return `Your order status is **${obj.status}**.`;
    }
  }
  return "I finished checking the available options for you. What would you like to do next?";
}

/**
 * Streams a multi-turn Gemini + MCP conversation turn strictly scoped to the
 * authenticated caller's userId and verified Bearer JWT.
 */
export async function streamGenieChat(
  options: StreamGenieChatOptions
): Promise<RunGenieChatResult> {
  const baseEnv = loadAgentEnv();
  const env: AgentEnv = {
    ...baseEnv,
    ...options.env
  };

  const store = options.conversationStore ?? new InMemoryConversationStore();
  const conversationId = options.conversationId?.trim() || randomUUID();
  const events: AgentStreamEvent[] = [];
  const toolCalls: Array<{ toolName: string; input: unknown }> = [];
  const toolResults: Array<{ toolName: string; output: unknown }> = [];

  const emit = (event: AgentStreamEvent) => {
    events.push(event);
    options.onEvent?.(event);
  };

  emit({ type: "conversation", conversationId });

  const existing = await store.get(options.userId, conversationId);
  const nowIso = new Date().toISOString();

  const userMessage: ConversationMessage = {
    id: randomUUID(),
    role: "user",
    content: options.message,
    createdAt: nowIso
  };

  const state: ConversationState = existing ?? {
    conversationId,
    userId: options.userId,
    language: "en",
    messages: [],
    updatedAt: nowIso
  };

  const updatedMessages = [...state.messages, userMessage];
  const systemPrompt = options.activeCity
    ? `${GENIE_SYSTEM_PROMPT_FOUNDATION}\n\nACTIVE SELECTED CITY LOCK: The user currently has "${options.activeCity}" selected as their delivery city. ALWAYS pass city: "${options.activeCity}" to search_restaurants and search_dishes, and show ONLY restaurants and dishes located in "${options.activeCity}" unless the user explicitly asks for another city.`
    : GENIE_SYSTEM_PROMPT_FOUNDATION;
  const model = getGeminiModel(env);
  const session = await createMcpToolSession({
    mcpUrl: env.MCP_URL,
    bearerToken: options.bearerToken,
    genieChatProof: options.genieChatProof
  });

  let fullText = "";

  try {
    const result = streamText({
      model,
      system: systemPrompt,
      messages: toModelMessages(updatedMessages),
      tools: session.tools,
      stopWhen: stepCountIs(MAX_AGENT_STEPS),
      abortSignal: options.abortSignal
    });

    for await (const part of result.fullStream) {
      if (options.abortSignal?.aborted) {
        break;
      }

      if (part.type === "text-delta") {
        const delta = part.text;
        if (delta.length > 0) {
          fullText += delta;
          emit({ type: "text-delta", delta });
        }
      } else if (part.type === "tool-call") {
        const call = { toolName: part.toolName, input: part.input };
        toolCalls.push(call);
        emit({ type: "tool-call", ...call });
      } else if (part.type === "tool-result") {
        const toolResult = { toolName: part.toolName, output: part.output };
        toolResults.push(toolResult);
        emit({ type: "tool-result", ...toolResult });
      } else if (part.type === "error") {
        const message =
          part.error instanceof Error ? part.error.message : String(part.error);
        emit({ type: "error", message });
      }
    }

    // Safety net: if Gemini completed tool calls without emitting final text
    // (e.g. hit step cap), synthesize a deterministic summary from tool outputs
    // so users never receive an empty assistant bubble.
    if (
      !options.abortSignal?.aborted &&
      fullText.trim().length === 0 &&
      toolResults.length > 0 &&
      !events.some((e) => e.type === "error")
    ) {
      const fallback = buildFallbackSummaryFromTools(toolResults);
      fullText = fallback;
      emit({ type: "text-delta", delta: fallback });
    }

    const toolContextSummary = buildToolContextSummary(toolResults);
    const assistantMessage: ConversationMessage = {
      id: randomUUID(),
      role: "assistant",
      content: fullText,
      createdAt: new Date().toISOString(),
      metadata: {
        toolCallsCount: toolCalls.length,
        toolsUsed: Array.from(new Set(toolCalls.map((t) => t.toolName))),
        ...(toolContextSummary ? { toolContextSummary } : {})
      }
    };

    await store.save({
      ...state,
      messages: [...updatedMessages, assistantMessage],
      updatedAt: assistantMessage.createdAt
    });

    emit({ type: "done", conversationId, text: fullText });

    return {
      conversationId,
      text: fullText,
      toolCalls,
      toolResults,
      events
    };
  } finally {
    await session.close();
  }
}

export async function runGenieChat(
  options: Omit<StreamGenieChatOptions, "onEvent">
): Promise<RunGenieChatResult> {
  return streamGenieChat(options);
}
