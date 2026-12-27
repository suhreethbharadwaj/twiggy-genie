import bcrypt from "bcryptjs";
import { Router } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "@twiggy/database";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { AppError } from "../middleware/error-handler.js";
import { validateBody } from "../middleware/validate.js";
import { normalizeIndianPhone } from "../utils/sms.js";

const BCRYPT_SALT_ROUNDS = 10;
const JWT_EXPIRES_IN = "7d";

const registerSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8, "Password must be at least 8 characters long.").max(128),
  name: z.string().trim().min(1, "Name is required.").max(100),
  phone: z.string().trim().max(20).optional()
});

const loginSchema = z
  .object({
    email: z.string().trim().min(1).optional(),
    identifier: z.string().trim().min(1).optional(),
    password: z.string().min(1, "Password is required.")
  })
  .refine((data) => Boolean((data.identifier ?? data.email)?.trim()), {
    message: "Email or phone number is required."
  });

function getJwtSecret(explicitSecret?: string): string {
  const secret = explicitSecret ?? process.env.JWT_SECRET;
  if (!secret || secret.trim().length === 0) {
    throw new AppError(
      503,
      "AUTH_NOT_CONFIGURED",
      "JWT_SECRET is not configured on the server. Set it in .env."
    );
  }
  return secret;
}

function signUserToken(userId: string, email: string, explicitSecret?: string): string {
  const secret = getJwtSecret(explicitSecret);
  return jwt.sign({ sub: userId, email, role: "USER" }, secret, {
    expiresIn: JWT_EXPIRES_IN
  });
}

export function createAuthRouter(jwtSecret?: string): Router {
  const router = Router();

  router.post("/register", validateBody(registerSchema), async (req, res, next) => {
    try {
      const { email, password, name, phone: rawPhone } = req.body as z.infer<typeof registerSchema>;

      let normalizedPhone: string | null = null;
      if (rawPhone && rawPhone.trim().length > 0) {
        normalizedPhone = normalizeIndianPhone(rawPhone);
        if (!normalizedPhone) {
          throw new AppError(
            400,
            "INVALID_PHONE",
            "Please enter a valid 10-digit Indian mobile number."
          );
        }
      }

      const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (existing) {
        throw new AppError(409, "EMAIL_ALREADY_EXISTS", "An account with this email already exists.");
      }

      if (normalizedPhone) {
        const existingPhone = await prisma.user.findUnique({
          where: { phone: normalizedPhone },
          select: { id: true }
        });
        if (existingPhone) {
          throw new AppError(
            409,
            "PHONE_ALREADY_EXISTS",
            "An account with this phone number already exists."
          );
        }
      }

      const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

      const created = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            phone: normalizedPhone,
            name,
            passwordHash
          },
          select: {
            id: true,
            email: true,
            phone: true,
            name: true,
            createdAt: true,
            updatedAt: true
          }
        });

        const profile = await tx.userProfile.create({
          data: {
            userId: user.id,
            diet: "veg",
            allergens: [],
            preferredLanguage: "en"
          }
        });

        return { user, profile };
      });

      const token = signUserToken(created.user.id, created.user.email, jwtSecret);

      res.status(201).json({
        data: {
          token,
          user: created.user,
          profile: created.profile
        }
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/login", validateBody(loginSchema), async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof loginSchema>;
      const rawIdentifier = (body.identifier ?? body.email ?? "").trim();
      const asPhone = normalizeIndianPhone(rawIdentifier);
      const asEmail = rawIdentifier.includes("@") ? rawIdentifier.toLowerCase() : null;

      const user = await prisma.user.findUnique({
        where: asPhone ? { phone: asPhone } : { email: asEmail ?? rawIdentifier.toLowerCase() },
        include: { profile: true }
      });

      if (!user) {
        throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email/phone or password.");
      }

      const passwordMatches = await bcrypt.compare(body.password, user.passwordHash);
      if (!passwordMatches) {
        throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email/phone or password.");
      }

      const token = signUserToken(user.id, user.email, jwtSecret);

      res.status(200).json({
        data: {
          token,
          user: {
            id: user.id,
            email: user.email,
            phone: user.phone,
            name: user.name,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt
          },
          profile: user.profile
        }
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/me", requireAuth(jwtSecret), async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.userId;
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          phone: true,
          name: true,
          createdAt: true,
          updatedAt: true,
          profile: true
        }
      });

      if (!user) {
        throw new AppError(404, "USER_NOT_FOUND", "Authenticated user no longer exists.");
      }

      res.status(200).json({ data: user });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
