import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { dynamicTool, jsonSchema, type ToolSet } from "ai";

export interface McpToolSession {
  client: Client;
  tools: ToolSet;
  toolNames: string[];
  close(): Promise<void>;
}

export interface CreateMcpToolSessionOptions {
  mcpUrl: string;
  bearerToken: string;
  genieChatProof?: string;
  clientName?: string;
}

function parseMcpCallResult(result: unknown): unknown {
  if (!result || typeof result !== "object") {
    return result;
  }
  const typed = result as {
    isError?: boolean;
    structuredContent?: unknown;
    content?: Array<{ type: string; text?: string }>;
  };

  if (typed.structuredContent !== undefined && !typed.isError) {
    return typed.structuredContent;
  }

  const text = typed.content?.find((item) => item.type === "text")?.text;
  if (text) {
    try {
      const parsed = JSON.parse(text) as unknown;
      return typed.isError ? { isError: true, ...(typeof parsed === "object" && parsed !== null ? parsed : { message: text }) } : parsed;
    } catch {
      return typed.isError ? { isError: true, message: text } : { text };
    }
  }

  return result;
}

/**
 * Connects the official MCP Streamable HTTP client using the caller's verified JWT
 * and converts every server-exposed MCP tool into a Vercel AI SDK dynamic tool.
 *
 * Security invariant: no user_id is ever injected or accepted from model arguments;
 * user identity is strictly enforced by the MCP server from the Bearer JWT.
 */
export async function createMcpToolSession(
  options: CreateMcpToolSessionOptions
): Promise<McpToolSession> {
  const client = new Client({
    name: options.clientName ?? "twiggy-genie-agent",
    version: "0.1.0"
  });

  const transport = new StreamableHTTPClientTransport(new URL(options.mcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${options.bearerToken}`,
        ...(options.genieChatProof ? { "x-genie-chat-proof": options.genieChatProof } : {})
      }
    }
  });

  await client.connect(transport);

  try {
    const { tools: mcpTools } = await client.listTools();
    const tools: ToolSet = {};
    const toolNames: string[] = [];

    for (const mcpTool of mcpTools) {
      toolNames.push(mcpTool.name);
      const schemaObject = (mcpTool.inputSchema ?? {
        type: "object",
        properties: {}
      }) as Record<string, unknown>;

      tools[mcpTool.name] = dynamicTool({
        description: mcpTool.description ?? `Twiggy Genie MCP tool: ${mcpTool.name}`,
        inputSchema: jsonSchema(schemaObject as never),
        execute: async (input) => {
          const callArgs =
            input && typeof input === "object" && !Array.isArray(input)
              ? (input as Record<string, unknown>)
              : {};
          const rawResult = await client.callTool({
            name: mcpTool.name,
            arguments: callArgs
          });
          return parseMcpCallResult(rawResult);
        }
      });
    }

    return {
      client,
      tools,
      toolNames,
      close: async () => {
        await client.close().catch(() => undefined);
      }
    };
  } catch (error) {
    await client.close().catch(() => undefined);
    throw error;
  }
}
