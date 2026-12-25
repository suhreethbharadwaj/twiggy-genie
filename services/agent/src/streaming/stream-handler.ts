export type AgentStreamEvent =
  | { type: "conversation"; conversationId: string }
  | { type: "text-delta"; delta: string }
  | { type: "tool-call"; toolName: string; input: unknown }
  | { type: "tool-result"; toolName: string; output: unknown }
  | { type: "guardrail-warning"; rule: string; message: string }
  | { type: "error"; message: string }
  | { type: "done"; conversationId?: string; text?: string };

export interface StreamEmitter {
  emit(event: AgentStreamEvent): void;
  close(): void;
}

/**
 * Formats an AgentStreamEvent as a Server-Sent Events (SSE) payload chunk.
 */
export function formatSseEvent(event: AgentStreamEvent): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}
