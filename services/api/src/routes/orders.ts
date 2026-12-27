import { Router } from "express";
import { z } from "zod";
import { prisma } from "@twiggy/database";
import {
  checkAllergenExclusions,
  checkBudgetAndHighValue,
  checkDietaryRestriction,
  evaluateOrderGuardrails,
  type GuardrailViolation
} from "@twiggy/guardrails";
import { HIGH_VALUE_ORDER_THRESHOLD_INR, ORDER_STATUS_VALUES } from "@twiggy/shared";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { AppError } from "../middleware/error-handler.js";
import { validateBody, validateQuery } from "../middleware/validate.js";
import { estimateDeliveryEta } from "../utils/eta.js";
import { getRestaurantAvailability } from "../utils/hours.js";
import { canCancelOrder, canTransitionOrderStatus, ORDER_STATUS_TRANSITIONS } from "../utils/order-status.js";
import { calculateOrderTotals } from "../utils/pricing.js";
import {
  CONFIRMATION_TTL_MINUTES,
  generateConfirmationToken,
  hashConfirmationToken
} from "../utils/tokens.js";
import { GENIE_CHAT_PROOF_HEADER, verifyGenieChatProof } from "../utils/chat-proof.js";

const previewOrderSchema = z.object({
  deliveryAddress: z.string().trim().min(5, "Delivery address must be at least 5 characters.").max(300).optional(),
  deliveryLat: z.number().finite().min(-90).max(90).optional(),
  deliveryLng: z.number().finite().min(-180).max(180).optional()
});

const confirmOrderSchema = z.object({
  confirmationToken: z.string().trim().min(10, "A valid confirmationToken is required."),
  conversationId: z.string().trim().min(1).max(120).optional(),
  confirmHighValue: z.boolean().optional()
});

const cancelOrderSchema = z.object({
  reason: z.string().trim().max(250).optional()
});

const transitionOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUS_VALUES)
});

const listOrdersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0)
});

export function createOrdersRouter(jwtSecret?: string): Router {
  const router = Router();
  router.use(requireAuth(jwtSecret));

  router.post("/preview", validateBody(previewOrderSchema), async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const body = req.body as z.infer<typeof previewOrderSchema>;

      // CRITICAL BUSINESS RULE: Order preview/placement is ONLY allowed from an active Genie Chat session.
      const chatProof = verifyGenieChatProof(req.headers[GENIE_CHAT_PROOF_HEADER], userId, jwtSecret);
      if (!chatProof) {
        throw new AppError(
          403,
          "GENIE_CHAT_REQUIRED",
          "Orders can only be initiated through the Twiggy Genie AI chat interface."
        );
      }

      const [cart, profile] = await Promise.all([
        prisma.cart.findFirst({
          where: { userId, groupOrderId: null },
          include: {
            restaurant: true,
            items: { include: { dish: true }, orderBy: { createdAt: "asc" } }
          },
          orderBy: { createdAt: "asc" }
        }),
        prisma.userProfile.upsert({
          where: { userId },
          create: { userId, diet: "veg", allergens: [], preferredLanguage: "en" },
          update: {}
        })
      ]);

      if (!cart || !cart.restaurant || cart.items.length === 0) {
        throw new AppError(400, "EMPTY_CART", "Your cart is empty. Add items before previewing an order.");
      }

      const deliveryAddress = (body.deliveryAddress ?? profile.defaultAddress ?? "").trim();
      if (deliveryAddress.length < 5) {
        throw new AppError(
          400,
          "DELIVERY_ADDRESS_REQUIRED",
          "Provide a deliveryAddress (or set a defaultAddress in your profile) before previewing an order."
        );
      }

      if (
        (body.deliveryLat !== undefined && body.deliveryLng === undefined) ||
        (body.deliveryLat === undefined && body.deliveryLng !== undefined)
      ) {
        throw new AppError(
          400,
          "INVALID_COORDINATES",
          "Provide both deliveryLat and deliveryLng together, or omit both."
        );
      }

      const availability = getRestaurantAvailability(cart.restaurant);
      if (!availability.isOrderable) {
        throw new AppError(
          409,
          "RESTAURANT_CLOSED",
          availability.isOpen
            ? `Restaurant "${cart.restaurant.name}" is outside its opening hours (${cart.restaurant.openHours} IST).`
            : `Restaurant "${cart.restaurant.name}" is currently closed.`
        );
      }

      // Deterministic server-side pricing from live DB dish prices.
      const itemsSummary = cart.items.map((item) => ({
        dishId: item.dish.id,
        dishName: item.dish.name,
        quantity: item.quantity,
        unitPriceInr: item.dish.price,
        lineTotalInr: item.dish.price * item.quantity,
        prepMinutes: item.dish.prepMinutes,
        vegType: item.dish.vegType,
        jainFriendly: item.dish.jainFriendly,
        allergens: item.dish.allergens
      }));

      const rawSubtotal = itemsSummary.reduce((sum, item) => sum + item.lineTotalInr, 0);
      const pricing = calculateOrderTotals(rawSubtotal);
      const maxPrepMinutes = Math.max(...itemsSummary.map((item) => item.prepMinutes));

      const eta = estimateDeliveryEta({
        maxPrepMinutes,
        restaurantLat: cart.restaurant.lat,
        restaurantLng: cart.restaurant.lng,
        deliveryLat: body.deliveryLat ?? null,
        deliveryLng: body.deliveryLng ?? null
      });

      // Evaluate dietary, allergen, and budget rules deterministically.
      const violations: GuardrailViolation[] = [];
      for (const item of cart.items) {
        const dietError = checkDietaryRestriction(item.dish, profile.diet);
        if (dietError) {
          violations.push(dietError);
        }
        violations.push(...checkAllergenExclusions(item.dish, profile.allergens));
      }
      violations.push(
        ...checkBudgetAndHighValue({
          orderTotalInr: pricing.totalInr,
          budgetLimitInr: profile.budgetPerOrderInr,
          highValueConfirmed: true // High-value flag returned separately so user can explicitly approve at confirm time.
        })
      );

      if (violations.some((v) => v.severity === "BLOCK")) {
        throw new AppError(422, "GUARDRAIL_BLOCKED", violations[0]!.message, { violations });
      }

      const requiresExtraApproval = pricing.totalInr > HIGH_VALUE_ORDER_THRESHOLD_INR;
      const budgetWarning = violations.find((v) => v.rule === "BUDGET_EXCEEDED");
      const budgetExceeded = Boolean(budgetWarning);
      const budgetOverageInr =
        budgetExceeded && typeof profile.budgetPerOrderInr === "number"
          ? pricing.totalInr - profile.budgetPerOrderInr
          : 0;
      const warnings: string[] = [];
      if (budgetWarning) {
        warnings.push(
          `${budgetWarning.message} Confirm explicitly inside Genie Chat if you still want to place this order.`
        );
      }
      if (requiresExtraApproval) {
        warnings.push(
          `Order total Rs. ${pricing.totalInr} exceeds Rs. ${HIGH_VALUE_ORDER_THRESHOLD_INR}. Pass confirmHighValue: true when confirming.`
        );
      }
      if (eta.etaSource === "missing_coordinates") {
        warnings.push(eta.note);
      }

      const rawToken = generateConfirmationToken();
      const tokenHash = hashConfirmationToken(rawToken);
      const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MINUTES * 60 * 1000);

      // Security invariant: creating a new preview invalidates any previous unconsumed authorization for this cart.
      await prisma.$transaction(
        async (tx) => {
          await tx.orderConfirmation.updateMany({
            where: { userId, cartId: cart.id, consumedAt: null },
            data: { expiresAt: new Date(0) }
          });
          await tx.orderConfirmation.create({
            data: {
              userId,
              cartId: cart.id,
              conversationId: chatProof.conversationId,
              channel: "genie_chat",
              tokenHash,
              expectedTotalInr: pricing.totalInr,
              deliveryAddress,
              deliveryLat: body.deliveryLat ?? null,
              deliveryLng: body.deliveryLng ?? null,
              requiresExtraApproval,
              expiresAt
            }
          });
        },
        { maxWait: 10000, timeout: 15000 }
      );

      res.status(200).json({
        data: {
          conversationId: chatProof.conversationId,
          channel: "genie_chat",
          restaurant: {
            id: cart.restaurant.id,
            name: cart.restaurant.name,
            city: cart.restaurant.city,
            openHours: cart.restaurant.openHours
          },
          items: itemsSummary,
          subtotalInr: pricing.subtotalInr,
          deliveryFeeInr: pricing.deliveryFeeInr,
          taxInr: pricing.taxInr,
          totalInr: pricing.totalInr,
          deliveryAddress,
          eta,
          estimatedEtaMinutes: eta.estimatedEtaMinutes,
          confirmationToken: rawToken,
          expiresAt: expiresAt.toISOString(),
          requiresExtraApproval,
          budgetExceeded,
          budgetLimitInr: profile.budgetPerOrderInr,
          budgetOverageInr,
          warnings
        }
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/confirm", validateBody(confirmOrderSchema), async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const body = req.body as z.infer<typeof confirmOrderSchema>;
      const tokenHash = hashConfirmationToken(body.confirmationToken);
      const now = new Date();

      const order = await prisma.$transaction(async (tx) => {
        const confirmation = await tx.orderConfirmation.findUnique({
          where: { tokenHash }
        });

        // Never leak another user's confirmation token existence.
        if (!confirmation || confirmation.userId !== userId) {
          throw new AppError(404, "CONFIRMATION_NOT_FOUND", "Confirmation token is invalid.");
        }

        if (confirmation.channel !== "genie_chat" || !confirmation.conversationId) {
          throw new AppError(
            403,
            "GENIE_CHAT_REQUIRED",
            "Orders can only be placed through an active Twiggy Genie Chat conversation."
          );
        }

        const headerProof = verifyGenieChatProof(
          req.headers[GENIE_CHAT_PROOF_HEADER],
          userId,
          jwtSecret
        );
        const activeConversationId = headerProof?.conversationId ?? body.conversationId;
        if (!activeConversationId || activeConversationId !== confirmation.conversationId) {
          throw new AppError(
            403,
            "CONVERSATION_MISMATCH",
            "This confirmation token is not bound to the active Genie Chat conversation."
          );
        }

        if (confirmation.consumedAt !== null || confirmation.orderId !== null) {
          throw new AppError(
            409,
            "TOKEN_ALREADY_USED",
            "This confirmation token has already been used. Preview your order again if placing a new order."
          );
        }

        if (confirmation.expiresAt.getTime() <= now.getTime()) {
          throw new AppError(
            410,
            "CONFIRMATION_EXPIRED",
            "This confirmation token has expired. Please preview your order again."
          );
        }

        // CRITICAL BUSINESS RULE: Must be explicitly confirmed by the user inside Genie Chat (never by LLM interpretation alone).
        if (!confirmation.chatConfirmedAt) {
          throw new AppError(
            403,
            "EXPLICIT_CHAT_CONFIRMATION_REQUIRED",
            "Explicit user confirmation inside the active Genie Chat conversation is required before placing this order."
          );
        }

        // High-value (> Rs. 2,000) check requires a SEPARATE explicit approval action inside Genie Chat.
        if (
          confirmation.requiresExtraApproval &&
          (!confirmation.highValueApprovedAt || !body.confirmHighValue)
        ) {
          throw new AppError(
            422,
            "HIGH_VALUE_CONFIRMATION_REQUIRED",
            `Order total Rs. ${confirmation.expectedTotalInr} exceeds Rs. ${HIGH_VALUE_ORDER_THRESHOLD_INR}. Explicit second approval inside Genie Chat is required.`,
            {
              requiresExtraApproval: true,
              expectedTotalInr: confirmation.expectedTotalInr,
              thresholdInr: HIGH_VALUE_ORDER_THRESHOLD_INR
            }
          );
        }

        // Atomic single-use claim prevents concurrent double-submission / duplicate orders.
        const claimed = await tx.orderConfirmation.updateMany({
          where: {
            id: confirmation.id,
            userId,
            consumedAt: null,
            expiresAt: { gt: now }
          },
          data: {
            consumedAt: now,
            confirmedAt: now,
            ...(confirmation.requiresExtraApproval ? { extraApprovedAt: now } : {})
          }
        });

        if (claimed.count !== 1) {
          throw new AppError(
            409,
            "TOKEN_ALREADY_USED",
            "This confirmation token was already consumed or expired."
          );
        }

        const cart = await tx.cart.findFirst({
          where: { userId, groupOrderId: null },
          include: {
            restaurant: true,
            items: { include: { dish: true }, orderBy: { createdAt: "asc" } }
          },
          orderBy: { createdAt: "asc" }
        });
        const profile = await tx.userProfile.findUnique({ where: { userId } });
        const effectiveProfile = profile ?? {
          diet: "veg" as const,
          allergens: [] as string[],
          budgetPerOrderInr: null as number | null
        };

        if (!cart || !cart.restaurant || cart.items.length === 0) {
          throw new AppError(400, "EMPTY_CART", "Your cart is empty.");
        }

        if (confirmation.cartId && cart.id !== confirmation.cartId) {
          throw new AppError(
            409,
            "CART_MODIFIED",
            "This confirmation token belongs to a different cart. Please preview your order again in Genie Chat."
          );
        }

        const availability = getRestaurantAvailability(cart.restaurant);
        const subtotalInr = cart.items.reduce(
          (sum, item) => sum + item.dish.price * item.quantity,
          0
        );
        const pricing = calculateOrderTotals(subtotalInr);

        if (pricing.totalInr !== confirmation.expectedTotalInr) {
          throw new AppError(
            409,
            "CART_MODIFIED",
            "Your cart or dish prices changed after preview. Please preview the order again."
          );
        }

        const guardrailResult = evaluateOrderGuardrails({
          profile: {
            diet: effectiveProfile.diet,
            allergens: effectiveProfile.allergens,
            budgetPerOrderInr: effectiveProfile.budgetPerOrderInr
          },
          restaurantIsOpen: availability.isOrderable,
          items: cart.items.map((item) => item.dish),
          orderTotalInr: pricing.totalInr,
          confirmationToken: body.confirmationToken,
          confirmationExpiresAt: confirmation.expiresAt,
          highValueConfirmed: Boolean(body.confirmHighValue)
        });

        if (!guardrailResult.allowed) {
          throw new AppError(
            422,
            "GUARDRAIL_BLOCKED",
            guardrailResult.violations[0]?.message ?? "Order blocked by safety guardrails.",
            { violations: guardrailResult.violations }
          );
        }

        const maxPrepMinutes = Math.max(...cart.items.map((item) => item.dish.prepMinutes));
        const eta = estimateDeliveryEta({
          maxPrepMinutes,
          restaurantLat: cart.restaurant.lat,
          restaurantLng: cart.restaurant.lng,
          deliveryLat: confirmation.deliveryLat,
          deliveryLng: confirmation.deliveryLng
        });

        const createdOrder = await tx.order.create({
          data: {
            userId,
            restaurantId: cart.restaurant.id,
            status: "PLACED",
            subtotalInr: pricing.subtotalInr,
            deliveryFeeInr: pricing.deliveryFeeInr,
            taxInr: pricing.taxInr,
            totalInr: pricing.totalInr,
            // Always use the preview-time delivery snapshot (immune to prompt injection).
            deliveryAddress: confirmation.deliveryAddress,
            deliveryLat: confirmation.deliveryLat,
            deliveryLng: confirmation.deliveryLng,
            estimatedEtaMinutes: eta.estimatedEtaMinutes,
            items: {
              create: cart.items.map((item) => ({
                dishId: item.dish.id,
                dishName: item.dish.name,
                quantity: item.quantity,
                unitPriceInr: item.dish.price,
                lineTotalInr: item.dish.price * item.quantity
              }))
            }
          },
          include: {
            items: true,
            restaurant: {
              select: { id: true, name: true, city: true, cuisine: true, openHours: true }
            }
          }
        });

        await tx.orderConfirmation.update({
          where: { id: confirmation.id },
          data: { orderId: createdOrder.id }
        });

        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
        await tx.cart.update({
          where: { id: cart.id },
          data: { restaurantId: null }
        });

        return createdOrder;
      }, { maxWait: 10000, timeout: 20000 });

      res.status(201).json({ data: { order } });
    } catch (error) {
      next(error);
    }
  });

  router.get("/", validateQuery(listOrdersQuerySchema), async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const query = res.locals.validatedQuery as z.infer<typeof listOrdersQuerySchema>;

      const [orders, total] = await Promise.all([
        prisma.order.findMany({
          where: { userId },
          include: {
            items: true,
            restaurant: {
              select: { id: true, name: true, city: true, cuisine: true }
            }
          },
          orderBy: { createdAt: "desc" },
          take: query.limit,
          skip: query.offset
        }),
        prisma.order.count({ where: { userId } })
      ]);

      res.status(200).json({ data: { orders, total } });
    } catch (error) {
      next(error);
    }
  });

  router.get("/:id", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const orderId = String(req.params.id ?? "");

      const order = await prisma.order.findFirst({
        where: { id: orderId, userId },
        include: {
          items: true,
          restaurant: {
            select: { id: true, name: true, city: true, cuisine: true, openHours: true }
          },
          confirmation: {
            select: {
              requiresExtraApproval: true,
              confirmedAt: true,
              extraApprovedAt: true
            }
          }
        }
      });

      if (!order) {
        throw new AppError(404, "ORDER_NOT_FOUND", "Order not found.");
      }

      res.status(200).json({ data: { order } });
    } catch (error) {
      next(error);
    }
  });

  router.get("/:id/track", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const orderId = String(req.params.id ?? "");

      const order = await prisma.order.findFirst({
        where: { id: orderId, userId },
        include: {
          restaurant: { select: { id: true, name: true, city: true } }
        }
      });

      if (!order) {
        throw new AppError(404, "ORDER_NOT_FOUND", "Order not found.");
      }

      res.status(200).json({
        data: {
          orderId: order.id,
          status: order.status,
          possibleNextStatuses: ORDER_STATUS_TRANSITIONS[order.status],
          allStatuses: ORDER_STATUS_VALUES,
          canCancel: canCancelOrder(order.status),
          estimatedEtaMinutes: order.estimatedEtaMinutes,
          deliveryAddress: order.deliveryAddress,
          restaurant: order.restaurant,
          cancelReason: order.cancelReason,
          updatedAt: order.updatedAt
        }
      });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/:id/status",
    validateBody(transitionOrderStatusSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.user!.userId;
        const orderId = String(req.params.id ?? "");
        const { status: targetStatus } = req.body as z.infer<typeof transitionOrderStatusSchema>;

        const updatedOrder = await prisma.$transaction(
          async (tx) => {
            const existing = await tx.order.findFirst({ where: { id: orderId, userId } });
            if (!existing) {
              throw new AppError(404, "ORDER_NOT_FOUND", "Order not found.");
            }
            if (!canTransitionOrderStatus(existing.status, targetStatus)) {
              throw new AppError(
                409,
                "INVALID_STATUS_TRANSITION",
                `Cannot transition order from "${existing.status}" to "${targetStatus}".`
              );
            }
            const claimed = await tx.order.updateMany({
              where: { id: existing.id, userId, status: existing.status },
              data: { status: targetStatus }
            });
            if (claimed.count !== 1) {
              throw new AppError(
                409,
                "INVALID_STATUS_TRANSITION",
                "Order status changed concurrently."
              );
            }
            return tx.order.findUniqueOrThrow({
              where: { id: existing.id },
              include: {
                items: true,
                restaurant: { select: { id: true, name: true, city: true, cuisine: true } }
              }
            });
          },
          { maxWait: 10000, timeout: 15000 }
        );

        res.status(200).json({ data: { order: updatedOrder } });
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    "/:id/cancel",
    validateBody(cancelOrderSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.user!.userId;
        const orderId = String(req.params.id ?? "");
        const body = req.body as z.infer<typeof cancelOrderSchema>;

        const updatedOrder = await prisma.$transaction(async (tx) => {
          const existing = await tx.order.findFirst({
            where: { id: orderId, userId }
          });

          if (!existing) {
            throw new AppError(404, "ORDER_NOT_FOUND", "Order not found.");
          }

          if (!canCancelOrder(existing.status)) {
            throw new AppError(
              409,
              "INVALID_STATUS_TRANSITION",
              `Order in status "${existing.status}" cannot be cancelled.`
            );
          }

          const claim = await tx.order.updateMany({
            where: { id: existing.id, userId, status: existing.status },
            data: {
              status: "CANCELLED",
              cancelReason: body.reason ?? null
            }
          });

          if (claim.count !== 1) {
            throw new AppError(
              409,
              "INVALID_STATUS_TRANSITION",
              "Order status changed concurrently and could not be cancelled."
            );
          }

          return tx.order.findUniqueOrThrow({
            where: { id: existing.id },
            include: {
              items: true,
              restaurant: { select: { id: true, name: true, city: true, cuisine: true } }
            }
          });
        }, { maxWait: 10000, timeout: 15000 });

        res.status(200).json({ data: { order: updatedOrder, cancelled: true } });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
