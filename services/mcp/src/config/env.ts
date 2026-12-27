import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_ENV_PATH = path.resolve(__dirname, "..", "..", "..", "..", ".env");

let rootEnvLoaded = false;

/**
 * Loads the monorepo root `.env` file regardless of working directory.
 * Existing shell environment variables win.
 */
export function loadRootEnv(): void {
  if (rootEnvLoaded) {
    return;
  }
  if (existsSync(ROOT_ENV_PATH)) {
    dotenv.config({ path: ROOT_ENV_PATH });
  }
  rootEnvLoaded = true;
}

const frontendUrlsSchema = z
  .string()
  .default("http://localhost:3000")
  .refine(
    (val) =>
      val
        .split(",")
        .map((u) => u.trim())
        .filter(Boolean)
        .every((u) => {
          try {
            new URL(u);
            return true;
          } catch {
            return false;
          }
        }),
    "FRONTEND_URL must be a valid URL or comma-separated list of URLs"
  );

const mcpEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MCP_PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  API_BASE_URL: z.string().url().default("http://localhost:4000"),
  FRONTEND_URL: frontendUrlsSchema,
  JWT_SECRET: z.string().optional()
});

export type McpEnv = z.infer<typeof mcpEnvSchema>;

export function loadMcpEnv(rawEnv: NodeJS.ProcessEnv = process.env): McpEnv {
  const parsed = mcpEnvSchema.safeParse({
    NODE_ENV: rawEnv.NODE_ENV || undefined,
    MCP_PORT:
      rawEnv.MCP_PORT ||
      (rawEnv.NODE_ENV === "production" ? rawEnv.PORT : undefined) ||
      undefined,
    API_BASE_URL: rawEnv.API_BASE_URL || undefined,
    FRONTEND_URL: rawEnv.FRONTEND_URL || undefined,
    JWT_SECRET: rawEnv.JWT_SECRET || undefined
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid MCP environment configuration: ${details}`);
  }

  return parsed.data;
}
