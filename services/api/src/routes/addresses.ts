import { Router } from "express";
import { z } from "zod";
import { prisma } from "@twiggy/database";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { AppError } from "../middleware/error-handler.js";
import { validateBody } from "../middleware/validate.js";

const createAddressSchema = z.object({
  label: z.string().trim().min(1, "Label is required (e.g. Home, Work).").max(40),
  recipientName: z.string().trim().min(1, "Recipient name is required.").max(100),
  phone: z.string().trim().min(6).max(20).nullable().optional(),
  addressLine: z.string().trim().min(5, "Full address must be at least 5 characters.").max(300),
  city: z.string().trim().min(2).max(60),
  lat: z.number().finite().min(-90).max(90).nullable().optional(),
  lng: z.number().finite().min(-180).max(180).nullable().optional(),
  isDefault: z.boolean().optional()
});

const updateAddressSchema = createAddressSchema.partial();

function validateCoordsPair(lat?: number | null, lng?: number | null): void {
  const hasLat = typeof lat === "number";
  const hasLng = typeof lng === "number";
  if (hasLat !== hasLng) {
    throw new AppError(
      400,
      "INVALID_COORDINATES",
      "Provide both lat and lng together, or leave both empty."
    );
  }
}

export function createAddressesRouter(jwtSecret?: string): Router {
  const router = Router();
  router.use(requireAuth(jwtSecret));

  router.get("/", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const addresses = await prisma.savedAddress.findMany({
        where: { userId },
        orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }]
      });
      res.status(200).json({ data: { addresses } });
    } catch (error) {
      next(error);
    }
  });

  router.post("/", validateBody(createAddressSchema), async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const body = req.body as z.infer<typeof createAddressSchema>;
      validateCoordsPair(body.lat, body.lng);

      const address = await prisma.$transaction(
        async (tx) => {
          const count = await tx.savedAddress.count({ where: { userId } });
          const shouldBeDefault = count === 0 || Boolean(body.isDefault);

          if (shouldBeDefault) {
            await tx.savedAddress.updateMany({
              where: { userId, isDefault: true },
              data: { isDefault: false }
            });
          }

          const created = await tx.savedAddress.create({
            data: {
              userId,
              label: body.label,
              recipientName: body.recipientName,
              phone: body.phone ?? null,
              addressLine: body.addressLine,
              city: body.city,
              lat: body.lat ?? null,
              lng: body.lng ?? null,
              isDefault: shouldBeDefault
            }
          });

          if (shouldBeDefault) {
            await tx.userProfile.upsert({
              where: { userId },
              create: {
                userId,
                diet: "veg",
                allergens: [],
                preferredLanguage: "en",
                defaultAddress: created.addressLine,
                defaultCity: created.city
              },
              update: {
                defaultAddress: created.addressLine,
                defaultCity: created.city
              }
            });
          }

          return created;
        },
        { maxWait: 10000, timeout: 15000 }
      );

      res.status(201).json({ data: { address } });
    } catch (error) {
      next(error);
    }
  });

  router.put(
    "/:id",
    validateBody(updateAddressSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.user!.userId;
        const addressId = String(req.params.id ?? "");
        const body = req.body as z.infer<typeof updateAddressSchema>;

        const updated = await prisma.$transaction(
          async (tx) => {
            const existing = await tx.savedAddress.findFirst({
              where: { id: addressId, userId }
            });
            if (!existing) {
              throw new AppError(404, "ADDRESS_NOT_FOUND", "Saved address not found.");
            }

            const nextLat = body.lat !== undefined ? body.lat : existing.lat;
            const nextLng = body.lng !== undefined ? body.lng : existing.lng;
            validateCoordsPair(nextLat, nextLng);

            if (body.isDefault) {
              await tx.savedAddress.updateMany({
                where: { userId, isDefault: true, id: { not: addressId } },
                data: { isDefault: false }
              });
            }

            const saved = await tx.savedAddress.update({
              where: { id: addressId },
              data: {
                ...(body.label !== undefined ? { label: body.label } : {}),
                ...(body.recipientName !== undefined ? { recipientName: body.recipientName } : {}),
                ...(body.phone !== undefined ? { phone: body.phone } : {}),
                ...(body.addressLine !== undefined ? { addressLine: body.addressLine } : {}),
                ...(body.city !== undefined ? { city: body.city } : {}),
                ...(body.lat !== undefined ? { lat: body.lat } : {}),
                ...(body.lng !== undefined ? { lng: body.lng } : {}),
                ...(body.isDefault !== undefined ? { isDefault: body.isDefault } : {})
              }
            });

            if (saved.isDefault) {
              await tx.userProfile.updateMany({
                where: { userId },
                data: {
                  defaultAddress: saved.addressLine,
                  defaultCity: saved.city
                }
              });
            }

            return saved;
          },
          { maxWait: 10000, timeout: 15000 }
        );

        res.status(200).json({ data: { address: updated } });
      } catch (error) {
        next(error);
      }
    }
  );

  router.post("/:id/default", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const addressId = String(req.params.id ?? "");

      const updated = await prisma.$transaction(
        async (tx) => {
          const existing = await tx.savedAddress.findFirst({
            where: { id: addressId, userId }
          });
          if (!existing) {
            throw new AppError(404, "ADDRESS_NOT_FOUND", "Saved address not found.");
          }

          await tx.savedAddress.updateMany({
            where: { userId, isDefault: true },
            data: { isDefault: false }
          });

          const saved = await tx.savedAddress.update({
            where: { id: addressId },
            data: { isDefault: true }
          });

          await tx.userProfile.upsert({
            where: { userId },
            create: {
              userId,
              diet: "veg",
              allergens: [],
              preferredLanguage: "en",
              defaultAddress: saved.addressLine,
              defaultCity: saved.city
            },
            update: {
              defaultAddress: saved.addressLine,
              defaultCity: saved.city
            }
          });

          return saved;
        },
        { maxWait: 10000, timeout: 15000 }
      );

      res.status(200).json({ data: { address: updated } });
    } catch (error) {
      next(error);
    }
  });

  router.delete("/:id", async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const addressId = String(req.params.id ?? "");

      await prisma.$transaction(
        async (tx) => {
          const existing = await tx.savedAddress.findFirst({
            where: { id: addressId, userId }
          });
          if (!existing) {
            throw new AppError(404, "ADDRESS_NOT_FOUND", "Saved address not found.");
          }

          await tx.savedAddress.delete({ where: { id: addressId } });

          if (existing.isDefault) {
            const replacement = await tx.savedAddress.findFirst({
              where: { userId },
              orderBy: { updatedAt: "desc" }
            });
            if (replacement) {
              await tx.savedAddress.update({
                where: { id: replacement.id },
                data: { isDefault: true }
              });
              await tx.userProfile.updateMany({
                where: { userId },
                data: {
                  defaultAddress: replacement.addressLine,
                  defaultCity: replacement.city
                }
              });
            }
          }
        },
        { maxWait: 10000, timeout: 15000 }
      );

      res.status(200).json({ data: { deleted: true } });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
