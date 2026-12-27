import { Router } from "express";
import { z } from "zod";
import { prisma, type Prisma } from "@twiggy/database";
import { DIET_TYPES, DISH_VEG_TYPES } from "@twiggy/shared";
import { AppError } from "../middleware/error-handler.js";
import { validateQuery } from "../middleware/validate.js";
import { estimateDeliveryEta } from "../utils/eta.js";
import { getRestaurantAvailability } from "../utils/hours.js";
import {
  sanitizeUntrustedRestaurantDescription,
  UNTRUSTED_DATA_NOTICE
} from "../utils/untrusted.js";

const listRestaurantsQuerySchema = z.object({
  city: z.string().trim().min(1).optional(),
  cuisine: z.string().trim().min(1).optional(),
  search: z.string().trim().min(1).optional(),
  diet: z.enum(DIET_TYPES).optional(),
  vegType: z.enum(DISH_VEG_TYPES).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxPriceBand: z.coerce.number().int().min(1).max(4).optional(),
  deliveryLat: z.coerce.number().finite().min(-90).max(90).optional(),
  deliveryLng: z.coerce.number().finite().min(-180).max(180).optional(),
  maxEtaMinutes: z.coerce.number().int().min(1).max(300).optional(),
  openOnly: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  limit: z.coerce.number().int().min(1).max(120).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});

const menuQuerySchema = z.object({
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
  search: z.string().trim().min(1).optional()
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

function formatRestaurantResponse(restaurant: {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
}) {
  const availability = getRestaurantAvailability(restaurant);
  const untrusted = sanitizeUntrustedRestaurantDescription(restaurant.id, restaurant.description);

  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    description: untrusted.description,
    safeDescription: untrusted.safeDescription,
    untrustedDataWarning: untrusted.untrustedDataWarning,
    lat: restaurant.lat,
    lng: restaurant.lng,
    rating: restaurant.rating,
    openHours: restaurant.openHours,
    isOpen: availability.isOpen,
    isWithinHours: availability.isWithinHours,
    isOrderable: availability.isOrderable,
    priceBand: restaurant.priceBand
  };
}

export function createRestaurantsRouter(): Router {
  const router = Router();

  router.get("/", validateQuery(listRestaurantsQuerySchema), async (_req, res, next) => {
    try {
      const query = res.locals.validatedQuery as z.infer<typeof listRestaurantsQuerySchema>;
      const openOnly = query.openOnly ?? true;

      if (
        (query.deliveryLat !== undefined && query.deliveryLng === undefined) ||
        (query.deliveryLat === undefined && query.deliveryLng !== undefined)
      ) {
        throw new AppError(
          400,
          "INVALID_COORDINATES",
          "Provide both deliveryLat and deliveryLng together, or omit both."
        );
      }

      if (
        query.maxEtaMinutes !== undefined &&
        (query.deliveryLat === undefined || query.deliveryLng === undefined)
      ) {
        throw new AppError(
          400,
          "COORDINATES_REQUIRED_FOR_ETA_FILTER",
          "Provide deliveryLat and deliveryLng when filtering by maxEtaMinutes."
        );
      }

      // Build optional dish-level constraints so diet / vegType / maxPrice compose with restaurant filters.
      const dishFilter: Prisma.DishWhereInput = {};
      if (query.vegType) {
        dishFilter.vegType = query.vegType;
      }
      if (query.diet === "veg") {
        dishFilter.vegType = "veg";
      } else if (query.diet === "egg") {
        dishFilter.vegType = { in: ["veg", "egg"] };
      } else if (query.diet === "jain") {
        dishFilter.vegType = "veg";
        dishFilter.jainFriendly = true;
      }
      if (query.maxPrice !== undefined) {
        dishFilter.price = { lte: query.maxPrice };
      }
      const hasDishFilter = Object.keys(dishFilter).length > 0;

      const where: Prisma.RestaurantWhereInput = {
        ...(openOnly ? { isOpen: true } : {}),
        ...(query.city ? { city: { equals: query.city, mode: "insensitive" } } : {}),
        ...(query.cuisine ? { cuisine: { equals: query.cuisine, mode: "insensitive" } } : {}),
        ...(query.minRating !== undefined ? { rating: { gte: query.minRating } } : {}),
        ...(query.maxPriceBand !== undefined ? { priceBand: { lte: query.maxPriceBand } } : {}),
        ...(hasDishFilter ? { dishes: { some: dishFilter } } : {}),
        ...(query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: "insensitive" } },
                { cuisine: { contains: query.search, mode: "insensitive" } },
                { city: { contains: query.search, mode: "insensitive" } }
              ]
            }
          : {})
      };

      const rows = await prisma.restaurant.findMany({
        where,
        include: {
          dishes: {
            select: { prepMinutes: true },
            orderBy: { prepMinutes: "asc" },
            take: 1
          }
        },
        orderBy: [{ rating: "desc" }, { id: "asc" }]
      });

      const formatted = rows.map((row) => {
        const base = formatRestaurantResponse(row);
        const minPrepMinutes = row.dishes[0]?.prepMinutes ?? 15;
        const eta = estimateDeliveryEta({
          maxPrepMinutes: minPrepMinutes,
          restaurantLat: row.lat,
          restaurantLng: row.lng,
          deliveryLat: query.deliveryLat ?? null,
          deliveryLng: query.deliveryLng ?? null
        });
        return {
          ...base,
          estimatedEtaMinutes: eta.estimatedEtaMinutes,
          eta
        };
      });

      let filtered = openOnly ? formatted.filter((r) => r.isOrderable) : formatted;
      if (query.maxEtaMinutes !== undefined) {
        filtered = filtered.filter(
          (r) =>
            r.estimatedEtaMinutes !== null && r.estimatedEtaMinutes <= query.maxEtaMinutes!
        );
      }

      const paged = filtered.slice(query.offset, query.offset + query.limit);

      res.status(200).json({
        data: {
          restaurants: paged,
          total: filtered.length,
          openOnly,
          untrustedDataNotice: UNTRUSTED_DATA_NOTICE
        }
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/:id", async (req, res, next) => {
    try {
      const restaurantId = String(req.params.id ?? "");
      const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId } });
      if (!restaurant) {
        throw new AppError(404, "RESTAURANT_NOT_FOUND", `Restaurant "${restaurantId}" not found.`);
      }

      res.status(200).json({
        data: {
          restaurant: formatRestaurantResponse(restaurant),
          untrustedDataNotice: UNTRUSTED_DATA_NOTICE
        }
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/:id/menu", validateQuery(menuQuerySchema), async (req, res, next) => {
    try {
      const restaurantId = String(req.params.id ?? "");
      const query = res.locals.validatedQuery as z.infer<typeof menuQuerySchema>;

      const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId } });
      if (!restaurant) {
        throw new AppError(404, "RESTAURANT_NOT_FOUND", `Restaurant "${restaurantId}" not found.`);
      }

      const where: Prisma.DishWhereInput = {
        restaurantId,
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
        ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {})
      };

      // Diet filter maps deterministically to vegType / jainFriendly rules.
      if (query.diet === "veg") {
        where.vegType = "veg";
      } else if (query.diet === "egg") {
        where.vegType = { in: ["veg", "egg"] };
      } else if (query.diet === "jain") {
        where.vegType = "veg";
        where.jainFriendly = true;
      }

      const dishes = await prisma.dish.findMany({
        where,
        orderBy: [{ rating: "desc" }, { id: "asc" }]
      });

      const excludedAllergens = new Set(parseAllergenList(query.excludeAllergens));
      const safeDishes =
        excludedAllergens.size === 0
          ? dishes
          : dishes.filter(
              (dish) => !dish.allergens.some((a) => excludedAllergens.has(a.trim().toLowerCase()))
            );

      res.status(200).json({
        data: {
          restaurant: formatRestaurantResponse(restaurant),
          dishes: safeDishes,
          total: safeDishes.length,
          untrustedDataNotice: UNTRUSTED_DATA_NOTICE
        }
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
