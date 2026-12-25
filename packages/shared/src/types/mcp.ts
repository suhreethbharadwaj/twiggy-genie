import type { McpToolName } from "../constants.js";
import type {
  Cart,
  Dish,
  DietType,
  Order,
  OrderStatus,
  Restaurant,
  SpiceLevel,
  UserProfile
} from "./domain.js";

export interface McpToolError {
  code:
    | "UNAUTHORIZED"
    | "NOT_FOUND"
    | "RESTAURANT_CLOSED"
    | "GUARDRAIL_BLOCKED"
    | "CONFIRMATION_REQUIRED"
    | "VALIDATION_ERROR"
    | "CONFLICT"
    | "API_UNAVAILABLE"
    | "INTERNAL_ERROR";
  message: string;
  status?: number;
  details?: Record<string, unknown>;
}

export interface SearchRestaurantsInput {
  search?: string;
  city?: string;
  cuisine?: string;
  minRating?: number;
  maxPriceBand?: number;
  openOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface SearchRestaurantsOutput {
  restaurants: Restaurant[];
  total: number;
  openOnly: boolean;
  untrustedDataNotice: string;
}

export interface GetMenuInput {
  restaurantId: string;
  diet?: DietType;
  jainFriendly?: boolean;
  excludeAllergens?: string[];
  minPrice?: number;
  maxPrice?: number;
  minSpiceLevel?: SpiceLevel;
  maxSpiceLevel?: SpiceLevel;
  search?: string;
}

export interface GetMenuOutput {
  restaurant: Restaurant;
  dishes: Dish[];
  total: number;
  untrustedDataNotice: string;
}

export interface SearchDishesInput {
  query?: string;
  city?: string;
  cuisine?: string;
  diet?: DietType;
  jainFriendly?: boolean;
  excludeAllergens?: string[];
  minPrice?: number;
  maxPrice?: number;
  minSpiceLevel?: SpiceLevel;
  maxSpiceLevel?: SpiceLevel;
  minRating?: number;
  openOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface SearchDishesOutput {
  dishes: Array<Dish & { restaurant: Partial<Restaurant> }>;
  total: number;
  appliedDiet: DietType | null;
  appliedExcludedAllergens: string[];
  untrustedDataNotice: string;
}

export type GetUserProfileInput = Record<string, never>;

export interface GetUserProfileOutput {
  profile: UserProfile;
}

export interface ManageCartInput {
  action: "view" | "add" | "update" | "remove";
  dishId?: string;
  cartItemId?: string;
  quantity?: number;
  notes?: string;
  replaceCart?: boolean;
}

export interface ManageCartOutput {
  cart: Cart | null;
  warnings: unknown[];
}

export interface PreviewOrderInput {
  deliveryAddress?: string;
  deliveryLat?: number;
  deliveryLng?: number;
}

export interface PreviewOrderOutput {
  subtotalInr: number;
  deliveryFeeInr: number;
  taxInr: number;
  totalInr: number;
  estimatedEtaMinutes: number | null;
  confirmationToken: string;
  expiresAt: string;
  requiresExtraApproval: boolean;
  warnings: string[];
}

export interface PlaceOrderInput {
  confirmationToken: string;
  confirmHighValue?: boolean;
}

export interface PlaceOrderOutput {
  order: Order;
}

export interface TrackOrderInput {
  orderId: string;
}

export interface TrackOrderOutput {
  orderId: string;
  status: OrderStatus;
  possibleNextStatuses: OrderStatus[];
  canCancel: boolean;
  estimatedEtaMinutes: number | null;
  deliveryAddress: string;
  updatedAt: string;
}

export interface McpToolContracts {
  search_restaurants: {
    input: SearchRestaurantsInput;
    output: SearchRestaurantsOutput;
  };
  get_menu: {
    input: GetMenuInput;
    output: GetMenuOutput;
  };
  search_dishes: {
    input: SearchDishesInput;
    output: SearchDishesOutput;
  };
  get_user_profile: {
    input: GetUserProfileInput;
    output: GetUserProfileOutput;
  };
  manage_cart: {
    input: ManageCartInput;
    output: ManageCartOutput;
  };
  preview_order: {
    input: PreviewOrderInput;
    output: PreviewOrderOutput;
  };
  place_order: {
    input: PlaceOrderInput;
    output: PlaceOrderOutput;
  };
  track_order: {
    input: TrackOrderInput;
    output: TrackOrderOutput;
  };
}
