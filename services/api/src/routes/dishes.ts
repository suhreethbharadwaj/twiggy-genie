import { Router } from "express";
import { z } from "zod";
import { prisma, type Prisma } from "@twiggy/database";
import { DIET_TYPES, DISH_VEG_TYPES, type DietType } from "@twiggy/shared";
import { optionalAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { validateQuery } from "../middleware/validate.js";
import { getRestaurantAvailability } from "../utils/hours.js";
import {
  sanitizeUntrustedRestaurantDescription,
  UNTRUSTED_DATA_NOTICE
} from "../utils/untrusted.js";

const searchDishesQuerySchema = z.object({
  query: z.string().trim().min(1).optional(),
  search: z.string().trim().min(1).optional(),
  city: z.string().trim().min(1).optional(),
  cuisine: z.string().trim().min(1).optional(),
  diet: z.enum(DIET_TYPES).optional(),
  vegType: z.enum(DISH_VEG_TYPES).optional(),
  jainFriendly: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  excludeAllergens: z.union([z.string(), z.array(z.string())]).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  minSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
  maxSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  openOnly: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0)
});

function parseAllergenList(input: string | string[] | undefined): string[] {
  if (!input) {
    return [];
  }
  const rawList = Array.isArray(input) ? input : input.split(",");
  return Array.from(
    new Set(rawList.map((item) => item.trim().toLowerCase()).filter((item) => item.length > 0))
  );
}

const DIET_STRICTNESS: Record<DietType, number> = {
  nonveg: 0,
  egg: 1,
  veg: 2,
  jain: 3
};

/**
 * Picks the stricter dietary rule so query params can NEVER relax an authenticated
 * user's profile dietary restriction (e.g., a Jain/veg user stays restricted even
 * if a request passes diet=nonveg).
 */
function resolveStrictestDiet(profileDiet: DietType | null, queryDiet?: DietType): DietType | null {
  if (!profileDiet) {
    return queryDiet ?? null;
  }
  if (!queryDiet) {
    return profileDiet;
  }
  return DIET_STRICTNESS[profileDiet] >= DIET_STRICTNESS[queryDiet] ? profileDiet : queryDiet;
}

export function createDishesRouter(jwtSecret?: string): Router {
  const router = Router();

  router.get(
    "/search",
    optionalAuth(jwtSecret),
    validateQuery(searchDishesQuerySchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof searchDishesQuerySchema>;
        const openOnly = query.openOnly ?? true;
        const searchText = query.query ?? query.search;

        const profile = req.user
          ? await prisma.userProfile.findUnique({ where: { userId: req.user.userId } })
          : null;

        const appliedDiet = resolveStrictestDiet(profile?.diet ?? null, query.diet);
        const appliedExcludedAllergens = Array.from(
          new Set([
            ...(profile?.allergens.map((a) => a.trim().toLowerCase()) ?? []),
            ...parseAllergenList(query.excludeAllergens)
          ])
        );

        const appliedCity = query.city ?? profile?.defaultCity ?? undefined;

        const restaurantWhere: Prisma.RestaurantWhereInput = {
          ...(openOnly ? { isOpen: true } : {}),
          ...(appliedCity ? { city: { equals: appliedCity, mode: "insensitive" } } : {}),
          ...(query.cuisine ? { cuisine: { equals: query.cuisine, mode: "insensitive" } } : {})
        };

        const where: Prisma.DishWhereInput = {
          restaurant: restaurantWhere,
          ...(searchText ? { name: { contains: searchText, mode: "insensitive" } } : {}),
          ...(query.vegType ? { vegType: query.vegType } : {}),
          ...(query.jainFriendly !== undefined ? { jainFriendly: query.jainFriendly } : {}),
          ...(query.minPrice !== undefined || query.maxPrice !== undefined
            ? {
                price: {
                  ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
                  ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {})
                }
              }
            : {}),
          ...(query.minSpiceLevel !== undefined || query.maxSpiceLevel !== undefined
            ? {
                spiceLevel: {
                  ...(query.minSpiceLevel !== undefined ? { gte: query.minSpiceLevel } : {}),
                  ...(query.maxSpiceLevel !== undefined ? { lte: query.maxSpiceLevel } : {})
                }
              }
            : {}),
          ...(query.minRating !== undefined ? { rating: { gte: query.minRating } } : {})
        };

        if (appliedDiet === "veg") {
          where.vegType = "veg";
        } else if (appliedDiet === "egg") {
          where.vegType = query.vegType === "veg" ? "veg" : { in: ["veg", "egg"] };
        } else if (appliedDiet === "jain") {
          where.vegType = "veg";
          where.jainFriendly = true;
        }

        const rows = await prisma.dish.findMany({
          where,
          include: { restaurant: true },
          orderBy: [{ rating: "desc" }, { id: "asc" }]
        });

        const excludedSet = new Set(appliedExcludedAllergens);
        const filtered = rows
          .map((dish) => {
            const availability = getRestaurantAvailability(dish.restaurant);
            const untrusted = sanitizeUntrustedRestaurantDescription(
              dish.restaurant.id,
              dish.restaurant.description
            );
            return {
              id: dish.id,
              restaurantId: dish.restaurantId,
              name: dish.name,
              vegType: dish.vegType,
              jainFriendly: dish.jainFriendly,
              spiceLevel: dish.spiceLevel,
              allergens: dish.allergens,
              price: dish.price,
              prepMinutes: dish.prepMinutes,
              rating: dish.rating,
              restaurant: {
                id: dish.restaurant.id,
                name: dish.restaurant.name,
                city: dish.restaurant.city,
                cuisine: dish.restaurant.cuisine,
                rating: dish.restaurant.rating,
                priceBand: dish.restaurant.priceBand,
                openHours: dish.restaurant.openHours,
                safeDescription: untrusted.safeDescription,
                untrustedDataWarning: untrusted.untrustedDataWarning,
                ...availability
              }
            };
          })
          .filter((item) => {
            if (openOnly && !item.restaurant.isOrderable) {
              return false;
            }
            if (
              excludedSet.size > 0 &&
              item.allergens.some((a) => excludedSet.has(a.trim().toLowerCase()))
            ) {
              return false;
            }
            return true;
          });

        const paged = filtered.slice(query.offset, query.offset + query.limit);

        res.status(200).json({
          data: {
            dishes: paged,
            total: filtered.length,
            openOnly,
            appliedDiet,
            appliedExcludedAllergens,
            untrustedDataNotice: UNTRUSTED_DATA_NOTICE
          }
        });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
