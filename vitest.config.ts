import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globals: false
  },
  resolve: {
    alias: {
      "@twiggy/shared": path.resolve(__dirname, "packages/shared/src/index.ts"),
      "@twiggy/guardrails": path.resolve(__dirname, "packages/guardrails/src/index.ts"),
      "@twiggy/database": path.resolve(__dirname, "packages/database/src/index.ts"),
      "@twiggy/api": path.resolve(__dirname, "services/api/src/index.ts"),
      "@twiggy/mcp": path.resolve(__dirname, "services/mcp/src/index.ts"),
      "@twiggy/agent": path.resolve(__dirname, "services/agent/src/index.ts")
    }
  }
});
