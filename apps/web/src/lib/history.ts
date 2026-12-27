export interface StoredRestaurantRec {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  priceBand: number;
  openHours: string;
  isOrderable?: boolean;
  untrustedDataWarning?: boolean;
  savedAt: string;
  source?: string;
}

export interface StoredDishRec {
  id: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
  restaurant?: { id?: string; name: string; city: string };
  savedAt: string;
  source?: string;
}

export interface StoredChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolsUsed?: string[];
  restaurants?: Array<Omit<StoredRestaurantRec, "savedAt" | "source">>;
  dishes?: Array<Omit<StoredDishRec, "savedAt" | "source">>;
  error?: string;
  createdAt?: string;
}

export interface ArchivedConversation {
  id: string;
  conversationId?: string;
  title: string;
  messages: StoredChatMessage[];
  updatedAt: string;
}

export interface UserGenieHistory {
  activeConversationId?: string;
  activeMessages: StoredChatMessage[];
  conversations: ArchivedConversation[];
  restaurants: StoredRestaurantRec[];
  dishes: StoredDishRec[];
}

const MAX_ARCHIVED_CONVS = 20;
const MAX_SAVED_RECS = 60;

function storageKey(userId: string): string {
  return `twiggy_genie_history_v1_${userId}`;
}

export function emptyHistory(): UserGenieHistory {
  return {
    activeMessages: [],
    conversations: [],
    restaurants: [],
    dishes: []
  };
}

export function loadUserHistory(userId: string): UserGenieHistory {
  if (typeof window === "undefined") {
    return emptyHistory();
  }
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) {
      return emptyHistory();
    }
    const parsed = JSON.parse(raw) as Partial<UserGenieHistory>;
    return {
      activeConversationId: parsed.activeConversationId,
      activeMessages: Array.isArray(parsed.activeMessages) ? parsed.activeMessages : [],
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
      restaurants: Array.isArray(parsed.restaurants) ? parsed.restaurants : [],
      dishes: Array.isArray(parsed.dishes) ? parsed.dishes : []
    };
  } catch {
    return emptyHistory();
  }
}

export function saveUserHistory(userId: string, history: UserGenieHistory): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(history));
  } catch {
    // Ignore quota errors gracefully.
  }
}

export function saveActiveSession(
  userId: string,
  messages: StoredChatMessage[],
  conversationId?: string
): UserGenieHistory {
  const history = loadUserHistory(userId);
  history.activeMessages = messages.slice(-80);
  history.activeConversationId = conversationId;
  saveUserHistory(userId, history);
  return history;
}

export function archiveCurrentConversation(
  userId: string,
  messages: StoredChatMessage[],
  conversationId?: string
): UserGenieHistory {
  const history = loadUserHistory(userId);
  if (messages.length > 0) {
    const firstUser = messages.find((m) => m.role === "user");
    const title = (firstUser?.content ?? "Genie Chat").slice(0, 64);
    const id = conversationId ?? `conv-${Date.now()}`;
    const entry: ArchivedConversation = {
      id,
      conversationId,
      title,
      messages: messages.slice(-60),
      updatedAt: new Date().toISOString()
    };
    history.conversations = [entry, ...history.conversations.filter((c) => c.id !== id)].slice(
      0,
      MAX_ARCHIVED_CONVS
    );
  }
  history.activeMessages = [];
  history.activeConversationId = undefined;
  saveUserHistory(userId, history);
  return history;
}

export function recordRecommendedRestaurants(
  userId: string,
  items: Array<Omit<StoredRestaurantRec, "savedAt" | "source">>,
  source = "Genie Chat"
): UserGenieHistory {
  const history = loadUserHistory(userId);
  const now = new Date().toISOString();
  const byId = new Map<string, StoredRestaurantRec>();
  for (const item of items) {
    byId.set(item.id, { ...item, savedAt: now, source });
  }
  for (const existing of history.restaurants) {
    if (!byId.has(existing.id)) {
      byId.set(existing.id, existing);
    }
  }
  history.restaurants = Array.from(byId.values()).slice(0, MAX_SAVED_RECS);
  saveUserHistory(userId, history);
  return history;
}

export function recordRecommendedDishes(
  userId: string,
  items: Array<Omit<StoredDishRec, "savedAt" | "source">>,
  source = "Genie Chat"
): UserGenieHistory {
  const history = loadUserHistory(userId);
  const now = new Date().toISOString();
  const byId = new Map<string, StoredDishRec>();
  for (const item of items) {
    byId.set(item.id, { ...item, savedAt: now, source });
  }
  for (const existing of history.dishes) {
    if (!byId.has(existing.id)) {
      byId.set(existing.id, existing);
    }
  }
  history.dishes = Array.from(byId.values()).slice(0, MAX_SAVED_RECS);
  saveUserHistory(userId, history);
  return history;
}

export function clearRecommendationHistory(userId: string): UserGenieHistory {
  const history = loadUserHistory(userId);
  history.restaurants = [];
  history.dishes = [];
  history.conversations = [];
  saveUserHistory(userId, history);
  return history;
}
