import { z } from "zod";

const agentEnvSchema = z.object({
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
  API_BASE_URL: z.string().url().default("http://localhost:4000"),
  MCP_URL: z.string().url().default("http://localhost:4001/mcp")
});

export type AgentEnv = z.infer<typeof agentEnvSchema>;

export function loadAgentEnv(rawEnv: NodeJS.ProcessEnv = process.env): AgentEnv {
  const parsed = agentEnvSchema.safeParse({
    GEMINI_API_KEY: rawEnv.GEMINI_API_KEY || undefined,
    GEMINI_MODEL: rawEnv.GEMINI_MODEL || undefined,
    API_BASE_URL: rawEnv.API_BASE_URL || undefined,
    MCP_URL: rawEnv.MCP_URL || undefined
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid agent environment configuration: ${details}`);
  }

  return parsed.data;
}

export function isGeminiConfigured(env: Partial<AgentEnv> = loadAgentEnv()): boolean {
  return Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 0);
}
