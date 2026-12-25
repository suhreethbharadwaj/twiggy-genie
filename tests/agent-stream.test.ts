import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { formatSseEvent, InMemoryConversationStore } from "@twiggy/agent";
import { createApp } from "../services/api/src/app.js";

describe("Agent SSE streaming & API endpoint contract", () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApp({
      FRONTEND_URL: "http://localhost:3000",
      JWT_SECRET: "unit-test-secret-key-for-agent-sse"
    });
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("formats AgentStreamEvent payloads as valid SSE chunks", () => {
    const chunk = formatSseEvent({ type: "text-delta", delta: "Hello" });
    expect(chunk).toBe('event: text-delta\ndata: {"type":"text-delta","delta":"Hello"}\n\n');
  });

  it("isolates conversation state strictly by userId + conversationId", async () => {
    const store = new InMemoryConversationStore();
    await store.save({
      conversationId: "conv-1",
      userId: "user-a",
      language: "en",
      messages: [
        { id: "m1", role: "user", content: "Private message A", createdAt: new Date().toISOString() }
      ],
      updatedAt: new Date().toISOString()
    });

    expect(await store.get("user-a", "conv-1")).not.toBeNull();
    expect(await store.get("user-b", "conv-1")).toBeNull();
    expect(await store.listByUser("user-b")).toHaveLength(0);
  });

  it("requires authentication on POST /api/v1/agent/chat and GET /api/v1/agent/conversations", async () => {
    const chatRes = await fetch(`${baseUrl}/api/v1/agent/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "hi" })
    });
    expect(chatRes.status).toBe(401);

    const listRes = await fetch(`${baseUrl}/api/v1/agent/conversations`);
    expect(listRes.status).toBe(401);
  });
});
