import type { NextFunction, Request, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import type { AuthUserContext } from "@twiggy/shared";

export interface McpAuthenticatedRequest extends Request {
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
 * Auth middleware for the /mcp Streamable HTTP endpoint.
 * Strictly validates JWT Bearer tokens server-side and attaches the verified
 * user identity + raw token for forwarding to the Express Commerce API.
 * No authentication bypass exists, and client-supplied user IDs are never trusted.
 */
export function requireMcpAuth(jwtSecret?: string): RequestHandler {
  return (req: McpAuthenticatedRequest, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "Missing or malformed Authorization Bearer token for /mcp."
        }
      });
      return;
    }

    const secret = jwtSecret ?? process.env.JWT_SECRET;
    if (!secret || secret.trim().length === 0) {
      res.status(503).json({
        error: {
          code: "AUTH_NOT_CONFIGURED",
          message: "JWT_SECRET is not configured on the MCP server."
        }
      });
      return;
    }

    try {
      const payload = jwt.verify(token, secret);
      if (typeof payload !== "object" || payload === null || typeof payload.sub !== "string") {
        res.status(401).json({
          error: {
            code: "UNAUTHORIZED",
            message: "Invalid MCP authentication token payload."
          }
        });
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
      res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "Invalid or expired MCP authentication token."
        }
      });
    }
  };
}
