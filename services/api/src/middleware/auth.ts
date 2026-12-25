import type { NextFunction, Request, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import type { AuthUserContext } from "@twiggy/shared";
import { AppError } from "./error-handler.js";

export interface AuthenticatedRequest extends Request {
  user?: AuthUserContext;
  bearerToken?: string;
}

function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) {
    return null;
  }
  const [scheme, token] = headerValue.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token || token.trim().length === 0) {
    return null;
  }
  return token.trim();
}

/**
 * JWT authentication middleware foundation for per-user data isolation.
 * Full login/registration/token-issuance endpoints will be built in Phase 4.
 */
export function requireAuth(jwtSecret?: string): RequestHandler {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      next(new AppError(401, "UNAUTHORIZED", "Missing or malformed Authorization Bearer token."));
      return;
    }

    const secret = jwtSecret ?? process.env.JWT_SECRET;
    if (!secret || secret.trim().length === 0) {
      next(
        new AppError(
          503,
          "AUTH_NOT_CONFIGURED",
          "JWT_SECRET is not configured on the server. Set it in .env to enable authentication."
        )
      );
      return;
    }

    try {
      const payload = jwt.verify(token, secret);
      if (typeof payload !== "object" || payload === null || typeof payload.sub !== "string") {
        next(new AppError(401, "UNAUTHORIZED", "Invalid authentication token payload."));
        return;
      }

      req.user = {
        userId: payload.sub,
        email: typeof payload.email === "string" ? payload.email : "",
        role: payload.role === "ADMIN" ? "ADMIN" : "USER"
      };
      req.bearerToken = token;
      next();
    } catch {
      next(new AppError(401, "UNAUTHORIZED", "Invalid or expired authentication token."));
    }
  };
}

export function optionalAuth(jwtSecret?: string): RequestHandler {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req.headers.authorization);
    const secret = jwtSecret ?? process.env.JWT_SECRET;
    if (!token || !secret) {
      next();
      return;
    }

    try {
      const payload = jwt.verify(token, secret);
      if (typeof payload === "object" && payload !== null && typeof payload.sub === "string") {
        req.user = {
          userId: payload.sub,
          email: typeof payload.email === "string" ? payload.email : "",
          role: payload.role === "ADMIN" ? "ADMIN" : "USER"
        };
        req.bearerToken = token;
      }
    } catch {
      // Ignore invalid optional tokens; protected routes must use requireAuth.
    }

    next();
  };
}
