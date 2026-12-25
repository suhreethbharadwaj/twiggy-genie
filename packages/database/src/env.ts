import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
export const ROOT_ENV_PATH = path.join(REPO_ROOT, ".env");

let envLoaded = false;

/**
 * Loads the monorepo root `.env` file regardless of which workspace directory
 * the command is launched from. Existing shell environment variables win.
 */
export function loadRootEnv(): void {
  if (envLoaded) {
    return;
  }
  if (existsSync(ROOT_ENV_PATH)) {
    dotenv.config({ path: ROOT_ENV_PATH });
  }
  envLoaded = true;
}

const databaseEnvSchema = z.object({
  DATABASE_URL: z
    .string({ required_error: "DATABASE_URL is not set." })
    .trim()
    .min(1, "DATABASE_URL is empty.")
    .refine(
      (value) => value.startsWith("postgresql://") || value.startsWith("postgres://"),
      "DATABASE_URL must start with postgresql:// or postgres://"
    )
});

export function validateDatabaseEnv(env: NodeJS.ProcessEnv = process.env): string {
  const parsed = databaseEnvSchema.safeParse(env);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]?.message ?? "Invalid DATABASE_URL";
    throw new Error(
      `Database configuration error: ${issue}\n` +
        `Set DATABASE_URL in ${ROOT_ENV_PATH} (for Neon: postgresql://<user>:<password>@<host>/<db>?sslmode=require).`
    );
  }
  return parsed.data.DATABASE_URL;
}

export function isDatabaseConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.DATABASE_URL && env.DATABASE_URL.trim().length > 0);
}
