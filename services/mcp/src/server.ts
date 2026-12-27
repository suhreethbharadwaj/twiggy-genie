import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { MCP_TOOL_NAMES, type HealthResponse } from "@twiggy/shared";
import { CommerceApiClient } from "./client/commerce-api.js";
import type { McpEnv } from "./config/env.js";
import { requireMcpAuth, type McpAuthenticatedRequest } from "./middleware/auth.js";
import { registerTwiggyTools } from "./tools/register-tools.js";
import type { McpToolExecutionContext } from "./tools/registry.js";

export function createTwiggyMcpServer(
  apiClient: CommerceApiClient,
  context: McpToolExecutionContext
): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "0.1.0"
  });

  registerTwiggyTools(server, apiClient, context);
  return server;
}

export function createMcpApp(env?: Partial<McpEnv>): Express {
  const app = express();
  const frontendUrl = env?.FRONTEND_URL ?? process.env.FRONTEND_URL ?? "http://localhost:3000";
  const apiBaseUrl = env?.API_BASE_URL ?? process.env.API_BASE_URL ?? "http://localhost:4000";
  const apiClient = new CommerceApiClient(apiBaseUrl);

  const allowedOrigins = frontendUrl
    .split(",")
    .map((u) => u.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
      credentials: true,
      allowedHeaders: ["Content-Type", "Authorization", "Mcp-Session-Id", "x-genie-chat-proof"]
    })
  );
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => {
    const payload: HealthResponse = {
      status: "ok",
      service: "@twiggy/mcp",
      version: "0.1.0",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      environment: process.env.NODE_ENV ?? "development"
    };
    res.status(200).json({
      ...payload,
      endpoint: "/mcp",
      transport: "streamable-http",
      apiBaseUrl,
      authRequired: true,
      registeredTools: [...MCP_TOOL_NAMES]
    });
  });

  // Streamable HTTP MCP endpoint: strictly authenticated per request.
  // Each request binds a fresh McpServer strictly to the verified JWT identity.
  app.post("/mcp", requireMcpAuth(env?.JWT_SECRET), async (req: McpAuthenticatedRequest, res) => {
    if (!req.user || !req.bearerToken) {
      res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "Verified authentication context is required for /mcp."
        }
      });
      return;
    }

    const rawProof = req.headers["x-genie-chat-proof"];
    const genieChatProof = Array.isArray(rawProof) ? rawProof[0] : rawProof;

    const context: McpToolExecutionContext = {
      userId: req.user.userId,
      bearerToken: req.bearerToken,
      ...(genieChatProof ? { genieChatProof } : {})
    };

    const server = createTwiggyMcpServer(apiClient, context);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined
    });

    res.on("close", () => {
      void transport.close();
      void server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: {
            code: -32603,
            message: error instanceof Error ? error.message : "Internal MCP server error"
          },
          id: null
        });
      }
    }
  });

  app.get("/mcp", (_req, res) => {
    res.setHeader("Allow", "POST");
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed. Use POST /mcp with Streamable HTTP transport."
      },
      id: null
    });
  });

  app.delete("/mcp", (_req, res) => {
    res.setHeader("Allow", "POST");
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed in stateless Streamable HTTP mode."
      },
      id: null
    });
  });

  return app;
}
