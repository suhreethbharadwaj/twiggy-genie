import { isGeminiConfigured, loadAgentEnv, type AgentEnv } from "./config/env.js";
import { GENIE_SYSTEM_PROMPT_FOUNDATION } from "./prompts/system.js";
import { InMemoryConversationStore, type ConversationStore } from "./state/conversation.js";
import { AgentToolRegistry } from "./tools/registry.js";

export interface GenieAgentConfig {
  env: AgentEnv;
  systemPrompt: string;
  conversationStore: ConversationStore;
  toolRegistry: AgentToolRegistry;
  status: "foundation_not_configured" | "foundation_ready_no_tools";
}

export interface CreateGenieAgentOptions {
  env?: Partial<AgentEnv>;
  conversationStore?: ConversationStore;
  toolRegistry?: AgentToolRegistry;
}

/**
 * Initializes the Twiggy Genie agent foundation.
 *
 * NOTE (Phase 3): This establishes configuration, state isolation, prompt
 * boundaries, streaming event formats, and tool registration architecture.
 * Live multi-turn Gemini tool calling is intentionally deferred to Phase 6.
 */
export function createGenieAgent(options: CreateGenieAgentOptions = {}): GenieAgentConfig {
  const baseEnv = loadAgentEnv();
  const env: AgentEnv = {
    ...baseEnv,
    ...options.env
  };

  const conversationStore = options.conversationStore ?? new InMemoryConversationStore();
  const toolRegistry = options.toolRegistry ?? new AgentToolRegistry();

  return {
    env,
    systemPrompt: GENIE_SYSTEM_PROMPT_FOUNDATION,
    conversationStore,
    toolRegistry,
    status: isGeminiConfigured(env) ? "foundation_ready_no_tools" : "foundation_not_configured"
  };
}
