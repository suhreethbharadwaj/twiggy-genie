import { Router } from "express";
import type { ApiEnv } from "../config/env.js";
import { requireAuth } from "../middleware/auth.js";
import { AppError } from "../middleware/error-handler.js";
import { createAddressesRouter } from "./addresses.js";
import { createAgentRouter } from "./agent.js";
import { createAuthRouter } from "./auth.js";
import { createCartRouter } from "./cart.js";
import { createDishesRouter } from "./dishes.js";
import { createGroupOrdersRouter } from "./group-orders.js";
import { healthRouter } from "./health.js";
import { createOrdersRouter } from "./orders.js";
import { createProfileRouter } from "./profile.js";
import { createRestaurantsRouter } from "./restaurants.js";

function createPlannedRouter(featureName: string, protectedRoute: boolean, jwtSecret?: string): Router {
  const router = Router();
  if (protectedRoute) {
    router.use(requireAuth(jwtSecret));
  }
  router.all("/*splat", (_req, _res, next) => {
    next(
      new AppError(
        501,
        "NOT_IMPLEMENTED",
        `${featureName} endpoints are planned for a later phase and are not yet implemented.`
      )
    );
  });
  router.all("/", (_req, _res, next) => {
    next(
      new AppError(
        501,
        "NOT_IMPLEMENTED",
        `${featureName} endpoints are planned for a later phase and are not yet implemented.`
      )
    );
  });
  return router;
}

export function registerRoutes(env?: Partial<ApiEnv>): Router {
  const rootRouter = Router();
  const jwtSecret = env?.JWT_SECRET;

  rootRouter.use(healthRouter);

  const apiV1 = Router();
  apiV1.get("/", (_req, res) => {
    res.status(200).json({
      service: "@twiggy/api",
      version: "v1",
      status: "commerce_api_active",
      activeModel: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
      implementedModules: ["auth", "profile", "addresses", "restaurants", "dishes", "cart", "orders", "agent", "group-orders"],
      plannedModules: ["events"]
    });
  });

  apiV1.use("/auth", createAuthRouter(jwtSecret));
  apiV1.use("/profile", createProfileRouter(jwtSecret));
  apiV1.use("/addresses", createAddressesRouter(jwtSecret));
  apiV1.use("/restaurants", createRestaurantsRouter());
  apiV1.use("/dishes", createDishesRouter(jwtSecret));
  apiV1.use("/cart", createCartRouter(jwtSecret));
  apiV1.use("/orders", createOrdersRouter(jwtSecret));
  apiV1.use("/agent", createAgentRouter(jwtSecret));
  apiV1.use("/group-orders", createGroupOrdersRouter(jwtSecret));
  apiV1.use("/events", createPlannedRouter("Live Tracking SSE", true, jwtSecret));

  rootRouter.use("/api/v1", apiV1);

  return rootRouter;
}
