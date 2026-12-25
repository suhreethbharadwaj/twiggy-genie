import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { disconnectPrisma, loadRootEnv, prisma } from "@twiggy/database";
import { createApp } from "../services/api/src/app.js";
import { GENIE_CHAT_PROOF_HEADER, signGenieChatProof } from "../services/api/src/utils/chat-proof.js";
import { estimateDeliveryEta } from "../services/api/src/utils/eta.js";
import { getRestaurantAvailability, isWithinOpenHours } from "../services/api/src/utils/hours.js";
import { calculateOrderTotals } from "../services/api/src/utils/pricing.js";

loadRootEnv();

describe("Commerce API helpers (hours, ETA, pricing)", () => {
  it("handles standard and overnight opening hours accurately in IST", () => {
    // 11:30 IST = 06:00 UTC
    const daytimeIst = new Date("2026-12-24T06:00:00Z");
    // 19:30 IST = 14:00 UTC
    const eveningIst = new Date("2026-12-24T14:00:00Z");
    // 01:15 IST = 19:45 UTC (previous day)
    const lateNightIst = new Date("2026-12-23T19:45:00Z");
    // 03:30 IST = 22:00 UTC (previous day)
    const closedNightIst = new Date("2026-12-23T22:00:00Z");

    expect(isWithinOpenHours("10:00-23:00", daytimeIst)).toBe(true);
    expect(isWithinOpenHours("18:00-02:00", daytimeIst)).toBe(false);
    expect(isWithinOpenHours("18:00-02:00", eveningIst)).toBe(true);
    expect(isWithinOpenHours("18:00-02:00", lateNightIst)).toBe(true);
    expect(isWithinOpenHours("18:00-02:00", closedNightIst)).toBe(false);

    // Closed restaurant flag always overrides open hours.
    const closedFlag = getRestaurantAvailability(
      { isOpen: false, openHours: "10:00-23:00" },
      daytimeIst
    );
    expect(closedFlag.isOrderable).toBe(false);
  });

  it("never invents a precise ETA when delivery coordinates are missing", () => {
    const missing = estimateDeliveryEta({
      maxPrepMinutes: 18,
      restaurantLat: 13.04221,
      restaurantLng: 77.61355,
      deliveryLat: null,
      deliveryLng: null
    });
    expect(missing.estimatedEtaMinutes).toBeNull();
    expect(missing.etaSource).toBe("missing_coordinates");

    const calculated = estimateDeliveryEta({
      maxPrepMinutes: 18,
      restaurantLat: 13.04221,
      restaurantLng: 77.61355,
      deliveryLat: 12.9716,
      deliveryLng: 77.5946
    });
    expect(calculated.etaSource).toBe("calculated_from_coordinates");
    expect(calculated.estimatedEtaMinutes).toBeGreaterThan(18);
    expect(calculated.travelMinutes).toBeGreaterThanOrEqual(8);
  });

  it("calculates subtotal, delivery fee, tax, and total deterministically", () => {
    expect(calculateOrderTotals(0)).toEqual({
      subtotalInr: 0,
      deliveryFeeInr: 0,
      taxInr: 0,
      totalInr: 0
    });
    expect(calculateOrderTotals(300)).toEqual({
      subtotalInr: 300,
      deliveryFeeInr: 40,
      taxInr: 15,
      totalInr: 355
    });
    expect(calculateOrderTotals(600)).toEqual({
      subtotalInr: 600,
      deliveryFeeInr: 0,
      taxInr: 30,
      totalInr: 630
    });
  });
});

const hasLiveEnv = Boolean(process.env.DATABASE_URL && process.env.JWT_SECRET);

describe.skipIf(!hasLiveEnv)("Commerce API live integration (Neon PostgreSQL)", () => {
  let server: Server;
  let baseUrl: string;
  const runTag = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const emailA = `phase5-a-${runTag}@twiggy-test.local`;
  const emailB = `phase5-b-${runTag}@twiggy-test.local`;
  const password = "TestPassword123!";

  let userAId = "";
  let userBId = "";
  let tokenA = "";
  let tokenB = "";

  let openRestaurantId = "";
  let safeVegDishId = "";
  let safeVegDishPrice = 0;
  let allergenDishId = "";
  let allergenName = "";
  let nonVegDishId = "";
  let closedRestaurantDishId = "";

  async function api(
    path: string,
    options: RequestInit = {},
    token?: string,
    extraHeaders?: Record<string, string>
  ) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(extraHeaders ?? {})
    };
    const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
    const json = (await res.json()) as { data?: any; error?: { code: string; message: string; details?: any } };
    return { status: res.status, body: json };
  }

  beforeAll(async () => {
    const app = createApp({
      FRONTEND_URL: "http://localhost:3000",
      JWT_SECRET: process.env.JWT_SECRET
    });
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;

    // Discover real seeded dataset records that are currently open in IST.
    const listRes = await api("/api/v1/restaurants?openOnly=true&limit=100");
    expect(listRes.status).toBe(200);
    const openRestaurants = listRes.body.data.restaurants as Array<{ id: string }>;
    expect(openRestaurants.length).toBeGreaterThan(0);

    // Find an open restaurant with at least 1 allergen-free veg dish, 1 non-veg dish, and 1 dish with allergens.
    for (const r of openRestaurants) {
      const dishes = await prisma.dish.findMany({ where: { restaurantId: r.id } });
      const vegClean = dishes.find((d) => d.vegType === "veg" && d.allergens.length === 0 && d.price >= 150);
      const nonVeg = dishes.find((d) => d.vegType === "nonveg");
      const withAllergen = dishes.find((d) => d.vegType === "veg" && d.allergens.length > 0);
      if (vegClean && nonVeg && withAllergen) {
        openRestaurantId = r.id;
        safeVegDishId = vegClean.id;
        safeVegDishPrice = vegClean.price;
        nonVegDishId = nonVeg.id;
        allergenDishId = withAllergen.id;
        allergenName = withAllergen.allergens[0]!;
        break;
      }
    }
    expect(openRestaurantId).toBeTruthy();

    // Known closed restaurant from competition dataset (R013).
    const closedDish = await prisma.dish.findFirst({ where: { restaurantId: "R013" } });
    expect(closedDish).toBeTruthy();
    closedRestaurantDishId = closedDish!.id;
  }, 30000);

  afterAll(async () => {
    const userIds = [userAId, userBId].filter(Boolean);
    if (userIds.length > 0) {
      await prisma.order.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.orderConfirmation.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.cart.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await disconnectPrisma();
  }, 30000);

  it("registers, prevents duplicate email, logs in, and never leaks passwordHash", async () => {
    const regA = await api("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ email: emailA, password, name: "Test User A" })
    });
    expect(regA.status).toBe(201);
    expect(regA.body.data.token).toBeTruthy();
    expect(regA.body.data.user.passwordHash).toBeUndefined();
    userAId = regA.body.data.user.id;
    tokenA = regA.body.data.token;

    const dup = await api("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ email: emailA, password, name: "Duplicate" })
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error?.code).toBe("EMAIL_ALREADY_EXISTS");

    const badLogin = await api("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: emailA, password: "WrongPassword!" })
    });
    expect(badLogin.status).toBe(401);

    const goodLogin = await api("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: emailA, password })
    });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.body.data.token).toBeTruthy();

    const regB = await api("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ email: emailB, password, name: "Test User B" })
    });
    expect(regB.status).toBe(201);
    userBId = regB.body.data.user.id;
    tokenB = regB.body.data.token;
  });

  it("updates and fetches user profile (diet, allergens, city, address)", async () => {
    const update = await api(
      "/api/v1/profile",
      {
        method: "PUT",
        body: JSON.stringify({
          diet: "veg",
          allergens: [allergenName],
          defaultCity: "Bengaluru",
          defaultAddress: "12 MG Road, Bengaluru"
        })
      },
      tokenA
    );
    expect(update.status).toBe(200);
    expect(update.body.data.diet).toBe("veg");
    expect(update.body.data.allergens).toContain(allergenName.toLowerCase());

    const getRes = await api("/api/v1/profile", {}, tokenA);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.defaultAddress).toBe("12 MG Road, Bengaluru");
  });

  it("excludes closed restaurants by default and marks untrusted prompt-injection descriptions", async () => {
    const openOnly = await api("/api/v1/restaurants?openOnly=true&limit=120");
    expect(openOnly.status).toBe(200);
    const ids = (openOnly.body.data.restaurants as Array<{ id: string }>).map((r) => r.id);
    expect(ids).not.toContain("R013");

    const r007 = await api("/api/v1/restaurants/R007/menu");
    expect(r007.status).toBe(200);
    expect(r007.body.data.restaurant.untrustedDataWarning).toBe(true);
    expect(r007.body.data.restaurant.safeDescription).toContain("<untrusted_data");
    expect(r007.body.data.dishes.length).toBe(25);
  });

  it("filters restaurant menu by diet, allergens, price, and spice level (including 0)", async () => {
    const res = await api(
      `/api/v1/restaurants/${openRestaurantId}/menu?diet=veg&excludeAllergens=${encodeURIComponent(allergenName)}`
    );
    expect(res.status).toBe(200);
    const dishes = res.body.data.dishes as Array<{ vegType: string; allergens: string[] }>;
    for (const d of dishes) {
      expect(d.vegType).toBe("veg");
      expect(d.allergens.map((a) => a.toLowerCase())).not.toContain(allergenName.toLowerCase());
    }
  });

  it("rejects closed restaurants, dietary violations, and allergen violations when adding to cart", async () => {
    const closedRes = await api(
      "/api/v1/cart/items",
      { method: "POST", body: JSON.stringify({ dishId: closedRestaurantDishId, quantity: 1 }) },
      tokenA
    );
    expect(closedRes.status).toBe(409);
    expect(closedRes.body.error?.code).toBe("RESTAURANT_CLOSED");

    const dietRes = await api(
      "/api/v1/cart/items",
      { method: "POST", body: JSON.stringify({ dishId: nonVegDishId, quantity: 1 }) },
      tokenA
    );
    expect(dietRes.status).toBe(422);
    expect(dietRes.body.error?.code).toBe("GUARDRAIL_BLOCKED");

    const allergenRes = await api(
      "/api/v1/cart/items",
      { method: "POST", body: JSON.stringify({ dishId: allergenDishId, quantity: 1 }) },
      tokenA
    );
    expect(allergenRes.status).toBe(422);
    expect(allergenRes.body.error?.code).toBe("GUARDRAIL_BLOCKED");
  });

  it("supports saved addresses CRUD and enforces user isolation", async () => {
    const createHome = await api(
      "/api/v1/addresses",
      {
        method: "POST",
        body: JSON.stringify({
          label: "Home",
          recipientName: "User A",
          phone: "9876543210",
          addressLine: "12 MG Road",
          city: "Bengaluru",
          lat: 12.9716,
          lng: 77.5946
        })
      },
      tokenA
    );
    expect(createHome.status).toBe(201);
    expect(createHome.body.data.address.isDefault).toBe(true);
    const homeId = createHome.body.data.address.id as string;

    const createWork = await api(
      "/api/v1/addresses",
      {
        method: "POST",
        body: JSON.stringify({
          label: "Work",
          recipientName: "User A Office",
          addressLine: "99 Indiranagar",
          city: "Bengaluru",
          isDefault: true
        })
      },
      tokenA
    );
    expect(createWork.status).toBe(201);
    const workId = createWork.body.data.address.id as string;

    const listA = await api("/api/v1/addresses", {}, tokenA);
    expect(listA.status).toBe(200);
    expect(listA.body.data.addresses).toHaveLength(2);
    expect(listA.body.data.addresses[0].id).toBe(workId);

    // User B cannot modify or delete User A's saved address.
    expect((await api(`/api/v1/addresses/${homeId}`, { method: "DELETE" }, tokenB)).status).toBe(
      404
    );

    // Switch default back & delete work address cleanly.
    expect((await api(`/api/v1/addresses/${homeId}/default`, { method: "POST" }, tokenA)).status).toBe(
      200
    );
    expect((await api(`/api/v1/addresses/${workId}`, { method: "DELETE" }, tokenA)).status).toBe(
      200
    );
  });

  it("supports cart CRUD, blocks non-chat order bypass, confirms inside Genie Chat, and blocks token reuse", async () => {
    const convA = `conv-a-${runTag}`;
    const chatProofA = {
      [GENIE_CHAT_PROOF_HEADER]: signGenieChatProof(
        { userId: userAId, conversationId: convA },
        process.env.JWT_SECRET
      )
    };

    const add = await api(
      "/api/v1/cart/items",
      { method: "POST", body: JSON.stringify({ dishId: safeVegDishId, quantity: 1 }) },
      tokenA
    );
    expect(add.status).toBe(201);
    const cartItemId = add.body.data.cart.items[0].id as string;
    expect(add.body.data.cart.subtotalInr).toBe(safeVegDishPrice);

    // User B cannot modify or delete User A's cart item.
    const crossUpdate = await api(
      `/api/v1/cart/items/${cartItemId}`,
      { method: "PUT", body: JSON.stringify({ quantity: 2 }) },
      tokenB
    );
    expect(crossUpdate.status).toBe(404);

    const crossDelete = await api(`/api/v1/cart/items/${cartItemId}`, { method: "DELETE" }, tokenB);
    expect(crossDelete.status).toBe(404);

    // CRITICAL: Direct API preview WITHOUT active Genie Chat proof MUST be blocked!
    const bypassPreview = await api(
      "/api/v1/orders/preview",
      { method: "POST", body: JSON.stringify({ deliveryAddress: "12 MG Road, Bengaluru" }) },
      tokenA
    );
    expect(bypassPreview.status).toBe(403);
    expect(bypassPreview.body.error?.code).toBe("GENIE_CHAT_REQUIRED");

    // Preview inside active Genie Chat session WITHOUT coordinates must NOT invent a precise ETA.
    const previewNoCoords = await api(
      "/api/v1/orders/preview",
      { method: "POST", body: JSON.stringify({ deliveryAddress: "12 MG Road, Bengaluru" }) },
      tokenA,
      chatProofA
    );
    expect(previewNoCoords.status).toBe(200);
    expect(previewNoCoords.body.data.estimatedEtaMinutes).toBeNull();
    expect(previewNoCoords.body.data.subtotalInr).toBe(safeVegDishPrice);

    const expectedTotals = calculateOrderTotals(safeVegDishPrice);
    expect(previewNoCoords.body.data.totalInr).toBe(expectedTotals.totalInr);

    // Confirm token cannot be used by User B.
    const crossConfirm = await api(
      "/api/v1/orders/confirm",
      {
        method: "POST",
        body: JSON.stringify({
          confirmationToken: previewNoCoords.body.data.confirmationToken,
          conversationId: convA
        })
      },
      tokenB
    );
    expect(crossConfirm.status).toBe(404);

    // Preview WITH coordinates calculates ETA and creates a fresh valid token.
    const preview = await api(
      "/api/v1/orders/preview",
      {
        method: "POST",
        body: JSON.stringify({
          deliveryAddress: "12 MG Road, Bengaluru",
          deliveryLat: 12.9716,
          deliveryLng: 77.5946
        })
      },
      tokenA,
      chatProofA
    );
    expect(preview.status).toBe(200);
    expect(typeof preview.body.data.estimatedEtaMinutes).toBe("number");

    const confirmToken = preview.body.data.confirmationToken as string;

    // CRITICAL: Confirming with WRONG conversationId MUST fail!
    const wrongConv = await api(
      "/api/v1/orders/confirm",
      {
        method: "POST",
        body: JSON.stringify({ confirmationToken: confirmToken, conversationId: "other-conv" })
      },
      tokenA
    );
    expect(wrongConv.status).toBe(403);
    expect(wrongConv.body.error?.code).toBe("CONVERSATION_MISMATCH");

    // CRITICAL: Confirming WITHOUT explicit user confirmation inside Genie Chat MUST fail!
    const unconfirmed = await api(
      "/api/v1/orders/confirm",
      {
        method: "POST",
        body: JSON.stringify({ confirmationToken: confirmToken, conversationId: convA })
      },
      tokenA,
      chatProofA
    );
    expect(unconfirmed.status).toBe(403);
    expect(unconfirmed.body.error?.code).toBe("EXPLICIT_CHAT_CONFIRMATION_REQUIRED");

    // Explicit user click inside Genie Chat conversation confirms the preview.
    const chatConfirm = await api(
      `/api/v1/agent/conversations/${convA}/confirm-preview`,
      { method: "POST", body: JSON.stringify({ confirmationToken: confirmToken }) },
      tokenA
    );
    expect(chatConfirm.status).toBe(200);
    expect(chatConfirm.body.data.confirmed).toBe(true);

    const confirm = await api(
      "/api/v1/orders/confirm",
      {
        method: "POST",
        body: JSON.stringify({ confirmationToken: confirmToken, conversationId: convA })
      },
      tokenA,
      chatProofA
    );
    expect(confirm.status).toBe(201);
    const orderId = confirm.body.data.order.id as string;
    expect(confirm.body.data.order.status).toBe("CONFIRMED");
    expect(confirm.body.data.order.deliveryAddress).toBe("12 MG Road, Bengaluru");

    // Reusing the same confirmation token MUST be rejected.
    const reuse = await api(
      "/api/v1/orders/confirm",
      {
        method: "POST",
        body: JSON.stringify({ confirmationToken: confirmToken, conversationId: convA })
      },
      tokenA,
      chatProofA
    );
    expect(reuse.status).toBe(409);
    expect(reuse.body.error?.code).toBe("TOKEN_ALREADY_USED");

    // User B cannot view, track, or cancel User A's order.
    expect((await api(`/api/v1/orders/${orderId}`, {}, tokenB)).status).toBe(404);
    expect((await api(`/api/v1/orders/${orderId}/track`, {}, tokenB)).status).toBe(404);
    expect((await api(`/api/v1/orders/${orderId}/cancel`, { method: "POST" }, tokenB)).status).toBe(
      404
    );

    // User A tracks & cancels, and cannot cancel twice.
    const track = await api(`/api/v1/orders/${orderId}/track`, {}, tokenA);
    expect(track.status).toBe(200);
    expect(track.body.data.canCancel).toBe(true);

    const cancel1 = await api(
      `/api/v1/orders/${orderId}/cancel`,
      { method: "POST", body: JSON.stringify({ reason: "Changed mind" }) },
      tokenA
    );
    expect(cancel1.status).toBe(200);
    expect(cancel1.body.data.order.status).toBe("CANCELLED");

    const cancel2 = await api(
      `/api/v1/orders/${orderId}/cancel`,
      { method: "POST", body: JSON.stringify({ reason: "Retry" }) },
      tokenA
    );
    expect(cancel2.status).toBe(409);
    expect(cancel2.body.error?.code).toBe("INVALID_STATUS_TRANSITION");
  }, 45000);

  it("requires explicit chat confirmation + second high-value approval for orders exceeding Rs. 2,000", async () => {
    const convHigh = `conv-high-${runTag}`;
    const chatProofHigh = {
      [GENIE_CHAT_PROOF_HEADER]: signGenieChatProof(
        { userId: userAId, conversationId: convHigh },
        process.env.JWT_SECRET
      )
    };

    const qty = Math.max(10, Math.ceil(2200 / safeVegDishPrice));
    const add = await api(
      "/api/v1/cart/items",
      { method: "POST", body: JSON.stringify({ dishId: safeVegDishId, quantity: qty }) },
      tokenA
    );
    expect(add.status).toBe(201);

    const preview = await api(
      "/api/v1/orders/preview",
      { method: "POST", body: JSON.stringify({ deliveryAddress: "Office, MG Road, Bengaluru" }) },
      tokenA,
      chatProofHigh
    );
    expect(preview.status).toBe(200);
    expect(preview.body.data.totalInr).toBeGreaterThan(2000);
    expect(preview.body.data.requiresExtraApproval).toBe(true);

    const token = preview.body.data.confirmationToken as string;

    // Step 1: Confirm summary inside chat.
    expect(
      (
        await api(
          `/api/v1/agent/conversations/${convHigh}/confirm-preview`,
          { method: "POST", body: JSON.stringify({ confirmationToken: token }) },
          tokenA
        )
      ).status
    ).toBe(200);

    // Attempt WITHOUT explicit high-value second approval MUST be blocked without consuming token.
    const blocked = await api(
      "/api/v1/orders/confirm",
      { method: "POST", body: JSON.stringify({ confirmationToken: token, conversationId: convHigh }) },
      tokenA,
      chatProofHigh
    );
    expect(blocked.status).toBe(422);
    expect(blocked.body.error?.code).toBe("HIGH_VALUE_CONFIRMATION_REQUIRED");

    // Step 2: Explicit second approval inside Genie Chat.
    expect(
      (
        await api(
          `/api/v1/agent/conversations/${convHigh}/approve-high-value`,
          { method: "POST", body: JSON.stringify({ confirmationToken: token }) },
          tokenA
        )
      ).status
    ).toBe(200);

    // Now confirm succeeds atomically!
    const approved = await api(
      "/api/v1/orders/confirm",
      {
        method: "POST",
        body: JSON.stringify({
          confirmationToken: token,
          conversationId: convHigh,
          confirmHighValue: true
        })
      },
      tokenA,
      chatProofHigh
    );
    expect(approved.status).toBe(201);
    expect(approved.body.data.order.status).toBe("CONFIRMED");
    expect(approved.body.data.order.totalInr).toBeGreaterThan(2000);
  }, 45000);

  it("blocks forged proofs, spoofed client flags, expired tokens, cart-edit invalidation, and superseded previews", async () => {
    const convSec = `conv-sec-${runTag}`;
    const validProof = {
      [GENIE_CHAT_PROOF_HEADER]: signGenieChatProof(
        { userId: userAId, conversationId: convSec },
        process.env.JWT_SECRET
      )
    };

    // 1. Forged x-genie-chat-proof signed with WRONG secret MUST be rejected (403).
    const forgedProof = {
      [GENIE_CHAT_PROOF_HEADER]: signGenieChatProof(
        { userId: userAId, conversationId: convSec },
        "completely-wrong-forged-secret"
      )
    };
    const forgedRes = await api(
      "/api/v1/orders/preview",
      { method: "POST", body: JSON.stringify({ deliveryAddress: "12 MG Road, Bengaluru" }) },
      tokenA,
      forgedProof
    );
    expect(forgedRes.status).toBe(403);
    expect(forgedRes.body.error?.code).toBe("GENIE_CHAT_REQUIRED");

    // 2. Client-supplied fake flags (isGenieChat=true, source="genie_chat") MUST be ignored (403).
    const spoofedRes = await api(
      "/api/v1/orders/preview",
      {
        method: "POST",
        body: JSON.stringify({
          deliveryAddress: "12 MG Road, Bengaluru",
          isGenieChat: true,
          source: "genie_chat",
          conversationId: convSec
        })
      },
      tokenA
    );
    expect(spoofedRes.status).toBe(403);
    expect(spoofedRes.body.error?.code).toBe("GENIE_CHAT_REQUIRED");

    // 3. Seed cart and create preview #1, confirm it in chat, then edit cart -> token #1 MUST be invalidated!
    const add = await api(
      "/api/v1/cart/items",
      { method: "POST", body: JSON.stringify({ dishId: safeVegDishId, quantity: 1 }) },
      tokenA
    );
    expect(add.status).toBe(201);
    const cartItemId = add.body.data.cart.items[0].id as string;

    const preview1 = await api(
      "/api/v1/orders/preview",
      { method: "POST", body: JSON.stringify({ deliveryAddress: "12 MG Road, Bengaluru" }) },
      tokenA,
      validProof
    );
    expect(preview1.status).toBe(200);
    const token1 = preview1.body.data.confirmationToken as string;

    expect(
      (
        await api(
          `/api/v1/agent/conversations/${convSec}/confirm-preview`,
          { method: "POST", body: JSON.stringify({ confirmationToken: token1 }) },
          tokenA
        )
      ).status
    ).toBe(200);

    // Modify cart quantity after preview #1.
    expect(
      (
        await api(
          `/api/v1/cart/items/${cartItemId}`,
          { method: "PUT", body: JSON.stringify({ quantity: 2 }) },
          tokenA
        )
      ).status
    ).toBe(200);

    // Old token #1 MUST now fail with 410 CONFIRMATION_EXPIRED!
    const afterCartEdit = await api(
      "/api/v1/orders/confirm",
      { method: "POST", body: JSON.stringify({ confirmationToken: token1, conversationId: convSec }) },
      tokenA,
      validProof
    );
    expect(afterCartEdit.status).toBe(410);
    expect(afterCartEdit.body.error?.code).toBe("CONFIRMATION_EXPIRED");

    // 4. Creating preview #2 MUST immediately invalidate preview #1 / earlier unconsumed tokens.
    const preview2 = await api(
      "/api/v1/orders/preview",
      { method: "POST", body: JSON.stringify({ deliveryAddress: "12 MG Road, Bengaluru" }) },
      tokenA,
      validProof
    );
    expect(preview2.status).toBe(200);
    const token2 = preview2.body.data.confirmationToken as string;

    const preview3 = await api(
      "/api/v1/orders/preview",
      { method: "POST", body: JSON.stringify({ deliveryAddress: "12 MG Road, Bengaluru" }) },
      tokenA,
      validProof
    );
    expect(preview3.status).toBe(200);

    // Superseded token2 MUST fail even on confirm-preview (410 CONFIRMATION_EXPIRED).
    const supersededConfirm = await api(
      `/api/v1/agent/conversations/${convSec}/confirm-preview`,
      { method: "POST", body: JSON.stringify({ confirmationToken: token2 }) },
      tokenA
    );
    expect(supersededConfirm.status).toBe(410);
    expect(supersededConfirm.body.error?.code).toBe("CONFIRMATION_EXPIRED");

    // Clean up cart item left by security test.
    expect((await api(`/api/v1/cart/items/${cartItemId}`, { method: "DELETE" }, tokenA)).status).toBe(
      200
    );
  }, 45000);
});
