export class CommerceApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "CommerceApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  query?: Record<string, string | number | boolean | string[] | undefined>;
  body?: unknown;
  bearerToken: string;
  extraHeaders?: Record<string, string>;
}

/**
 * Typed HTTP client delegating all commerce business logic and DB mutations
 * to the Express Commerce API, strictly forwarding the verified caller's JWT.
 */
export class CommerceApiClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  async request<TData = unknown>(path: string, options: ApiRequestOptions): Promise<TData> {
    const url = new URL(`${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`);

    if (options.query) {
      for (const [key, value] of Object.entries(options.query)) {
        if (value === undefined) {
          continue;
        }
        if (Array.isArray(value)) {
          if (value.length > 0) {
            url.searchParams.set(key, value.join(","));
          }
        } else {
          url.searchParams.set(key, String(value));
        }
      }
    }

    let response: Response;
    try {
      response = await fetch(url.toString(), {
        method: options.method ?? "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${options.bearerToken}`,
          ...(options.extraHeaders ?? {})
        },
        ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {})
      });
    } catch (error) {
      throw new CommerceApiError(
        503,
        "API_UNAVAILABLE",
        `Unable to reach Commerce API at ${this.baseUrl}. Ensure @twiggy/api is running.`,
        { cause: error instanceof Error ? error.message : String(error) }
      );
    }

    let payload: { data?: TData; error?: { code?: string; message?: string; details?: unknown } };
    try {
      payload = (await response.json()) as typeof payload;
    } catch {
      throw new CommerceApiError(
        response.status,
        "INVALID_API_RESPONSE",
        `Commerce API returned non-JSON response (HTTP ${response.status}).`
      );
    }

    if (!response.ok) {
      throw new CommerceApiError(
        response.status,
        payload.error?.code ?? "API_ERROR",
        payload.error?.message ?? `Commerce API request failed with HTTP ${response.status}.`,
        payload.error?.details
      );
    }

    return (payload.data ?? payload) as TData;
  }
}
