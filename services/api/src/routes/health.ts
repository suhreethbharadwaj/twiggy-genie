import { Router } from "express";
import type { HealthResponse } from "@twiggy/shared";

export const healthRouter = Router();

healthRouter.get("/health", (_req, res) => {
  const payload: HealthResponse = {
    status: "ok",
    service: "@twiggy/api",
    version: "0.1.0",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    environment: process.env.NODE_ENV ?? "development"
  };

  res.status(200).json(payload);
});
