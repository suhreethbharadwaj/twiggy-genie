import { APP_CONFIG } from "./config";

const TOKEN_STORAGE_KEY = "twiggy_genie_jwt";
const REMEMBER_IDENTIFIER_KEY = "twiggy_genie_saved_login";

export function getRememberedIdentifier(): string {
  if (typeof window === "undefined") {
    return "";
  }
  return window.localStorage.getItem(REMEMBER_IDENTIFIER_KEY) ?? "";
}

export function setRememberedIdentifier(identifier: string | null): void {
  if (typeof window === "undefined") {
    return;
  }
  if (identifier && identifier.trim()) {
    window.localStorage.setItem(REMEMBER_IDENTIFIER_KEY, identifier.trim());
  } else {
    window.localStorage.removeItem(REMEMBER_IDENTIFIER_KEY);
  }
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") {
    return;
  }
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface UserSummary {
  id: string;
  email: string;
  phone?: string | null;
  phoneVerifiedAt?: string | null;
  name: string;
}

export interface ProfileData {
  id: string;
  userId: string;
  diet: "veg" | "egg" | "nonveg" | "jain";
  allergens: string[];
  defaultCity: string | null;
  defaultAddress: string | null;
  budgetPerOrderInr: number | null;
  preferredLanguage: "en" | "hinglish";
}

export interface CartItemData {
  id: string;
  dishId: string;
  dishName: string;
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  quantity: number;
  unitPriceInr: number;
  lineTotalInr: number;
  notes?: string;
}

export interface CartData {
  id: string;
  restaurantId: string | null;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    openHours: string;
    isOrderable: boolean;
  } | null;
  items: CartItemData[];
  itemCount: number;
  subtotalInr: number;
}

export interface OrderPreviewData {
  conversationId?: string;
  channel?: string;
  restaurant: { id: string; name: string; city: string; openHours: string };
  items: Array<{
    dishId: string;
    dishName: string;
    quantity: number;
    unitPriceInr: number;
    lineTotalInr: number;
  }>;
  subtotalInr: number;
  deliveryFeeInr: number;
  taxInr: number;
  totalInr: number;
  deliveryAddress: string;
  estimatedEtaMinutes: number | null;
  eta: { note: string; etaSource: string };
  confirmationToken: string;
  expiresAt: string;
  requiresExtraApproval: boolean;
  budgetExceeded?: boolean;
  budgetLimitInr?: number | null;
  budgetOverageInr?: number;
  warnings: string[];
}

export interface OrderRecord {
  id: string;
  status: string;
  subtotalInr: number;
  deliveryFeeInr: number;
  taxInr: number;
  totalInr: number;
  deliveryAddress: string;
  estimatedEtaMinutes: number | null;
  cancelReason?: string | null;
  createdAt: string;
  updatedAt: string;
  restaurant: { id: string; name: string; city: string; cuisine?: string };
  items: Array<{
    id: string;
    dishId: string;
    dishName: string;
    quantity: number;
    unitPriceInr: number;
    lineTotalInr: number;
  }>;
}

export interface OrderTrackData {
  orderId: string;
  status: string;
  possibleNextStatuses: string[];
  allStatuses: string[];
  canCancel: boolean;
  estimatedEtaMinutes: number | null;
  deliveryAddress: string;
  restaurant: { id: string; name: string; city: string };
  cancelReason?: string | null;
  updatedAt: string;
}

async function apiFetch<TData>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<TData> {
  const authToken = token !== undefined ? token : getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {})
  };

  const res = await fetch(`${APP_CONFIG.apiBaseUrl}${path}`, {
    ...options,
    headers,
    cache: "no-store"
  });

  const json = (await res.json().catch(() => ({}))) as {
    data?: TData;
    error?: { code?: string; message?: string; details?: unknown };
  };

  if (!res.ok) {
    throw new ApiClientError(
      res.status,
      json.error?.code ?? "REQUEST_FAILED",
      json.error?.message ?? `Request failed (HTTP ${res.status})`,
      json.error?.details
    );
  }

  return json.data as TData;
}

export const authApi = {
  register(input: { email: string; password: string; name: string; phone?: string }) {
    return apiFetch<{ token: string; user: UserSummary; profile: ProfileData }>(
      "/api/v1/auth/register",
      { method: "POST", body: JSON.stringify(input) },
      null
    );
  },
  login(input: { email?: string; identifier?: string; password: string }) {
    return apiFetch<{ token: string; user: UserSummary; profile: ProfileData }>(
      "/api/v1/auth/login",
      { method: "POST", body: JSON.stringify(input) },
      null
    );
  },
  me(token?: string | null) {
    return apiFetch<UserSummary & { profile: ProfileData }>("/api/v1/auth/me", {}, token);
  }
};

export const profileApi = {
  get() {
    return apiFetch<ProfileData>("/api/v1/profile");
  },
  update(input: Partial<Omit<ProfileData, "id" | "userId">>) {
    return apiFetch<ProfileData>("/api/v1/profile", {
      method: "PUT",
      body: JSON.stringify(input)
    });
  }
};

export const cartApi = {
  get() {
    return apiFetch<{ cart: CartData | null; warnings: Array<{ rule: string; message: string }> }>(
      "/api/v1/cart"
    );
  },
  addItem(input: { dishId: string; quantity: number; notes?: string; replaceCart?: boolean }) {
    return apiFetch<{ cart: CartData | null; warnings: Array<{ rule: string; message: string }> }>(
      "/api/v1/cart/items",
      { method: "POST", body: JSON.stringify(input) }
    );
  },
  updateItem(itemId: string, quantity: number) {
    return apiFetch<{ cart: CartData | null; warnings: Array<{ rule: string; message: string }> }>(
      `/api/v1/cart/items/${encodeURIComponent(itemId)}`,
      { method: "PUT", body: JSON.stringify({ quantity }) }
    );
  },
  removeItem(itemId: string) {
    return apiFetch<{ cart: CartData | null; warnings: Array<{ rule: string; message: string }> }>(
      `/api/v1/cart/items/${encodeURIComponent(itemId)}`,
      { method: "DELETE" }
    );
  }
};

export interface SavedAddressData {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  phone: string | null;
  addressLine: string;
  city: string;
  lat: number | null;
  lng: number | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export const addressesApi = {
  list() {
    return apiFetch<{ addresses: SavedAddressData[] }>("/api/v1/addresses");
  },
  create(input: {
    label: string;
    recipientName: string;
    phone?: string | null;
    addressLine: string;
    city: string;
    lat?: number | null;
    lng?: number | null;
    isDefault?: boolean;
  }) {
    return apiFetch<{ address: SavedAddressData }>("/api/v1/addresses", {
      method: "POST",
      body: JSON.stringify(input)
    });
  },
  update(
    id: string,
    input: Partial<{
      label: string;
      recipientName: string;
      phone: string | null;
      addressLine: string;
      city: string;
      lat: number | null;
      lng: number | null;
      isDefault: boolean;
    }>
  ) {
    return apiFetch<{ address: SavedAddressData }>(`/api/v1/addresses/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(input)
    });
  },
  setDefault(id: string) {
    return apiFetch<{ address: SavedAddressData }>(
      `/api/v1/addresses/${encodeURIComponent(id)}/default`,
      { method: "POST" }
    );
  },
  remove(id: string) {
    return apiFetch<{ deleted: boolean }>(`/api/v1/addresses/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });
  }
};

export const agentApi = {
  confirmPreviewInChat(conversationId: string, confirmationToken: string) {
    return apiFetch<{
      confirmed: boolean;
      conversationId: string;
      requiresExtraApproval: boolean;
      highValueApproved: boolean;
      expectedTotalInr: number;
    }>(`/api/v1/agent/conversations/${encodeURIComponent(conversationId)}/confirm-preview`, {
      method: "POST",
      body: JSON.stringify({ confirmationToken })
    });
  },
  approveHighValueInChat(conversationId: string, confirmationToken: string) {
    return apiFetch<{
      approved: boolean;
      conversationId: string;
      expectedTotalInr: number;
    }>(`/api/v1/agent/conversations/${encodeURIComponent(conversationId)}/approve-high-value`, {
      method: "POST",
      body: JSON.stringify({ confirmationToken })
    });
  }
};

export interface DiscoveryRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  priceBand: number;
  openHours: string;
  isOpen: boolean;
  isWithinHours: boolean;
  isOrderable: boolean;
  untrustedDataWarning?: boolean;
}

export interface DiscoveryDish {
  id: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
  restaurant?: { id?: string; name: string; city: string; cuisine?: string };
}

function buildQueryString(params: Record<string, string | number | boolean | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export const restaurantsApi = {
  list(params: {
    city?: string;
    cuisine?: string;
    search?: string;
    minRating?: number;
    maxPriceBand?: number;
    openOnly?: boolean;
    limit?: number;
  } = {}) {
    return apiFetch<{ restaurants: DiscoveryRestaurant[]; total: number }>(
      `/api/v1/restaurants${buildQueryString(params)}`
    );
  }
};

export const dishesApi = {
  search(params: {
    query?: string;
    city?: string;
    cuisine?: string;
    diet?: "veg" | "egg" | "nonveg" | "jain";
    jainFriendly?: boolean;
    maxPrice?: number;
    minSpiceLevel?: number;
    maxSpiceLevel?: number;
    openOnly?: boolean;
    limit?: number;
  } = {}) {
    return apiFetch<{ dishes: DiscoveryDish[]; total: number }>(
      `/api/v1/dishes/search${buildQueryString(params)}`
    );
  }
};

export interface GroupOrderSummary {
  id: string;
  inviteCode: string;
  status: string;
  isHost: boolean;
  memberCount: number;
  itemCount: number;
  subtotalInr: number;
  restaurant: { id: string; name: string; city: string; cuisine: string } | null;
  createdAt: string;
}

export interface GroupOrderDetail {
  id: string;
  inviteCode: string;
  status: string;
  hostUserId: string;
  hostName: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
    openHours: string;
    isOrderable: boolean;
  } | null;
  members: Array<{
    id: string;
    userId: string;
    name: string;
    role: string;
    subtotalInr: number;
  }>;
  items: Array<{
    id: string;
    dishId: string;
    dishName: string;
    vegType: string;
    jainFriendly: boolean;
    price: number;
    quantity: number;
    lineTotalInr: number;
    addedBy: { id: string; name: string };
  }>;
  itemCount: number;
  subtotalInr: number;
}

export const groupOrdersApi = {
  list() {
    return apiFetch<{ groupOrders: GroupOrderSummary[] }>("/api/v1/group-orders");
  },
  create(restaurantId: string) {
    return apiFetch<{ groupOrder: GroupOrderDetail }>("/api/v1/group-orders", {
      method: "POST",
      body: JSON.stringify({ restaurantId })
    });
  },
  get(inviteCode: string) {
    return apiFetch<{ groupOrder: GroupOrderDetail; menu: DiscoveryDish[] }>(
      `/api/v1/group-orders/${encodeURIComponent(inviteCode)}`
    );
  },
  join(inviteCode: string) {
    return apiFetch<{ groupOrder: GroupOrderDetail }>(
      `/api/v1/group-orders/${encodeURIComponent(inviteCode)}/join`,
      { method: "POST" }
    );
  },
  addItem(inviteCode: string, dishId: string, quantity = 1) {
    return apiFetch<{ groupOrder: GroupOrderDetail }>(
      `/api/v1/group-orders/${encodeURIComponent(inviteCode)}/items`,
      { method: "POST", body: JSON.stringify({ dishId, quantity }) }
    );
  },
  removeItem(inviteCode: string, itemId: string) {
    return apiFetch<{ groupOrder: GroupOrderDetail }>(
      `/api/v1/group-orders/${encodeURIComponent(inviteCode)}/items/${encodeURIComponent(itemId)}`,
      { method: "DELETE" }
    );
  },
  lock(inviteCode: string) {
    return apiFetch<{ groupOrder: GroupOrderDetail }>(
      `/api/v1/group-orders/${encodeURIComponent(inviteCode)}/lock`,
      { method: "POST" }
    );
  },
  unlock(inviteCode: string) {
    return apiFetch<{ groupOrder: GroupOrderDetail }>(
      `/api/v1/group-orders/${encodeURIComponent(inviteCode)}/unlock`,
      { method: "POST" }
    );
  },
  importToChat(inviteCode: string) {
    return apiFetch<{ imported: boolean; inviteCode: string; restaurantName: string }>(
      `/api/v1/group-orders/${encodeURIComponent(inviteCode)}/import-to-chat`,
      { method: "POST" }
    );
  }
};

export const ordersApi = {
  preview(input: { deliveryAddress?: string; deliveryLat?: number; deliveryLng?: number }) {
    return apiFetch<OrderPreviewData>("/api/v1/orders/preview", {
      method: "POST",
      body: JSON.stringify(input)
    });
  },
  confirm(input: {
    confirmationToken: string;
    conversationId?: string;
    confirmHighValue?: boolean;
  }) {
    return apiFetch<{ order: OrderRecord }>("/api/v1/orders/confirm", {
      method: "POST",
      body: JSON.stringify(input)
    });
  },
  list() {
    return apiFetch<{ orders: OrderRecord[]; total: number }>("/api/v1/orders");
  },
  track(orderId: string) {
    return apiFetch<OrderTrackData>(`/api/v1/orders/${encodeURIComponent(orderId)}/track`);
  },
  cancel(orderId: string, reason?: string) {
    return apiFetch<{ order: OrderRecord; cancelled: boolean }>(
      `/api/v1/orders/${encodeURIComponent(orderId)}/cancel`,
      { method: "POST", body: JSON.stringify({ reason }) }
    );
  }
};

export interface StreamEventPayload {
  type: string;
  conversationId?: string;
  delta?: string;
  toolName?: string;
  input?: unknown;
  output?: unknown;
  message?: string;
  text?: string;
}

export async function streamAgentChat(
  input: { message: string; conversationId?: string; selectedCity?: string },
  onEvent: (event: StreamEventPayload) => void,
  signal?: AbortSignal
): Promise<void> {
  const token = getStoredToken();
  if (!token) {
    throw new ApiClientError(401, "UNAUTHORIZED", "Please sign in to chat with Twiggy Genie.");
  }

  const response = await fetch(`${APP_CONFIG.apiBaseUrl}/api/v1/agent/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(input),
    signal
  });

  if (!response.ok || !response.body) {
    const errJson = (await response.json().catch(() => ({}))) as {
      error?: { code?: string; message?: string };
    };
    throw new ApiClientError(
      response.status,
      errJson.error?.code ?? "STREAM_FAILED",
      errJson.error?.message ?? `Chat stream failed (HTTP ${response.status})`
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() ?? "";

    for (const chunk of chunks) {
      const lines = chunk.split("\n");
      const dataLine = lines.find((line) => line.startsWith("data: "));
      if (!dataLine) {
        continue;
      }
      try {
        const parsed = JSON.parse(dataLine.slice(6)) as StreamEventPayload;
        onEvent(parsed);
      } catch {
        // Ignore malformed partial SSE chunks.
      }
    }
  }
}
