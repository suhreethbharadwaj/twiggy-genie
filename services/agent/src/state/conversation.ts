import type { DietType } from "@twiggy/shared";

export type ConversationRole = "user" | "assistant" | "system" | "tool";

export interface ConversationMessage {
  id: string;
  role: ConversationRole;
  content: string;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

export interface ConversationState {
  conversationId: string;
  userId: string;
  language: "en" | "hinglish";
  dietSnapshot?: DietType;
  pendingConfirmationToken?: string | null;
  messages: ConversationMessage[];
  updatedAt: string;
}

export interface ConversationStore {
  get(userId: string, conversationId: string): Promise<ConversationState | null>;
  save(state: ConversationState): Promise<void>;
  delete(userId: string, conversationId: string): Promise<void>;
  listByUser?(userId: string): Promise<ConversationState[]>;
}

/**
 * In-memory conversation store foundation keyed strictly by userId + conversationId
 * to prevent cross-user state leakage. Production persistence can be added in Phase 5+.
 */
export class InMemoryConversationStore implements ConversationStore {
  private readonly store = new Map<string, ConversationState>();

  private buildKey(userId: string, conversationId: string): string {
    return `${userId}:${conversationId}`;
  }

  async get(userId: string, conversationId: string): Promise<ConversationState | null> {
    return this.store.get(this.buildKey(userId, conversationId)) ?? null;
  }

  async save(state: ConversationState): Promise<void> {
    this.store.set(this.buildKey(state.userId, state.conversationId), state);
  }

  async delete(userId: string, conversationId: string): Promise<void> {
    this.store.delete(this.buildKey(userId, conversationId));
  }

  async listByUser(userId: string): Promise<ConversationState[]> {
    const prefix = `${userId}:`;
    return Array.from(this.store.entries())
      .filter(([key]) => key.startsWith(prefix))
      .map(([, value]) => value)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}
