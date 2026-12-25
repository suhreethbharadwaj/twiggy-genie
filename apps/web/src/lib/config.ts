import type { HealthResponse } from "@twiggy/shared";

export const APP_CONFIG = {
  apiBaseUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000",
  mcpBaseUrl: process.env.NEXT_PUBLIC_MCP_URL ?? "http://localhost:4001"
} as const;

export async function fetchApiHealth(signal?: AbortSignal): Promise<HealthResponse | null> {
  try {
    const response = await fetch(`${APP_CONFIG.apiBaseUrl}/health`, {
      cache: "no-store",
      signal
    });
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as HealthResponse;
  } catch {
    return null;
  }
}
