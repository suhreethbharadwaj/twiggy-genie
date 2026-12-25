import { MCP_TOOL_NAMES, type McpToolName } from "@twiggy/shared";

export interface AgentToolBinding {
  name: McpToolName;
  description: string;
  requiresConfirmation: boolean;
}

/**
 * Tool registration architecture bridging the AI agent to the 8 MCP tools.
 * Actual Vercel AI SDK tool execution bindings will be connected in Phase 6.
 */
export class AgentToolRegistry {
  private readonly bindings = new Map<McpToolName, AgentToolBinding>();

  register(binding: AgentToolBinding): void {
    if (!(MCP_TOOL_NAMES as readonly string[]).includes(binding.name)) {
      throw new Error(`Unsupported agent tool binding: ${binding.name}`);
    }
    this.bindings.set(binding.name, binding);
  }

  list(): AgentToolBinding[] {
    return Array.from(this.bindings.values());
  }

  has(name: McpToolName): boolean {
    return this.bindings.has(name);
  }
}
