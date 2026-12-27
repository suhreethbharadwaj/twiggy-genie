import { z } from "zod";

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

const apiEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  FRONTEND_URL: frontendUrlsSchema,
  DATABASE_URL: z.string().optional(),
  JWT_SECRET: z.string().optional()
});

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export function loadApiEnv(rawEnv: NodeJS.ProcessEnv = process.env): ApiEnv {
  const parsed = apiEnvSchema.safeParse({
    NODE_ENV: rawEnv.NODE_ENV || undefined,
    PORT: rawEnv.PORT || undefined,
    FRONTEND_URL: rawEnv.FRONTEND_URL || undefined,
    DATABASE_URL: rawEnv.DATABASE_URL || undefined,
    JWT_SECRET: rawEnv.JWT_SECRET || undefined
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid API environment configuration: ${details}`);
  }

  return parsed.data;
}
