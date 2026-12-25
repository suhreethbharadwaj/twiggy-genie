import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MCP_TOOL_NAMES, SUPPORTED_CITIES } from "@twiggy/shared";
import { PLANNED_MCP_TOOLS } from "../services/mcp/src/tools/registry.js";
import { createGenieAgent } from "../services/agent/src/agent.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

describe("Workspace contracts and dataset sanity (read-only)", () => {
  it("declares all 8 required MCP tool names consistently across shared and mcp packages", () => {
    expect(MCP_TOOL_NAMES).toEqual([
      "search_restaurants",
      "get_menu",
      "search_dishes",
      "get_user_profile",
      "manage_cart",
      "preview_order",
      "place_order",
      "track_order"
    ]);

    expect(PLANNED_MCP_TOOLS.map((tool) => tool.name)).toEqual([...MCP_TOOL_NAMES]);
  });

  it("initializes the AI agent foundation without requiring a hardcoded API key", () => {
    const agent = createGenieAgent({ env: { GEMINI_API_KEY: "" } });
    expect(agent.status).toBe("foundation_not_configured");
    expect(agent.toolRegistry.list()).toHaveLength(0);
    expect(agent.systemPrompt).toContain("<untrusted_data>");
  });

  it("reads the original competition dataset counts without modifying any files", async () => {
    const restaurantsRaw = await readFile(path.join(repoRoot, "dataset", "restaurants.json"), "utf-8");
    const dishesRaw = await readFile(path.join(repoRoot, "dataset", "dishes.json"), "utf-8");
    const intentsRaw = await readFile(path.join(repoRoot, "dataset", "intents.json"), "utf-8");

    const restaurants = JSON.parse(restaurantsRaw) as Array<{ city: string }>;
    const dishes = JSON.parse(dishesRaw) as Array<{ spice_level: number }>;
    const intents = JSON.parse(intentsRaw) as Array<{ id: number }>;

    expect(restaurants).toHaveLength(120);
    expect(dishes).toHaveLength(3000);
    expect(intents).toHaveLength(40);

    const cities = Array.from(new Set(restaurants.map((r) => r.city))).sort();
    expect(cities).toEqual([...SUPPORTED_CITIES].sort());
    expect(dishes.some((d) => d.spice_level === 0)).toBe(true);
  });
});
