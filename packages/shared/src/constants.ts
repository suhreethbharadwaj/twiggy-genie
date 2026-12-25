export const SUPPORTED_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune"
] as const;

export const SUPPORTED_ALLERGENS = [
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut"
] as const;

export const DIET_TYPES = ["veg", "egg", "nonveg", "jain"] as const;

export const DISH_VEG_TYPES = ["veg", "egg", "nonveg"] as const;

/** Orders above this INR total require an explicit second confirmation step. */
export const HIGH_VALUE_ORDER_THRESHOLD_INR = 2000;

export const ORDER_STATUS_VALUES = [
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED"
] as const;

export const GROUP_ORDER_STATUS_VALUES = [
  "OPEN",
  "LOCKED",
  "CONFIRMED",
  "CANCELLED"
] as const;

export const MCP_TOOL_NAMES = [
  "search_restaurants",
  "get_menu",
  "search_dishes",
  "get_user_profile",
  "manage_cart",
  "preview_order",
  "place_order",
  "track_order"
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];
