import { loadRootEnv } from "@twiggy/database";
import { createApp } from "./app.js";
import { loadApiEnv } from "./config/env.js";
import { startOrderStatusSimulator, stopOrderStatusSimulator } from "./utils/order-simulator.js";

export { createApp } from "./app.js";
export { loadApiEnv } from "./config/env.js";
export { AppError } from "./middleware/error-handler.js";
export { requireAuth, optionalAuth } from "./middleware/auth.js";

function startServer(): void {
  // Always load monorepo root `.env` regardless of working directory.
  loadRootEnv();
  const env = loadApiEnv();
  const app = createApp(env);

  const server = app.listen(env.PORT, () => {
    console.log(`[twiggy-api] Express Commerce API listening on http://localhost:${env.PORT}`);
    console.log(`[twiggy-api] Health endpoint: http://localhost:${env.PORT}/health`);
    startOrderStatusSimulator();
  });

  const shutdown = (signal: string) => {
    console.log(`[twiggy-api] Received ${signal}, shutting down gracefully...`);
    stopOrderStatusSimulator();
    server.close(() => {
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

// Only start listening when executed directly as the entrypoint (not when imported by tests).
const isDirectExecution =
  typeof process.argv[1] === "string" &&
  (process.argv[1].endsWith("src/index.ts") ||
    process.argv[1].endsWith("src\\index.ts") ||
    process.argv[1].endsWith("dist/index.js") ||
    process.argv[1].endsWith("dist\\index.js"));

if (isDirectExecution) {
  startServer();
}
