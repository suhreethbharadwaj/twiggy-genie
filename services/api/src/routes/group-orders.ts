import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "@twiggy/database";
import {
  checkAllergenExclusions,
  checkDietaryRestriction,
  type GuardrailViolation
} from "@twiggy/guardrails";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { AppError } from "../middleware/error-handler.js";
import { validateBody } from "../middleware/validate.js";
import { getRestaurantAvailability } from "../utils/hours.js";

const createGroupOrderSchema = z.object({
  restaurantId: z.string().trim().min(1, "Select a restaurant.")
});

const addGroupItemSchema = z.object({
  dishId: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(20).default(1)
});

function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return `TWG-${code}`;
}

async function formatGroupOrder(groupOrderId: string) {
  const group = await prisma.groupOrder.findUnique({
    where: { id: groupOrderId },
    include: {
      host: { select: { id: true, name: true, email: true } },
      restaurant: true,
      members: {
        include: { user: { select: { id: true, name: true } } },
        orderBy: { joinedAt: "asc" }
      },
      carts: {
        include: {
          items: {
            include: {
              dish: true,
              addedBy: { select: { id: true, name: true } }
            },
            orderBy: { createdAt: "asc" }
          }
        },
        orderBy: { createdAt: "asc" },
        take: 1
      }
    }
  });

  if (!group) {
    return null;
  }

  const cart = group.carts[0] ?? null;
  const rawItems = cart?.items ?? [];
  const items = rawItems.map((item) => ({
    id: item.id,
    dishId: item.dishId,
    dishName: item.dish.name,
    vegType: item.dish.vegType,
    jainFriendly: item.dish.jainFriendly,
    price: item.dish.price,
    quantity: item.quantity,
    lineTotalInr: item.dish.price * item.quantity,
    addedBy: item.addedBy
      ? { id: item.addedBy.id, name: item.addedBy.name }
      : { id: group.hostUserId, name: group.host.name }
  }));

  const memberSubtotals = new Map<string, number>();
  for (const item of items) {
    memberSubtotals.set(
      item.addedBy.id,
      (memberSubtotals.get(item.addedBy.id) ?? 0) + item.lineTotalInr
    );
  }

  const subtotalInr = items.reduce((sum, i) => sum + i.lineTotalInr, 0);
  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);

  return {
    id: group.id,
    inviteCode: group.inviteCode,
    status: group.status,
    hostUserId: group.hostUserId,
    hostName: group.host.name,
    expiresAt: group.expiresAt,
    createdAt: group.createdAt,
    restaurant: group.restaurant
      ? {
          id: group.restaurant.id,
          name: group.restaurant.name,
          city: group.restaurant.city,
          cuisine: group.restaurant.cuisine,
          rating: group.restaurant.rating,
          openHours: group.restaurant.openHours,
          ...getRestaurantAvailability(group.restaurant)
        }
      : null,
    members: group.members.map((m) => ({
      id: m.id,
      userId: m.userId,
      name: m.user.name,
      role: m.role,
      subtotalInr: memberSubtotals.get(m.userId) ?? 0,
      joinedAt: m.joinedAt
    })),
    items,
    itemCount,
    subtotalInr
  };
}

export function createGroupOrdersRouter(jwtSecret?: string): Router {
  const router = Router();
  router.use(requireAuth(jwtSecret));

  // List user's group orders (hosted or joined)
  router.get("/", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const groups = await prisma.groupOrder.findMany({
        where: {
          OR: [{ hostUserId: userId }, { members: { some: { userId } } }]
        },
        include: {
          restaurant: { select: { id: true, name: true, city: true, cuisine: true } },
          members: { select: { id: true } },
          carts: {
            include: {
              items: { include: { dish: { select: { price: true } } } }
            },
            take: 1
          }
        },
        orderBy: { createdAt: "desc" },
        take: 25
      });

      const list = groups.map((g) => {
        const items = g.carts[0]?.items ?? [];
        const subtotalInr = items.reduce((s, i) => s + i.dish.price * i.quantity, 0);
        const itemCount = items.reduce((s, i) => s + i.quantity, 0);
        return {
          id: g.id,
          inviteCode: g.inviteCode,
          status: g.status,
          isHost: g.hostUserId === userId,
          memberCount: g.members.length,
          itemCount,
          subtotalInr,
          restaurant: g.restaurant,
          createdAt: g.createdAt
        };
      });

      res.status(200).json({ data: { groupOrders: list } });
    } catch (error) {
      next(error);
    }
  });

  // Create a new group order
  router.post("/", validateBody(createGroupOrderSchema), async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const { restaurantId } = req.body as z.infer<typeof createGroupOrderSchema>;

      const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId } });
      if (!restaurant) {
        throw new AppError(404, "RESTAURANT_NOT_FOUND", `Restaurant "${restaurantId}" not found.`);
      }

      const availability = getRestaurantAvailability(restaurant);
      if (!availability.isOrderable) {
        throw new AppError(
          409,
          "RESTAURANT_CLOSED",
          `"${restaurant.name}" is currently closed and cannot accept group orders.`
        );
      }

      const inviteCode = generateInviteCode();
      const expiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000);

      const created = await prisma.$transaction(
        async (tx) => {
          const group = await tx.groupOrder.create({
            data: {
              inviteCode,
              hostUserId: userId,
              restaurantId: restaurant.id,
              status: "OPEN",
              expiresAt
            }
          });
          await tx.groupOrderMember.create({
            data: {
              groupOrderId: group.id,
              userId,
              role: "HOST"
            }
          });
          await tx.cart.create({
            data: {
              userId,
              restaurantId: restaurant.id,
              groupOrderId: group.id
            }
          });
          return group;
        },
        { maxWait: 10000, timeout: 15000 }
      );

      const formatted = await formatGroupOrder(created.id);
      res.status(201).json({ data: { groupOrder: formatted } });
    } catch (error) {
      next(error);
    }
  });

  // Get group order by invite code (auto-includes menu for easy friend ordering)
  router.get("/:code", async (req: AuthenticatedRequest, res, next) => {
    try {
      const code = String(req.params.code ?? "").trim().toUpperCase();
      const group = await prisma.groupOrder.findUnique({
        where: { inviteCode: code },
        select: { id: true, restaurantId: true }
      });
      if (!group) {
        throw new AppError(404, "GROUP_ORDER_NOT_FOUND", "Group order link not found.");
      }

      const [formatted, menuDishes] = await Promise.all([
        formatGroupOrder(group.id),
        group.restaurantId
          ? prisma.dish.findMany({
              where: { restaurantId: group.restaurantId },
              orderBy: [{ rating: "desc" }, { id: "asc" }],
              take: 25
            })
          : Promise.resolve([])
      ]);

      res.status(200).json({ data: { groupOrder: formatted, menu: menuDishes } });
    } catch (error) {
      next(error);
    }
  });

  // Join a group order (idempotent)
  router.post("/:code/join", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const code = String(req.params.code ?? "").trim().toUpperCase();
      const group = await prisma.groupOrder.findUnique({ where: { inviteCode: code } });
      if (!group) {
        throw new AppError(404, "GROUP_ORDER_NOT_FOUND", "Group order not found.");
      }
      if (group.status !== "OPEN") {
        throw new AppError(409, "GROUP_ORDER_LOCKED", "This group order is no longer open.");
      }

      await prisma.groupOrderMember.upsert({
        where: { groupOrderId_userId: { groupOrderId: group.id, userId } },
        create: { groupOrderId: group.id, userId, role: "MEMBER" },
        update: {}
      });

      const formatted = await formatGroupOrder(group.id);
      res.status(200).json({ data: { groupOrder: formatted } });
    } catch (error) {
      next(error);
    }
  });

  // Add item to group order shared cart (enforces member's own dietary & allergen guardrails)
  router.post(
    "/:code/items",
    validateBody(addGroupItemSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.user!.userId;
        const code = String(req.params.code ?? "").trim().toUpperCase();
        const { dishId, quantity } = req.body as z.infer<typeof addGroupItemSchema>;

        const group = await prisma.groupOrder.findUnique({
          where: { inviteCode: code },
          include: { carts: { take: 1 } }
        });
        if (!group) {
          throw new AppError(404, "GROUP_ORDER_NOT_FOUND", "Group order not found.");
        }
        if (group.status !== "OPEN" && !(group.status === "LOCKED" && group.hostUserId === userId)) {
          throw new AppError(
            409,
            "GROUP_ORDER_LOCKED",
            group.status === "LOCKED"
              ? "This group cart is locked by the host."
              : "This group order has already been finalized."
          );
        }

        const dish = await prisma.dish.findUnique({
          where: { id: dishId },
          include: { restaurant: true }
        });
        if (!dish || dish.restaurantId !== group.restaurantId) {
          throw new AppError(
            400,
            "DISH_NOT_IN_RESTAURANT",
            "That dish does not belong to this group order's restaurant."
          );
        }

        const profile = await prisma.userProfile.findUnique({ where: { userId } });
        if (profile) {
          const violations: GuardrailViolation[] = [];
          const dietViolation = checkDietaryRestriction(dish, profile.diet);
          if (dietViolation) violations.push(dietViolation);
          violations.push(...checkAllergenExclusions(dish, profile.allergens));
          if (violations.length > 0) {
            throw new AppError(422, "GUARDRAIL_BLOCKED", violations[0]!.message, { violations });
          }
        }

        await prisma.$transaction(
          async (tx) => {
            await tx.groupOrderMember.upsert({
              where: { groupOrderId_userId: { groupOrderId: group.id, userId } },
              create: { groupOrderId: group.id, userId, role: "MEMBER" },
              update: {}
            });

            const cart =
              group.carts[0] ??
              (await tx.cart.create({
                data: {
                  userId: group.hostUserId,
                  restaurantId: group.restaurantId,
                  groupOrderId: group.id
                }
              }));

            const existing = await tx.cartItem.findFirst({
              where: { cartId: cart.id, dishId: dish.id, addedById: userId }
            });
            if (existing) {
              await tx.cartItem.update({
                where: { id: existing.id },
                data: { quantity: Math.min(50, existing.quantity + quantity), unitPriceInr: dish.price }
              });
            } else {
              await tx.cartItem.create({
                data: {
                  cartId: cart.id,
                  dishId: dish.id,
                  quantity,
                  unitPriceInr: dish.price,
                  addedById: userId
                }
              });
            }
          },
          { maxWait: 10000, timeout: 15000 }
        );

        const formatted = await formatGroupOrder(group.id);
        res.status(200).json({ data: { groupOrder: formatted } });
      } catch (error) {
        next(error);
      }
    }
  );

  // Remove item from group order (item owner or host)
  router.delete("/:code/items/:itemId", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const code = String(req.params.code ?? "").trim().toUpperCase();
      const itemId = String(req.params.itemId ?? "");

      const group = await prisma.groupOrder.findUnique({ where: { inviteCode: code } });
      if (!group) {
        throw new AppError(404, "GROUP_ORDER_NOT_FOUND", "Group order not found.");
      }
      if (group.status !== "OPEN" && !(group.status === "LOCKED" && group.hostUserId === userId)) {
        throw new AppError(
          409,
          "GROUP_ORDER_LOCKED",
          group.status === "LOCKED"
            ? "This group cart is locked by the host."
            : "This group order has already been finalized."
        );
      }

      const item = await prisma.cartItem.findUnique({
        where: { id: itemId },
        include: { cart: { select: { groupOrderId: true } } }
      });
      if (!item || item.cart.groupOrderId !== group.id) {
        throw new AppError(404, "ITEM_NOT_FOUND", "Group cart item not found.");
      }
      if (item.addedById !== userId && group.hostUserId !== userId) {
        throw new AppError(403, "FORBIDDEN", "Only the member who added this item or the host can remove it.");
      }

      await prisma.cartItem.delete({ where: { id: item.id } });
      const formatted = await formatGroupOrder(group.id);
      res.status(200).json({ data: { groupOrder: formatted } });
    } catch (error) {
      next(error);
    }
  });

  // Host action: lock the group cart (host retains access; shared members are blocked)
  router.post("/:code/lock", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const code = String(req.params.code ?? "").trim().toUpperCase();
      const group = await prisma.groupOrder.findUnique({ where: { inviteCode: code } });
      if (!group) {
        throw new AppError(404, "GROUP_ORDER_NOT_FOUND", "Group order not found.");
      }
      if (group.hostUserId !== userId) {
        throw new AppError(403, "HOST_ONLY", "Only the host can lock this group cart.");
      }
      if (group.status === "CONFIRMED" || group.status === "CANCELLED") {
        throw new AppError(409, "GROUP_ALREADY_FINALIZED", "This group order is already finalized.");
      }
      await prisma.groupOrder.update({ where: { id: group.id }, data: { status: "LOCKED" } });
      const formatted = await formatGroupOrder(group.id);
      res.status(200).json({ data: { groupOrder: formatted } });
    } catch (error) {
      next(error);
    }
  });

  // Host action: unlock the group cart so shared members can add items again
  router.post("/:code/unlock", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const code = String(req.params.code ?? "").trim().toUpperCase();
      const group = await prisma.groupOrder.findUnique({ where: { inviteCode: code } });
      if (!group) {
        throw new AppError(404, "GROUP_ORDER_NOT_FOUND", "Group order not found.");
      }
      if (group.hostUserId !== userId) {
        throw new AppError(403, "HOST_ONLY", "Only the host can unlock this group cart.");
      }
      if (group.status === "CONFIRMED" || group.status === "CANCELLED") {
        throw new AppError(409, "GROUP_ALREADY_FINALIZED", "This group order has already been finalized and cannot be unlocked.");
      }
      await prisma.groupOrder.update({ where: { id: group.id }, data: { status: "OPEN" } });
      const formatted = await formatGroupOrder(group.id);
      res.status(200).json({ data: { groupOrder: formatted } });
    } catch (error) {
      next(error);
    }
  });

  // Host action: import shared group cart into host's personal cart for safe Genie-Chat-Only checkout
  router.post("/:code/import-to-chat", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const code = String(req.params.code ?? "").trim().toUpperCase();

      const group = await prisma.groupOrder.findUnique({
        where: { inviteCode: code },
        include: {
          restaurant: true,
          carts: {
            include: { items: { include: { dish: true } } },
            take: 1
          }
        }
      });
      if (!group) {
        throw new AppError(404, "GROUP_ORDER_NOT_FOUND", "Group order not found.");
      }
      if (group.hostUserId !== userId) {
        throw new AppError(403, "HOST_ONLY", "Only the group host can finalize this group order.");
      }
      const groupItems = group.carts[0]?.items ?? [];
      if (groupItems.length === 0 || !group.restaurantId) {
        throw new AppError(400, "EMPTY_GROUP_CART", "Add at least one item before finalizing.");
      }

      await prisma.$transaction(
        async (tx) => {
          const existingPersonal = await tx.cart.findFirst({
            where: { userId, groupOrderId: null },
            orderBy: { createdAt: "asc" }
          });

          const personalCart =
            existingPersonal ??
            (await tx.cart.create({ data: { userId, groupOrderId: null, restaurantId: group.restaurantId } }));

          await tx.cartItem.deleteMany({ where: { cartId: personalCart.id } });
          await tx.cart.update({
            where: { id: personalCart.id },
            data: { restaurantId: group.restaurantId }
          });

          // Merge duplicate dish IDs cleanly across members.
          const merged = new Map<string, { dishId: string; quantity: number; unitPriceInr: number }>();
          for (const item of groupItems) {
            const curr = merged.get(item.dishId);
            if (curr) {
              curr.quantity = Math.min(50, curr.quantity + item.quantity);
            } else {
              merged.set(item.dishId, {
                dishId: item.dishId,
                quantity: item.quantity,
                unitPriceInr: item.dish.price
              });
            }
          }

          await tx.cartItem.createMany({
            data: Array.from(merged.values()).map((m) => ({
              cartId: personalCart.id,
              dishId: m.dishId,
              quantity: m.quantity,
              unitPriceInr: m.unitPriceInr,
              addedById: userId,
              notes: `Group Order ${group.inviteCode}`
            }))
          });

          await tx.orderConfirmation.updateMany({
            where: { userId, cartId: personalCart.id, consumedAt: null },
            data: { expiresAt: new Date(0) }
          });

          await tx.groupOrder.update({
            where: { id: group.id },
            data: { status: "CONFIRMED" }
          });
        },
        { maxWait: 10000, timeout: 15000 }
      );

      res.status(200).json({
        data: {
          imported: true,
          inviteCode: group.inviteCode,
          restaurantName: group.restaurant?.name ?? "Restaurant"
        }
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
