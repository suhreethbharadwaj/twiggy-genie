import { Router } from "express";
import { z } from "zod";
import { prisma } from "@twiggy/database";
import { DIET_TYPES } from "@twiggy/shared";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";

const updateProfileSchema = z.object({
  diet: z.enum(DIET_TYPES).optional(),
  allergens: z
    .array(z.string().trim().min(1).max(40))
    .transform((items) => Array.from(new Set(items.map((item) => item.toLowerCase()))))
    .optional(),
  defaultCity: z.string().trim().min(1).max(60).nullable().optional(),
  defaultAddress: z.string().trim().min(1).max(300).nullable().optional(),
  budgetPerOrderInr: z.number().int().positive().max(100000).nullable().optional(),
  preferredLanguage: z.enum(["en", "hinglish"]).optional()
});

export function createProfileRouter(jwtSecret?: string): Router {
  const router = Router();
  router.use(requireAuth(jwtSecret));

  router.get("/", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const profile = await prisma.userProfile.upsert({
        where: { userId },
        create: {
          userId,
          diet: "veg",
          allergens: [],
          preferredLanguage: "en"
        },
        update: {}
      });

      res.status(200).json({ data: profile });
    } catch (error) {
      next(error);
    }
  });

  router.put("/", validateBody(updateProfileSchema), async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const body = req.body as z.infer<typeof updateProfileSchema>;

      const profile = await prisma.userProfile.upsert({
        where: { userId },
        create: {
          userId,
          diet: body.diet ?? "veg",
          allergens: body.allergens ?? [],
          defaultCity: body.defaultCity ?? null,
          defaultAddress: body.defaultAddress ?? null,
          budgetPerOrderInr: body.budgetPerOrderInr ?? null,
          preferredLanguage: body.preferredLanguage ?? "en"
        },
        update: {
          ...(body.diet !== undefined ? { diet: body.diet } : {}),
          ...(body.allergens !== undefined ? { allergens: body.allergens } : {}),
          ...(body.defaultCity !== undefined ? { defaultCity: body.defaultCity } : {}),
          ...(body.defaultAddress !== undefined ? { defaultAddress: body.defaultAddress } : {}),
          ...(body.budgetPerOrderInr !== undefined
            ? { budgetPerOrderInr: body.budgetPerOrderInr }
            : {}),
          ...(body.preferredLanguage !== undefined
            ? { preferredLanguage: body.preferredLanguage }
            : {})
        }
      });

      res.status(200).json({ data: profile });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
