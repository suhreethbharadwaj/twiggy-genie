import { randomUUID } from "node:crypto";
import { stepCountIs, streamText, type ModelMessage } from "ai";
import { loadAgentEnv, type AgentEnv } from "./config/env.js";
import { createMcpToolSession } from "./mcp/client.js";
import { GENIE_SYSTEM_PROMPT_FOUNDATION } from "./prompts/system.js";
import { getGeminiModel } from "./providers/gemini.js";
import {
  InMemoryConversationStore,
  type ConversationMessage,
  type ConversationState,
  type ConversationStore
} from "./state/conversation.js";
import type { AgentStreamEvent } from "./streaming/stream-handler.js";

const MAX_AGENT_STEPS = 8;
const MAX_HISTORY_MESSAGES = 24;

export interface StreamGenieChatOptions {
  userId: string;
  bearerToken: string;
  genieChatProof?: string;
  message: string;
  conversationId?: string;
  env?: Partial<AgentEnv>;
  conversationStore?: ConversationStore;
  abortSignal?: AbortSignal;
  onEvent?: (event: AgentStreamEvent) => void;
}

export interface RunGenieChatResult {
  conversationId: string;
  text: string;
  toolCalls: Array<{ toolName: string; input: unknown }>;
  toolResults: Array<{ toolName: string; output: unknown }>;
  events: AgentStreamEvent[];
}

function toModelMessages(messages: ConversationMessage[]): ModelMessage[] {
  return messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .slice(-MAX_HISTORY_MESSAGES)
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content
    }));
}

/**
 * Streams a multi-turn Gemini + MCP conversation turn strictly scoped to the
 * authenticated caller's userId and verified Bearer JWT.
 */
export async function streamGenieChat(
  options: StreamGenieChatOptions
): Promise<RunGenieChatResult> {
  const baseEnv = loadAgentEnv();
  const env: AgentEnv = {
    ...baseEnv,
    ...options.env
  };

  const store = options.conversationStore ?? new InMemoryConversationStore();
  const conversationId = options.conversationId?.trim() || randomUUID();
  const events: AgentStreamEvent[] = [];
  const toolCalls: Array<{ toolName: string; input: unknown }> = [];
  const toolResults: Array<{ toolName: string; output: unknown }> = [];

  const emit = (event: AgentStreamEvent) => {
    events.push(event);
    options.onEvent?.(event);
  };

  emit({ type: "conversation", conversationId });

  const existing = await store.get(options.userId, conversationId);
  const nowIso = new Date().toISOString();

  const userMessage: ConversationMessage = {
    id: randomUUID(),
    role: "user",
    content: options.message,
    createdAt: nowIso
  };

  const state: ConversationState = existing ?? {
    conversationId,
    userId: options.userId,
    language: "en",
    messages: [],
    updatedAt: nowIso
  };

  const updatedMessages = [...state.messages, userMessage];
  const model = getGeminiModel(env);
  const session = await createMcpToolSession({
    mcpUrl: env.MCP_URL,
    bearerToken: options.bearerToken,
    genieChatProof: options.genieChatProof
  });

  let fullText = "";

  try {
    const result = streamText({
      model,
      system: GENIE_SYSTEM_PROMPT_FOUNDATION,
      messages: toModelMessages(updatedMessages),
      tools: session.tools,
      stopWhen: stepCountIs(MAX_AGENT_STEPS),
      abortSignal: options.abortSignal
    });

    for await (const part of result.fullStream) {
      if (options.abortSignal?.aborted) {
        break;
      }

      if (part.type === "text-delta") {
        const delta = part.text;
        if (delta.length > 0) {
          fullText += delta;
          emit({ type: "text-delta", delta });
        }
      } else if (part.type === "tool-call") {
        const call = { toolName: part.toolName, input: part.input };
        toolCalls.push(call);
        emit({ type: "tool-call", ...call });
      } else if (part.type === "tool-result") {
        const toolResult = { toolName: part.toolName, output: part.output };
        toolResults.push(toolResult);
        emit({ type: "tool-result", ...toolResult });
      } else if (part.type === "error") {
        const message =
          part.error instanceof Error ? part.error.message : String(part.error);
        emit({ type: "error", message });
      }
    }

    const assistantMessage: ConversationMessage = {
      id: randomUUID(),
      role: "assistant",
      content: fullText,
      createdAt: new Date().toISOString(),
      metadata: {
        toolCallsCount: toolCalls.length,
        toolsUsed: Array.from(new Set(toolCalls.map((t) => t.toolName)))
      }
    };

    await store.save({
      ...state,
      messages: [...updatedMessages, assistantMessage],
      updatedAt: assistantMessage.createdAt
    });

    emit({ type: "done", conversationId, text: fullText });

    return {
      conversationId,
      text: fullText,
      toolCalls,
      toolResults,
      events
    };
  } finally {
    await session.close();
  }
}

export async function runGenieChat(
  options: Omit<StreamGenieChatOptions, "onEvent">
): Promise<RunGenieChatResult> {
  return streamGenieChat(options);
}
