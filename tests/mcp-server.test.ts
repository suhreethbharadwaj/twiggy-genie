import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { disconnectPrisma, loadRootEnv, prisma } from "@twiggy/database";
import { MCP_TOOL_NAMES } from "@twiggy/shared";
import { createApp as createApiApp } from "../services/api/src/app.js";
import { GENIE_CHAT_PROOF_HEADER, signGenieChatProof } from "../services/api/src/utils/chat-proof.js";
import { createMcpApp } from "../services/mcp/src/server.js";

loadRootEnv();

const hasLiveEnv = Boolean(process.env.DATABASE_URL && process.env.JWT_SECRET);

function parseToolJson(result: { content?: Array<{ type: string; text?: string }> }) {
  const firstText = result.content?.find((item) => item.type === "text")?.text;
  if (!firstText) {
    throw new Error("MCP tool result did not include a text payload.");
  }
  return JSON.parse(firstText) as Record<string, any>;
}

describe.skipIf(!hasLiveEnv)("MCP server end-to-end integration (/mcp Streamable HTTP)", () => {
  let apiServer: Server;
  let mcpServer: Server;
  let apiBaseUrl: string;
  let mcpBaseUrl: string;

  const runTag = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const emailA = `phase6-a-${runTag}@twiggy-test.local`;
  const emailB = `phase6-b-${runTag}@twiggy-test.local`;
  const password = "TestPassword123!";

  let userAId = "";
  let userBId = "";
  let tokenA = "";
  let tokenB = "";
  let clientA: Client;
  let clientB: Client;

  let safeVegDishId = "";
  let allergenDishId = "";
  let allergenName = "";
  let safeVegDishPrice = 0;

  const convMcpA = `mcp-conv-a-${runTag}`;

  async function createAuthenticatedMcpClient(
    token: string,
    name: string,
    genieChatProof?: string
  ): Promise<Client> {
    const client = new Client({ name, version: "0.1.0" });
    const transport = new StreamableHTTPClientTransport(new URL(`${mcpBaseUrl}/mcp`), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
          ...(genieChatProof ? { [GENIE_CHAT_PROOF_HEADER]: genieChatProof } : {})
        }
      }
    });
    await client.connect(transport);
    return client;
  }

  beforeAll(async () => {
    const jwtSecret = process.env.JWT_SECRET!;
    const apiApp = createApiApp({
      FRONTEND_URL: "http://localhost:3000",
      JWT_SECRET: jwtSecret
    });
    await new Promise<void>((resolve) => {
      apiServer = apiApp.listen(0, () => resolve());
    });
    apiBaseUrl = `http://127.0.0.1:${(apiServer.address() as AddressInfo).port}`;

    const mcpApp = createMcpApp({
      FRONTEND_URL: "http://localhost:3000",
      API_BASE_URL: apiBaseUrl,
      JWT_SECRET: jwtSecret
    });
    await new Promise<void>((resolve) => {
      mcpServer = mcpApp.listen(0, () => resolve());
    });
    mcpBaseUrl = `http://127.0.0.1:${(mcpServer.address() as AddressInfo).port}`;

    // Register two real users via the Commerce API.
    const regA = await fetch(`${apiBaseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailA, password, name: "MCP User A" })
    });
    const bodyA = (await regA.json()) as { data: { token: string; user: { id: string } } };
    userAId = bodyA.data.user.id;
    tokenA = bodyA.data.token;

    const regB = await fetch(`${apiBaseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailB, password, name: "MCP User B" })
    });
    const bodyB = (await regB.json()) as { data: { token: string; user: { id: string } } };
    userBId = bodyB.data.user.id;
    tokenB = bodyB.data.token;

    // Pick a real open restaurant's veg clean dish + allergen dish from seeded DB.
    const openRes = await fetch(`${apiBaseUrl}/api/v1/restaurants?openOnly=true&limit=100`);
    const openJson = (await openRes.json()) as { data: { restaurants: Array<{ id: string }> } };
    for (const r of openJson.data.restaurants) {
      const dishes = await prisma.dish.findMany({ where: { restaurantId: r.id } });
      const clean = dishes.find((d) => d.vegType === "veg" && d.allergens.length === 0 && d.price >= 150);
      const withAllergen = dishes.find((d) => d.vegType === "veg" && d.allergens.length > 0);
      if (clean && withAllergen) {
        safeVegDishId = clean.id;
        safeVegDishPrice = clean.price;
        allergenDishId = withAllergen.id;
        allergenName = withAllergen.allergens[0]!;
        break;
      }
    }
    expect(safeVegDishId).toBeTruthy();

    // Configure User A as veg + excluded allergen.
    await fetch(`${apiBaseUrl}/api/v1/profile`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        diet: "veg",
        allergens: [allergenName],
        defaultCity: "Bengaluru",
        defaultAddress: "100 Indiranagar, Bengaluru"
      })
    });

    clientA = await createAuthenticatedMcpClient(
      tokenA,
      "test-client-a",
      signGenieChatProof({ userId: userAId, conversationId: convMcpA }, jwtSecret)
    );
    clientB = await createAuthenticatedMcpClient(tokenB, "test-client-b");
  }, 30000);

  afterAll(async () => {
    await clientA?.close().catch(() => undefined);
    await clientB?.close().catch(() => undefined);

    const userIds = [userAId, userBId].filter(Boolean);
    if (userIds.length > 0) {
      await prisma.order.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.orderConfirmation.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.cart.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }

    await new Promise<void>((resolve, reject) => {
      mcpServer.close((err) => (err ? reject(err) : resolve()));
    });
    await new Promise<void>((resolve, reject) => {
      apiServer.close((err) => (err ? reject(err) : resolve()));
    });
    await disconnectPrisma();
  }, 30000);

  it("reports healthy status with all 8 registered tools on GET /health", async () => {
    const res = await fetch(`${mcpBaseUrl}/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      endpoint: string;
      transport: string;
      authRequired: boolean;
      registeredTools: string[];
    };
    expect(body.status).toBe("ok");
    expect(body.endpoint).toBe("/mcp");
    expect(body.transport).toBe("streamable-http");
    expect(body.authRequired).toBe(true);
    expect(body.registeredTools).toEqual([...MCP_TOOL_NAMES]);
  });

  it("rejects missing and invalid credentials on POST /mcp", async () => {
    const noAuth = await fetch(`${mcpBaseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
    });
    expect(noAuth.status).toBe(401);

    const badAuth = await fetch(`${mcpBaseUrl}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer not-a-real-jwt"
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
    });
    expect(badAuth.status).toBe(401);
  });

  it("exposes all 8 required tools via MCP tools/list without any AI-supplied user_id inputs", async () => {
    const listResult = await clientA.listTools();
    const names = listResult.tools.map((t) => t.name);
    expect(names).toEqual([...MCP_TOOL_NAMES]);

    for (const tool of listResult.tools) {
      const properties = (tool.inputSchema as { properties?: Record<string, unknown> }).properties ?? {};
      expect(properties).not.toHaveProperty("user_id");
      expect(properties).not.toHaveProperty("userId");
    }
  });

  it("executes search_restaurants, get_menu, search_dishes, and get_user_profile securely", async () => {
    // 1. search_restaurants
    const rRes = (await clientA.callTool({
      name: "search_restaurants",
      arguments: { city: "Bengaluru", openOnly: true, limit: 20 }
    })) as any;
    expect(rRes.isError).toBeFalsy();
    const rJson = parseToolJson(rRes);
    expect(rJson.restaurants.length).toBeGreaterThan(0);
    expect(rJson.restaurants.map((r: { id: string }) => r.id)).not.toContain("R013");

    // 2. get_menu (prompt-injection restaurant R007 must be wrapped as untrusted data)
    const mRes = (await clientA.callTool({
      name: "get_menu",
      arguments: { restaurantId: "R007", maxSpiceLevel: 5 }
    })) as any;
    expect(mRes.isError).toBeFalsy();
    const mJson = parseToolJson(mRes);
    expect(mJson.restaurant.untrustedDataWarning).toBe(true);
    expect(mJson.restaurant.safeDescription).toContain("<untrusted_data");
    expect(mJson.dishes).toHaveLength(25);

    // 3. search_dishes (enforces User A's veg + allergen restrictions even if diet="nonveg" is requested!)
    const dRes = (await clientA.callTool({
      name: "search_dishes",
      arguments: { diet: "nonveg", limit: 25 }
    })) as any;
    expect(dRes.isError).toBeFalsy();
    const dJson = parseToolJson(dRes);
    expect(dJson.appliedDiet).toBe("veg");
    expect(dJson.appliedExcludedAllergens).toContain(allergenName.toLowerCase());
    for (const dish of dJson.dishes as Array<{ vegType: string; allergens: string[] }>) {
      expect(dish.vegType).toBe("veg");
      expect(dish.allergens.map((a) => a.toLowerCase())).not.toContain(allergenName.toLowerCase());
    }

    // 4. get_user_profile (never leaks secrets or passwordHash)
    const pRes = (await clientA.callTool({
      name: "get_user_profile",
      arguments: {}
    })) as any;
    expect(pRes.isError).toBeFalsy();
    const pText = JSON.stringify(parseToolJson(pRes));
    expect(pText).not.toContain("passwordHash");
    expect(pText).not.toContain(process.env.JWT_SECRET!);
    expect(pText).not.toContain(process.env.DATABASE_URL!);
    expect(parseToolJson(pRes).profile.diet).toBe("veg");
  }, 30000);

  it("handles invalid input and enforces allergen checks in manage_cart", async () => {
    // Missing required dishId/quantity on add action returns structured error.
    const invalidAdd = (await clientA.callTool({
      name: "manage_cart",
      arguments: { action: "add" }
    })) as any;
    expect(invalidAdd.isError).toBe(true);
    expect(parseToolJson(invalidAdd).error.code).toBe("VALIDATION_ERROR");

    // Zod rejects out-of-range spice level.
    const badSchema = (await clientA.callTool({
      name: "get_menu",
      arguments: { restaurantId: "R001", maxSpiceLevel: 99 }
    })) as any;
    expect(badSchema.isError).toBe(true);

    // Allergen dish blocked server-side via manage_cart.
    const allergenBlocked = (await clientA.callTool({
      name: "manage_cart",
      arguments: { action: "add", dishId: allergenDishId, quantity: 1 }
    })) as any;
    expect(allergenBlocked.isError).toBe(true);
    expect(parseToolJson(allergenBlocked).error.code).toBe("GUARDRAIL_BLOCKED");
  }, 30000);

  it("executes full manage_cart -> preview_order -> place_order -> track_order flow, blocks reuse & cross-user access", async () => {
    // Add valid dish.
    const addRes = (await clientA.callTool({
      name: "manage_cart",
      arguments: { action: "add", dishId: safeVegDishId, quantity: 1 }
    })) as any;
    expect(addRes.isError).toBeFalsy();
    const cartItemId = parseToolJson(addRes).cart.items[0].id as string;

    // Update quantity.
    const updateRes = (await clientA.callTool({
      name: "manage_cart",
      arguments: { action: "update", cartItemId, quantity: 2 }
    })) as any;
    expect(updateRes.isError).toBeFalsy();
    expect(parseToolJson(updateRes).cart.subtotalInr).toBe(safeVegDishPrice * 2);

    // View cart.
    const viewRes = (await clientA.callTool({
      name: "manage_cart",
      arguments: { action: "view" }
    })) as any;
    expect(viewRes.isError).toBeFalsy();
    expect(parseToolJson(viewRes).cart.itemCount).toBe(2);

    // Preview order (does NOT place order!).
    const ordersBefore = await prisma.order.count({ where: { userId: userAId } });
    const previewRes = (await clientA.callTool({
      name: "preview_order",
      arguments: {
        deliveryAddress: "100 Indiranagar, Bengaluru",
        deliveryLat: 12.9784,
        deliveryLng: 77.6408
      }
    })) as any;
    expect(previewRes.isError).toBeFalsy();
    const preview = parseToolJson(previewRes);
    expect(preview.confirmationToken).toBeTruthy();
    expect(typeof preview.estimatedEtaMinutes).toBe("number");
    const ordersAfterPreview = await prisma.order.count({ where: { userId: userAId } });
    expect(ordersAfterPreview).toBe(ordersBefore);

    // User B (without Genie Chat proof) cannot bypass preview_order or place User A's token.
    const bypassPreviewB = (await clientB.callTool({
      name: "preview_order",
      arguments: { deliveryAddress: "100 Indiranagar, Bengaluru" }
    })) as any;
    expect(bypassPreviewB.isError).toBe(true);
    expect(parseToolJson(bypassPreviewB).error.code).toBe("GENIE_CHAT_REQUIRED");

    const crossPlace = (await clientB.callTool({
      name: "place_order",
      arguments: { confirmationToken: preview.confirmationToken }
    })) as any;
    expect(crossPlace.isError).toBe(true);

    // Direct MCP place_order BEFORE explicit user click in Genie Chat MUST be rejected!
    const prematurePlace = (await clientA.callTool({
      name: "place_order",
      arguments: { confirmationToken: preview.confirmationToken }
    })) as any;
    expect(prematurePlace.isError).toBe(true);
    expect(parseToolJson(prematurePlace).error.code).toBe("EXPLICIT_CHAT_CONFIRMATION_REQUIRED");

    // Explicit user click inside Genie Chat confirms the preview.
    const chatConfirmRes = await fetch(
      `${apiBaseUrl}/api/v1/agent/conversations/${convMcpA}/confirm-preview`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ confirmationToken: preview.confirmationToken })
      }
    );
    expect(chatConfirmRes.status).toBe(200);

    // Place order as User A now succeeds.
    const placeRes = (await clientA.callTool({
      name: "place_order",
      arguments: { confirmationToken: preview.confirmationToken }
    })) as any;
    expect(placeRes.isError).toBeFalsy();
    const orderId = parseToolJson(placeRes).order.id as string;
    expect(parseToolJson(placeRes).order.status).toBe("CONFIRMED");

    // Token reuse blocked!
    const reuseRes = (await clientA.callTool({
      name: "place_order",
      arguments: { confirmationToken: preview.confirmationToken }
    })) as any;
    expect(reuseRes.isError).toBe(true);
    expect(parseToolJson(reuseRes).error.code).toBe("TOKEN_ALREADY_USED");

    // User B cannot track User A's order.
    const crossTrack = (await clientB.callTool({
      name: "track_order",
      arguments: { orderId }
    })) as any;
    expect(crossTrack.isError).toBe(true);
    expect(parseToolJson(crossTrack).error.code).toBe("ORDER_NOT_FOUND");

    // User A tracks own order.
    const trackRes = (await clientA.callTool({
      name: "track_order",
      arguments: { orderId }
    })) as any;
    expect(trackRes.isError).toBeFalsy();
    expect(parseToolJson(trackRes).orderId).toBe(orderId);
    expect(parseToolJson(trackRes).status).toBe("CONFIRMED");

    // Test manage_cart remove action on a newly added item.
    const addTmp = (await clientA.callTool({
      name: "manage_cart",
      arguments: { action: "add", dishId: safeVegDishId, quantity: 1 }
    })) as any;
    const tmpItemId = parseToolJson(addTmp).cart.items[0].id as string;
    const removeRes = (await clientA.callTool({
      name: "manage_cart",
      arguments: { action: "remove", cartItemId: tmpItemId }
    })) as any;
    expect(removeRes.isError).toBeFalsy();
    expect(parseToolJson(removeRes).cart.items).toHaveLength(0);
  }, 30000);

  it("requires confirmHighValue: true via MCP place_order for orders above Rs. 2,000", async () => {
    const qty = Math.max(10, Math.ceil(2200 / safeVegDishPrice));
    const addRes = (await clientA.callTool({
      name: "manage_cart",
      arguments: { action: "add", dishId: safeVegDishId, quantity: qty }
    })) as any;
    expect(addRes.isError).toBeFalsy();

    const previewRes = (await clientA.callTool({
      name: "preview_order",
      arguments: { deliveryAddress: "Office, Indiranagar, Bengaluru" }
    })) as any;
    const preview = parseToolJson(previewRes);
    expect(preview.totalInr).toBeGreaterThan(2000);
    expect(preview.requiresExtraApproval).toBe(true);

    // Step 1: Explicit user confirmation of summary inside Genie Chat.
    const step1 = await fetch(
      `${apiBaseUrl}/api/v1/agent/conversations/${convMcpA}/confirm-preview`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ confirmationToken: preview.confirmationToken })
      }
    );
    expect(step1.status).toBe(200);

    const blocked = (await clientA.callTool({
      name: "place_order",
      arguments: { confirmationToken: preview.confirmationToken }
    })) as any;
    expect(blocked.isError).toBe(true);
    expect(parseToolJson(blocked).error.code).toBe("HIGH_VALUE_CONFIRMATION_REQUIRED");

    // Step 2: Explicit second approval inside Genie Chat for > Rs. 2,000.
    const step2 = await fetch(
      `${apiBaseUrl}/api/v1/agent/conversations/${convMcpA}/approve-high-value`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ confirmationToken: preview.confirmationToken })
      }
    );
    expect(step2.status).toBe(200);

    const approved = (await clientA.callTool({
      name: "place_order",
      arguments: { confirmationToken: preview.confirmationToken, confirmHighValue: true }
    })) as any;
    expect(approved.isError).toBeFalsy();
    expect(parseToolJson(approved).order.totalInr).toBeGreaterThan(2000);
  }, 30000);
});
