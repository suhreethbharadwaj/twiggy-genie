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

const addCartItemSchema = z.object({
  dishId: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(50),
  notes: z.string().trim().max(250).optional(),
  replaceCart: z.boolean().optional()
});

const updateCartItemSchema = z.object({
  quantity: z.number().int().min(1).max(50),
  notes: z.string().trim().max(250).nullable().optional()
});

async function getUserProfileOrDefault(userId: string) {
  return prisma.userProfile.upsert({
    where: { userId },
    create: {
      userId,
      diet: "veg",
      allergens: [],
      preferredLanguage: "en"
    },
    update: {}
  });
}

async function formatPersonalCart(userId: string) {
  const cart = await prisma.cart.findFirst({
    where: { userId, groupOrderId: null },
    include: {
      restaurant: true,
      items: {
        include: { dish: true },
        orderBy: { createdAt: "asc" }
      }
    },
    orderBy: { createdAt: "asc" }
  });

  if (!cart) {
    return {
      cart: null,
      warnings: [] as GuardrailViolation[]
    };
  }

  const profile = await getUserProfileOrDefault(userId);
  const warnings: GuardrailViolation[] = [];

  if (cart.restaurant) {
    const availability = getRestaurantAvailability(cart.restaurant);
    if (!availability.isOrderable) {
      warnings.push({
        rule: "RESTAURANT_CLOSED",
        severity: "BLOCK",
        message: availability.isOpen
          ? `Restaurant "${cart.restaurant.name}" is outside its opening hours (${cart.restaurant.openHours} IST).`
          : `Restaurant "${cart.restaurant.name}" is currently closed.`
      });
    }
  }

  const items = cart.items.map((item) => {
    const dietaryViolation = checkDietaryRestriction(item.dish, profile.diet);
    if (dietaryViolation) {
      warnings.push(dietaryViolation);
    }
    const allergenViolations = checkAllergenExclusions(item.dish, profile.allergens);
    warnings.push(...allergenViolations);

    const lineTotalInr = item.dish.price * item.quantity;
    return {
      id: item.id,
      cartId: item.cartId,
      dishId: item.dishId,
      restaurantId: item.dish.restaurantId,
      dishName: item.dish.name,
      vegType: item.dish.vegType,
      jainFriendly: item.dish.jainFriendly,
      spiceLevel: item.dish.spiceLevel,
      allergens: item.dish.allergens,
      prepMinutes: item.dish.prepMinutes,
      quantity: item.quantity,
      unitPriceInr: item.dish.price,
      lineTotalInr,
      notes: item.notes ?? undefined
    };
  });

  const subtotalInr = items.reduce((sum, item) => sum + item.lineTotalInr, 0);
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return {
    cart: {
      id: cart.id,
      userId: cart.userId,
      restaurantId: cart.restaurantId,
      groupOrderId: cart.groupOrderId,
      restaurant: cart.restaurant
        ? {
            id: cart.restaurant.id,
            name: cart.restaurant.name,
            city: cart.restaurant.city,
            cuisine: cart.restaurant.cuisine,
            openHours: cart.restaurant.openHours,
            ...getRestaurantAvailability(cart.restaurant)
          }
        : null,
      items,
      itemCount,
      subtotalInr,
      updatedAt: cart.updatedAt
    },
    warnings
  };
}

export function createCartRouter(jwtSecret?: string): Router {
  const router = Router();
  router.use(requireAuth(jwtSecret));

  router.get("/", async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await formatPersonalCart(req.user!.userId);
      res.status(200).json({ data: result });
    } catch (error) {
      next(error);
    }
  });

  router.post("/items", validateBody(addCartItemSchema), async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const body = req.body as z.infer<typeof addCartItemSchema>;

      const dish = await prisma.dish.findUnique({
        where: { id: body.dishId },
        include: { restaurant: true }
      });

      if (!dish) {
        throw new AppError(404, "DISH_NOT_FOUND", `Dish "${body.dishId}" not found.`);
      }

      const availability = getRestaurantAvailability(dish.restaurant);
      if (!availability.isOrderable) {
        throw new AppError(
          409,
          "RESTAURANT_CLOSED",
          availability.isOpen
            ? `Restaurant "${dish.restaurant.name}" (${dish.restaurant.id}) is outside its opening hours (${dish.restaurant.openHours} IST).`
            : `Restaurant "${dish.restaurant.name}" (${dish.restaurant.id}) is currently closed and cannot take orders.`
        );
      }

      // Deterministic server-side dietary & allergen guardrails.
      const profile = await getUserProfileOrDefault(userId);
      const violations: GuardrailViolation[] = [];
      const dietaryViolation = checkDietaryRestriction(dish, profile.diet);
      if (dietaryViolation) {
        violations.push(dietaryViolation);
      }
      violations.push(...checkAllergenExclusions(dish, profile.allergens));

      if (violations.length > 0) {
        throw new AppError(
          422,
          "GUARDRAIL_BLOCKED",
          violations[0]!.message,
          { violations }
        );
      }

      await prisma.$transaction(async (tx) => {
        const cart = await tx.cart.findFirst({
          where: { userId, groupOrderId: null },
          include: { items: true },
          orderBy: { createdAt: "asc" }
        });

        const activeCart =
          cart ??
          (await tx.cart.create({
            data: { userId, groupOrderId: null }
          }));
        const hasOtherRestaurantItems =
          cart !== null &&
          cart.items.length > 0 &&
          cart.restaurantId !== null &&
          cart.restaurantId !== dish.restaurantId;

        if (hasOtherRestaurantItems) {
          if (!body.replaceCart) {
            throw new AppError(
              409,
              "RESTAURANT_CONFLICT",
              "Your cart already contains items from another restaurant. Pass replaceCart: true to clear and switch restaurants.",
              { currentRestaurantId: cart.restaurantId, requestedRestaurantId: dish.restaurantId }
            );
          }

          await tx.cartItem.deleteMany({ where: { cartId: activeCart.id } });
        }

        await tx.cart.update({
          where: { id: activeCart.id },
          data: { restaurantId: dish.restaurantId }
        });

        const existingItem = hasOtherRestaurantItems
          ? null
          : await tx.cartItem.findFirst({
              where: {
                cartId: activeCart.id,
                dishId: dish.id,
                notes: body.notes ?? null
              }
            });

        if (existingItem) {
          const nextQuantity = existingItem.quantity + body.quantity;
          if (nextQuantity > 50) {
            throw new AppError(400, "QUANTITY_LIMIT", "Maximum quantity per dish line item is 50.");
          }
          await tx.cartItem.update({
            where: { id: existingItem.id },
            data: {
              quantity: nextQuantity,
              unitPriceInr: dish.price
            }
          });
        } else {
          await tx.cartItem.create({
            data: {
              cartId: activeCart.id,
              dishId: dish.id,
              quantity: body.quantity,
              unitPriceInr: dish.price,
              notes: body.notes ?? null,
              addedById: userId
            }
          });
        }

        // Security invariant: any cart modification immediately invalidates prior order confirmations.
        await tx.orderConfirmation.updateMany({
          where: { userId, cartId: activeCart.id, consumedAt: null },
          data: { expiresAt: new Date(0) }
        });
      }, { maxWait: 10000, timeout: 15000 });

      const result = await formatPersonalCart(userId);
      res.status(201).json({ data: result });
    } catch (error) {
      next(error);
    }
  });

  router.put(
    "/items/:id",
    validateBody(updateCartItemSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.user!.userId;
        const itemId = String(req.params.id ?? "");
        const body = req.body as z.infer<typeof updateCartItemSchema>;

        const item = await prisma.cartItem.findFirst({
          where: {
            id: itemId,
            cart: { userId, groupOrderId: null }
          },
          include: {
            dish: { include: { restaurant: true } }
          }
        });

        if (!item) {
          throw new AppError(404, "CART_ITEM_NOT_FOUND", "Cart item not found.");
        }

        const availability = getRestaurantAvailability(item.dish.restaurant);
        if (!availability.isOrderable) {
          throw new AppError(
            409,
            "RESTAURANT_CLOSED",
            `Restaurant "${item.dish.restaurant.name}" is currently unavailable for orders.`
          );
        }

        const profile = await getUserProfileOrDefault(userId);
        const violations: GuardrailViolation[] = [];
        const dietaryViolation = checkDietaryRestriction(item.dish, profile.diet);
        if (dietaryViolation) {
          violations.push(dietaryViolation);
        }
        violations.push(...checkAllergenExclusions(item.dish, profile.allergens));
        if (violations.length > 0) {
          throw new AppError(422, "GUARDRAIL_BLOCKED", violations[0]!.message, { violations });
        }

        await prisma.$transaction(
          async (tx) => {
            await tx.cartItem.update({
              where: { id: item.id },
              data: {
                quantity: body.quantity,
                unitPriceInr: item.dish.price,
                ...(body.notes !== undefined ? { notes: body.notes } : {})
              }
            });

            // Security invariant: any cart modification immediately invalidates prior order confirmations.
            await tx.orderConfirmation.updateMany({
              where: { userId, cartId: item.cartId, consumedAt: null },
              data: { expiresAt: new Date(0) }
            });
          },
          { maxWait: 10000, timeout: 15000 }
        );

        const result = await formatPersonalCart(userId);
        res.status(200).json({ data: result });
      } catch (error) {
        next(error);
      }
    }
  );

  router.delete("/items/:id", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const itemId = String(req.params.id ?? "");

      await prisma.$transaction(async (tx) => {
        const item = await tx.cartItem.findFirst({
          where: {
            id: itemId,
            cart: { userId, groupOrderId: null }
          }
        });

        if (!item) {
          throw new AppError(404, "CART_ITEM_NOT_FOUND", "Cart item not found.");
        }

        await tx.cartItem.delete({ where: { id: item.id } });

        const remaining = await tx.cartItem.count({ where: { cartId: item.cartId } });
        if (remaining === 0) {
          await tx.cart.update({
            where: { id: item.cartId },
            data: { restaurantId: null }
          });
        }

        // Security invariant: any cart modification immediately invalidates prior order confirmations.
        await tx.orderConfirmation.updateMany({
          where: { userId, cartId: item.cartId, consumedAt: null },
          data: { expiresAt: new Date(0) }
        });
      });

      const result = await formatPersonalCart(userId);
      res.status(200).json({ data: result });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
