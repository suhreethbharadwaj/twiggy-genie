import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { loadAgentEnv, type AgentEnv } from "../config/env.js";

/**
 * Creates a configured Vercel AI SDK Google (Gemini) provider.
 * Never hardcode API keys; always read GEMINI_API_KEY from the environment.
 */
export function createGeminiProvider(env: Partial<AgentEnv> = loadAgentEnv()) {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not set. Add it to your local .env file before invoking the AI agent."
    );
  }
  return createGoogleGenerativeAI({ apiKey });
}

export function getGeminiModel(env: Partial<AgentEnv> = loadAgentEnv()) {
  const modelId = env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
  const provider = createGeminiProvider(env);
  return provider(modelId);
}
