import { loadMcpEnv, loadRootEnv } from "./config/env.js";
import { createMcpApp } from "./server.js";

export { createMcpApp, createTwiggyMcpServer } from "./server.js";
export { CommerceApiClient, CommerceApiError } from "./client/commerce-api.js";
export { McpToolRegistry, PLANNED_MCP_TOOLS } from "./tools/registry.js";
export { registerTwiggyTools } from "./tools/register-tools.js";
export { requireMcpAuth } from "./middleware/auth.js";

function startMcpServer(): void {
  loadRootEnv();
  const env = loadMcpEnv();
  const app = createMcpApp(env);

  const server = app.listen(env.MCP_PORT, () => {
    console.log(`[twiggy-mcp] MCP server listening on http://localhost:${env.MCP_PORT}`);
    console.log(`[twiggy-mcp] MCP endpoint: http://localhost:${env.MCP_PORT}/mcp`);
    console.log(`[twiggy-mcp] Forwarding tool calls to Commerce API: ${env.API_BASE_URL}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[twiggy-mcp] Received ${signal}, shutting down gracefully...`);
    server.close(() => {
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

const isDirectExecution =
  typeof process.argv[1] === "string" &&
  (process.argv[1].endsWith("src/index.ts") ||
    process.argv[1].endsWith("src\\index.ts") ||
    process.argv[1].endsWith("dist/index.js") ||
    process.argv[1].endsWith("dist\\index.js"));

if (isDirectExecution) {
  startMcpServer();
}
