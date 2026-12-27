import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import type { ApiEnv } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { registerRoutes } from "./routes/index.js";

function buildAllowedOrigins(frontendUrl: string): string[] {
  const origins = new Set<string>();
  for (const raw of frontendUrl.split(",")) {
    const cleaned = raw.trim().replace(/\/+$/, "");
    if (!cleaned) continue;
    origins.add(cleaned);
    if (cleaned.includes("://localhost")) {
      origins.add(cleaned.replace("://localhost", "://127.0.0.1"));
    } else if (cleaned.includes("://127.0.0.1")) {
      origins.add(cleaned.replace("://127.0.0.1", "://localhost"));
    }
  }
  return Array.from(origins);
}

export function createApp(env?: Partial<ApiEnv>): Express {
  const app = express();
  const frontendUrl = env?.FRONTEND_URL ?? process.env.FRONTEND_URL ?? "http://localhost:3000";

  app.use(helmet());
  app.use(
    cors({
      origin: buildAllowedOrigins(frontendUrl),
      credentials: true
    })
  );
  app.use(express.json({ limit: "1mb" }));

  app.use(registerRoutes(env));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
