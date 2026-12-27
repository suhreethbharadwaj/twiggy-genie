import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadRootEnv, prisma } from "@twiggy/database";
import { createApp } from "../services/api/src/app.js";
import { signGenieChatProof } from "../services/api/src/utils/chat-proof.js";
import { estimateDeliveryEta } from "../services/api/src/utils/eta.js";
import { advanceOrdersOnce } from "../services/api/src/utils/order-simulator.js";
import { canTransitionOrderStatus } from "../services/api/src/utils/order-status.js";

loadRootEnv();

const TEST_JWT_SECRET = "m2-commerce-test-secret-0123456789abcdef";

describe("M2 ETA & Lifecycle Unit Rules", () => {
  it("increases travel time and total ETA strictly as delivery distance increases", () => {
    const close = estimateDeliveryEta({
      maxPrepMinutes: 20,
      restaurantLat: 12.9716,
      restaurantLng: 77.5946,
      deliveryLat: 12.975,
      deliveryLng: 77.598
    });
    const far = estimateDeliveryEta({
      maxPrepMinutes: 20,
      restaurantLat: 12.9716,
      restaurantLng: 77.5946,
      deliveryLat: 13.09,
      deliveryLng: 77.7
    });

    expect(close.etaSource).toBe("calculated_from_coordinates");
    expect(far.etaSource).toBe("calculated_from_coordinates");
    expect(far.distanceKm!).toBeGreaterThan(close.distanceKm!);
    expect(far.travelMinutes!).toBeGreaterThan(close.travelMinutes!);
    expect(far.estimatedEtaMinutes!).toBeGreaterThan(close.estimatedEtaMinutes!);
    expect(close.estimatedEtaMinutes).toBe(20 + close.travelMinutes!);
    expect(far.estimatedEtaMinutes).toBe(20 + far.travelMinutes!);
  });

  it("handles missing or out-of-range coordinates safely without fabricating ETAs", () => {
    const missing = estimateDeliveryEta({
      maxPrepMinutes: 18,
      restaurantLat: 12.97,
      restaurantLng: 77.59,
      deliveryLat: null,
      deliveryLng: null
    });
    const invalid = estimateDeliveryEta({
      maxPrepMinutes: 18,
      restaurantLat: 12.97,
      restaurantLng: 77.59,
      deliveryLat: 199,
      deliveryLng: 77.59
    });

    expect(missing.estimatedEtaMinutes).toBeNull();
    expect(missing.etaSource).toBe("missing_coordinates");
    expect(invalid.estimatedEtaMinutes).toBeNull();
    expect(invalid.etaSource).toBe("missing_coordinates");
  });

  it("enforces exact M2 order lifecycle transitions (forward-only, no skipping, DELIVERED terminal)", () => {
    // Valid forward transitions
    expect(canTransitionOrderStatus("PLACED", "ACCEPTED")).toBe(true);
    expect(canTransitionOrderStatus("ACCEPTED", "PREPARING")).toBe(true);
    expect(canTransitionOrderStatus("PREPARING", "OUT_FOR_DELIVERY")).toBe(true);
    expect(canTransitionOrderStatus("OUT_FOR_DELIVERY", "DELIVERED")).toBe(true);

    // Valid cancellations
    expect(canTransitionOrderStatus("PLACED", "CANCELLED")).toBe(true);
    expect(canTransitionOrderStatus("ACCEPTED", "CANCELLED")).toBe(true);
    expect(canTransitionOrderStatus("PREPARING", "CANCELLED")).toBe(true);

    // Invalid skips
    expect(canTransitionOrderStatus("PLACED", "PREPARING")).toBe(false);
    expect(canTransitionOrderStatus("PLACED", "DELIVERED")).toBe(false);
    expect(canTransitionOrderStatus("ACCEPTED", "OUT_FOR_DELIVERY")).toBe(false);

    // Invalid backwards transitions
    expect(canTransitionOrderStatus("PREPARING", "ACCEPTED")).toBe(false);
    expect(canTransitionOrderStatus("OUT_FOR_DELIVERY", "PREPARING")).toBe(false);
    expect(canTransitionOrderStatus("DELIVERED", "OUT_FOR_DELIVERY")).toBe(false);

    // Terminal states
    expect(canTransitionOrderStatus("OUT_FOR_DELIVERY", "CANCELLED")).toBe(false);
    expect(canTransitionOrderStatus("DELIVERED", "CANCELLED")).toBe(false);
    expect(canTransitionOrderStatus("CANCELLED", "PLACED")).toBe(false);
  });
});

describe("M2 Commerce API & Simulator Live Integration", () => {
  let server: Server;
  let baseUrl: string;
  let tokenA = "";
  let tokenB = "";
  let userAId = "";
  let userBId = "";
  let emailA = "";
  let emailB = "";
  const createdOrderIds: string[] = [];

  async function api(path: string, opts: RequestInit = {}, token?: string) {
    const res = await fetch(`${baseUrl}${path}`, {
      ...opts,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(opts.headers as Record<string, string> | undefined)
      }
    });
    const body = (await res.json().catch(() => ({}))) as {
      data?: any;
      error?: { code?: string; message?: string };
    };
    return { status: res.status, body };
  }

  beforeAll(async () => {
    const app = createApp({ FRONTEND_URL: "http://localhost:3000", JWT_SECRET: TEST_JWT_SECRET });
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const stamp = Date.now();
    emailA = `m2-a-${stamp}@twiggy-test.local`;
    emailB = `m2-b-${stamp}@twiggy-test.local`;

    const regA = await api("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ name: "M2 User A", email: emailA, password: "Password123!" })
    });
    tokenA = regA.body.data.token;
    userAId = regA.body.data.user.id;

    const regB = await api("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ name: "M2 User B", email: emailB, password: "Password123!" })
    });
    tokenB = regB.body.data.token;
    userBId = regB.body.data.user.id;

    await api(
      "/api/v1/profile",
      {
        method: "PUT",
        body: JSON.stringify({
          diet: "nonveg",
          allergens: [],
          defaultCity: "Bengaluru",
          defaultAddress: "12 MG Road, Bengaluru"
        })
      },
      tokenA
    );
  }, 30000);

  afterAll(async () => {
    if (createdOrderIds.length > 0) {
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
    }
    await prisma.user.deleteMany({ where: { email: { in: [emailA, emailB] } } });
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }, 30000);

  it("supports maxEtaMinutes exact boundary vs just outside, plus combined search filters", async () => {
    const allOpen = await api(
      "/api/v1/restaurants?city=Bengaluru&openOnly=false&deliveryLat=12.9716&deliveryLng=77.5946&limit=100"
    );
    expect(allOpen.status).toBe(200);
    const sample = allOpen.body.data.restaurants.find(
      (r: any) => typeof r.estimatedEtaMinutes === "number"
    );
    expect(sample).toBeDefined();

    const exactEta = sample.estimatedEtaMinutes as number;

    const atLimit = await api(
      `/api/v1/restaurants?city=Bengaluru&openOnly=false&deliveryLat=12.9716&deliveryLng=77.5946&maxEtaMinutes=${exactEta}&limit=100`
    );
    expect(atLimit.status).toBe(200);
    expect(atLimit.body.data.restaurants.some((r: any) => r.id === sample.id)).toBe(true);

    const justBelow = await api(
      `/api/v1/restaurants?city=Bengaluru&openOnly=false&deliveryLat=12.9716&deliveryLng=77.5946&maxEtaMinutes=${exactEta - 1}&limit=100`
    );
    expect(justBelow.status).toBe(200);
    expect(justBelow.body.data.restaurants.some((r: any) => r.id === sample.id)).toBe(false);

    // Combined filters: cuisine + diet + minRating + maxPrice
    const combined = await api(
      `/api/v1/restaurants?city=Bengaluru&cuisine=${encodeURIComponent(sample.cuisine)}&vegType=veg&minRating=3.5&maxPrice=400&openOnly=false`
    );
    expect(combined.status).toBe(200);
    for (const r of combined.body.data.restaurants) {
      expect(r.rating).toBeGreaterThanOrEqual(3.5);
      expect(r.cuisine.toLowerCase()).toBe(sample.cuisine.toLowerCase());
    }
  });

  it("enforces exact price boundary and vegetarian filter on mixed menus, with complete M2 fields", async () => {
    const rest = await prisma.restaurant.findFirst({ where: { isOpen: true } });
    expect(rest).not.toBeNull();
    const dish = await prisma.dish.findFirst({
      where: { restaurantId: rest!.id, vegType: "veg" },
      orderBy: { price: "asc" }
    });
    expect(dish).not.toBeNull();

    const exactPrice = await api(
      `/api/v1/restaurants/${rest!.id}/menu?diet=veg&maxPrice=${dish!.price}`
    );
    expect(exactPrice.status).toBe(200);
    expect(exactPrice.body.data.dishes.some((d: any) => d.id === dish!.id)).toBe(true);
    for (const d of exactPrice.body.data.dishes) {
      expect(d.vegType).toBe("veg");
      expect(d.price).toBeLessThanOrEqual(dish!.price);
      expect(d).toHaveProperty("id");
      expect(d).toHaveProperty("name");
      expect(d).toHaveProperty("jainFriendly");
      expect(d).toHaveProperty("spiceLevel");
      expect(d).toHaveProperty("allergens");
      expect(d).toHaveProperty("prepMinutes");
    }

    const belowPrice = await api(
      `/api/v1/restaurants/${rest!.id}/menu?diet=veg&maxPrice=${dish!.price - 1}`
    );
    expect(belowPrice.status).toBe(200);
    expect(belowPrice.body.data.dishes.some((d: any) => d.id === dish!.id)).toBe(false);
  });

  it("blocks closed restaurants, isolates carts/orders, and verifies lifecycle + simulator concurrency", async () => {
    // 1. Closed restaurant blocked
    const closedDish = await prisma.dish.findFirst({
      where: { restaurant: { isOpen: false } }
    });
    expect(closedDish).not.toBeNull();
    const closedCart = await api(
      "/api/v1/cart/items",
      { method: "POST", body: JSON.stringify({ dishId: closedDish!.id, quantity: 1 }) },
      tokenA
    );
    expect(closedCart.status).toBe(409);
    expect(closedCart.body.error?.code).toBe("RESTAURANT_CLOSED");

    // 2. Place a real order as User A inside Genie Chat
    const openDish = await prisma.dish.findFirst({
      where: {
        vegType: "veg",
        restaurant: { isOpen: true, openHours: "00:00-23:59" }
      }
    });
    const safeDish =
      openDish ??
      (await prisma.dish.findFirst({
        where: { vegType: "veg", restaurant: { isOpen: true } }
      }));
    expect(safeDish).not.toBeNull();

    const addRes = await api(
      "/api/v1/cart/items",
      { method: "POST", body: JSON.stringify({ dishId: safeDish!.id, quantity: 1 }) },
      tokenA
    );
    expect(addRes.status).toBe(201);
    const itemId = addRes.body.data.cart.items[0].id;

    // Cross-user cart isolation: User B cannot modify or see User A's cart item
    const crossUpdate = await api(
      `/api/v1/cart/items/${itemId}`,
      { method: "PUT", body: JSON.stringify({ quantity: 2 }) },
      tokenB
    );
    expect(crossUpdate.status).toBe(404);

    // Preview & confirm via Genie Chat proof
    const convId = `m2-conv-${Date.now()}`;
    const chatProof = signGenieChatProof({ userId: userAId, conversationId: convId }, TEST_JWT_SECRET);

    const preview = await api(
      "/api/v1/orders/preview",
      {
        method: "POST",
        headers: { "x-genie-chat-proof": chatProof },
        body: JSON.stringify({
          deliveryAddress: "12 MG Road, Bengaluru",
          deliveryLat: 12.9716,
          deliveryLng: 77.5946
        })
      },
      tokenA
    );
    expect(preview.status).toBe(200);
    const token = preview.body.data.confirmationToken;

    await api(
      `/api/v1/agent/conversations/${convId}/confirm-preview`,
      { method: "POST", body: JSON.stringify({ confirmationToken: token }) },
      tokenA
    );
    const confirmed = await api(
      "/api/v1/orders/confirm",
      {
        method: "POST",
        headers: { "x-genie-chat-proof": chatProof },
        body: JSON.stringify({ confirmationToken: token, conversationId: convId })
      },
      tokenA
    );
    expect(confirmed.status).toBe(201);
    const orderId = confirmed.body.data.order.id as string;
    createdOrderIds.push(orderId);
    expect(confirmed.body.data.order.status).toBe("PLACED");

    // Cross-user order isolation: User B cannot view/track User A's order
    const crossOrder = await api(`/api/v1/orders/${orderId}`, {}, tokenB);
    expect(crossOrder.status).toBe(404);
    const crossTrack = await api(`/api/v1/orders/${orderId}/track`, {}, tokenB);
    expect(crossTrack.status).toBe(404);

    // Invalid skip transition PLACED -> PREPARING rejected
    const badSkip = await api(
      `/api/v1/orders/${orderId}/status`,
      { method: "POST", body: JSON.stringify({ status: "PREPARING" }) },
      tokenA
    );
    expect(badSkip.status).toBe(409);
    expect(badSkip.body.error?.code).toBe("INVALID_STATUS_TRANSITION");

    // Concurrent simulator ticks advance PLACED -> ACCEPTED EXACTLY ONCE (CAS safe!)
    const [tick1, tick2] = await Promise.all([
      advanceOrdersOnce({ stepAgeMs: 0, orderIds: [orderId] }),
      advanceOrdersOnce({ stepAgeMs: 0, orderIds: [orderId] })
    ]);
    expect(tick1.advanced + tick2.advanced).toBe(1);

    const afterTick = await api(`/api/v1/orders/${orderId}/track`, {}, tokenA);
    expect(afterTick.body.data.status).toBe("ACCEPTED");

    // Cancel order and confirm simulator NEVER advances CANCELLED orders
    const cancelRes = await api(
      `/api/v1/orders/${orderId}/cancel`,
      { method: "POST", body: JSON.stringify({ reason: "Simulator cancel test" }) },
      tokenA
    );
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.order.status).toBe("CANCELLED");

    const tickCancelled = await advanceOrdersOnce({ stepAgeMs: 0, orderIds: [orderId] });
    expect(tickCancelled.advanced).toBe(0);
    const afterCancelledTick = await api(`/api/v1/orders/${orderId}/track`, {}, tokenA);
    expect(afterCancelledTick.body.data.status).toBe("CANCELLED");

    // Keep userBId referenced cleanly
    expect(userBId.length).toBeGreaterThan(0);
  }, 30000);
});
