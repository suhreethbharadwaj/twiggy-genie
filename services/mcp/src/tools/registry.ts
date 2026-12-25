import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { MCP_TOOL_NAMES, type McpToolName } from "@twiggy/shared";
import type { ZodRawShape } from "zod";

export interface McpToolExecutionContext {
  userId: string;
  bearerToken: string;
  genieChatProof?: string;
}

export interface McpToolRegistration<
  TInput extends ZodRawShape = ZodRawShape,
  TOutput extends ZodRawShape = ZodRawShape
> {
  name: McpToolName;
  description: string;
  requiresAuth: boolean;
  mutatesState: boolean;
  inputSchema: TInput;
  outputSchema?: TOutput;
  handler: (args: Record<string, unknown>, context: McpToolExecutionContext) => Promise<unknown>;
}

/**
 * Canonical registry metadata for all 8 required Twiggy Genie MCP tools.
 */
export const PLANNED_MCP_TOOLS: ReadonlyArray<{
  name: McpToolName;
  requiresAuth: boolean;
  mutatesState: boolean;
  summary: string;
}> = [
  {
    name: "search_restaurants",
    requiresAuth: true,
    mutatesState: false,
    summary: "Search restaurants by city, cuisine, rating, price band, and open status."
  },
  {
    name: "get_menu",
    requiresAuth: true,
    mutatesState: false,
    summary: "Retrieve dishes for a restaurant with dietary, allergen, Jain, spice, and price filters."
  },
  {
    name: "search_dishes",
    requiresAuth: true,
    mutatesState: false,
    summary: "Search dishes across restaurants while enforcing user dietary and allergen restrictions."
  },
  {
    name: "get_user_profile",
    requiresAuth: true,
    mutatesState: false,
    summary: "Retrieve the authenticated user's profile, dietary preferences, allergens, and defaults."
  },
  {
    name: "manage_cart",
    requiresAuth: true,
    mutatesState: true,
    summary: "View, add, update, or remove items in the authenticated user's cart with guardrails."
  },
  {
    name: "preview_order",
    requiresAuth: true,
    mutatesState: false,
    summary: "Calculate subtotal, delivery fee, tax, ETA, and issue a single-use confirmation token."
  },
  {
    name: "place_order",
    requiresAuth: true,
    mutatesState: true,
    summary: "Place an order with a valid confirmation token and explicit > ₹2,000 approval."
  },
  {
    name: "track_order",
    requiresAuth: true,
    mutatesState: false,
    summary: "Retrieve order status, timeline, and delivery details owned by the authenticated user."
  }
];

export class McpToolRegistry {
  private readonly tools = new Map<McpToolName, McpToolRegistration>();

  register(tool: McpToolRegistration): void {
    if (!(MCP_TOOL_NAMES as readonly string[]).includes(tool.name)) {
      throw new Error(`Unknown MCP tool name: ${tool.name}`);
    }
    if (this.tools.has(tool.name)) {
      throw new Error(`MCP tool "${tool.name}" is already registered.`);
    }
    this.tools.set(tool.name, tool);
  }

  getRegisteredToolNames(): McpToolName[] {
    return Array.from(this.tools.keys());
  }

  applyToServer(server: McpServer, contextProvider: () => McpToolExecutionContext): void {
    for (const tool of this.tools.values()) {
      server.registerTool(
        tool.name,
        {
          description: tool.description,
          inputSchema: tool.inputSchema,
          ...(tool.outputSchema ? { outputSchema: tool.outputSchema } : {})
        },
        async (args) => {
          const result = await tool.handler(
            args as Record<string, unknown>,
            contextProvider()
          );
          const record =
            result && typeof result === "object" && !Array.isArray(result)
              ? (result as Record<string, unknown>)
              : undefined;
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(result)
              }
            ],
            ...(record ? { structuredContent: record } : {})
          };
        }
      );
    }
  }
}
