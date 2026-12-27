import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../services/api/src/app.js";

describe("Express Commerce API core & routing", () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApp({ FRONTEND_URL: "http://localhost:3000" });
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("responds 200 OK on GET /health", async () => {
    const response = await fetch(`${baseUrl}/health`);
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      status: string;
      service: string;
      version: string;
      timestamp: string;
    };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("@twiggy/api");
    expect(typeof body.timestamp).toBe("string");
  });

  it("returns 200 with implemented modules metadata on GET /api/v1", async () => {
    const response = await fetch(`${baseUrl}/api/v1`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      status: string;
      implementedModules: string[];
      plannedModules: string[];
    };
    expect(body.status).toBe("commerce_api_active");
    expect(body.implementedModules).toEqual(
      expect.arrayContaining([
        "auth",
        "profile",
        "addresses",
        "restaurants",
        "dishes",
        "cart",
        "orders",
        "agent",
        "group-orders"
      ])
    );
    expect(body.plannedModules).toEqual(expect.arrayContaining(["events"]));
  });

  it("returns 401 on protected routes without a Bearer token", async () => {
    const response = await fetch(`${baseUrl}/api/v1/cart`);
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("returns 404 JSON on unknown routes", async () => {
    const response = await fetch(`${baseUrl}/does-not-exist`);
    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("NOT_FOUND");
  });
});
