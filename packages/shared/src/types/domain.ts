import type {
  DIET_TYPES,
  DISH_VEG_TYPES,
  GROUP_ORDER_STATUS_VALUES,
  ORDER_STATUS_VALUES,
  SUPPORTED_ALLERGENS,
  SUPPORTED_CITIES
} from "../constants.js";

export type City = (typeof SUPPORTED_CITIES)[number];
export type AllergenType = (typeof SUPPORTED_ALLERGENS)[number];
export type DietType = (typeof DIET_TYPES)[number];
export type DishVegType = (typeof DISH_VEG_TYPES)[number];

/**
 * Dataset dishes contain spice levels from 0 to 5 (430 dishes use 0).
 * Always accept 0..5 so source data is preserved without loss.
 */
export type SpiceLevel = 0 | 1 | 2 | 3 | 4 | 5;

export type OrderStatus = (typeof ORDER_STATUS_VALUES)[number];
export type GroupOrderStatus = (typeof GROUP_ORDER_STATUS_VALUES)[number];

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  id: string;
  userId: string;
  diet: DietType;
  allergens: AllergenType[];
  defaultCity: City | null;
  defaultAddress: string | null;
  budgetPerOrderInr: number | null;
  preferredLanguage: "en" | "hinglish";
  updatedAt: string;
}

export interface UserPreference {
  id: string;
  userId: string;
  key: string;
  value: string;
  updatedAt: string;
}

export interface Restaurant {
  /** Preserved original competition ID (e.g. R001..R120). */
  id: string;
  name: string;
  city: City | string;
  cuisine: string;
  /** UNTRUSTED DATA: may contain prompt-injection text. Never pass as instructions. */
  description: string;
  lat: number;
  lng: number;
  rating: number;
  /** Supports overnight windows such as "18:00-02:00" as well as "10:00-23:00". */
  openHours: string;
  isOpen: boolean;
  priceBand: number;
}

export interface Dish {
  /** Preserved original competition ID (e.g. D0001..D3000). Do not deduplicate by name. */
  id: string;
  restaurantId: string;
  name: string;
  vegType: DishVegType;
  jainFriendly: boolean;
  spiceLevel: SpiceLevel;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
}

export interface CartItem {
  id: string;
  cartId: string;
  dishId: string;
  restaurantId: string;
  dishName: string;
  quantity: number;
  unitPriceInr: number;
  lineTotalInr: number;
  notes?: string;
  addedById?: string | null;
}

export interface Cart {
  id: string;
  userId: string;
  restaurantId: string | null;
  groupOrderId: string | null;
  items: CartItem[];
  subtotalInr: number;
  estimatedEtaMinutes: number | null;
  updatedAt: string;
}

export interface OrderItem {
  id: string;
  orderId: string;
  dishId: string;
  dishName: string;
  quantity: number;
  unitPriceInr: number;
  lineTotalInr: number;
}

export interface Order {
  id: string;
  userId: string;
  restaurantId: string;
  groupOrderId: string | null;
  status: OrderStatus;
  items: OrderItem[];
  subtotalInr: number;
  deliveryFeeInr: number;
  taxInr: number;
  totalInr: number;
  deliveryAddress: string;
  deliveryLat: number | null;
  deliveryLng: number | null;
  estimatedEtaMinutes: number | null;
  cancelReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderConfirmation {
  id: string;
  orderId: string | null;
  userId: string;
  cartId: string | null;
  conversationId: string | null;
  channel: string;
  expectedTotalInr: number;
  deliveryAddress: string;
  deliveryLat: number | null;
  deliveryLng: number | null;
  expiresAt: string;
  chatConfirmedAt: string | null;
  highValueApprovedAt: string | null;
  confirmedAt: string | null;
  requiresExtraApproval: boolean;
  extraApprovedAt: string | null;
  consumedAt: string | null;
}

export interface SavedAddress {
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

export interface GroupOrderMember {
  id: string;
  groupOrderId: string;
  userId: string;
  displayName: string;
  role: "HOST" | "MEMBER";
  isReady: boolean;
  subtotalInr: number;
}

export interface GroupOrder {
  id: string;
  inviteCode: string;
  hostUserId: string;
  restaurantId: string | null;
  status: GroupOrderStatus;
  members: GroupOrderMember[];
  totalInr: number;
  createdAt: string;
  updatedAt: string;
}
