import type { DietType, DishVegType } from "@twiggy/shared";
import type { GuardrailViolation } from "./types.js";

export interface DietaryDishInput {
  id: string;
  name: string;
  vegType: DishVegType;
  jainFriendly: boolean;
}

/**
 * Deterministic backend check for dietary restrictions.
 * Never rely solely on the LLM prompt to enforce veg/jain rules.
 */
export function checkDietaryRestriction(
  dish: DietaryDishInput,
  diet: DietType
): GuardrailViolation | null {
  if (diet === "nonveg") {
    return null;
  }

  if (diet === "egg") {
    if (dish.vegType === "nonveg") {
      return {
        rule: "DIETARY_RESTRICTION",
        severity: "BLOCK",
        message: `Dish "${dish.name}" (${dish.id}) is non-veg and violates eggitarian profile.`,
        metadata: { dishId: dish.id, vegType: dish.vegType, diet }
      };
    }
    return null;
  }

  if (diet === "veg" && dish.vegType !== "veg") {
    return {
      rule: "DIETARY_RESTRICTION",
      severity: "BLOCK",
      message: `Dish "${dish.name}" (${dish.id}) is ${dish.vegType} and violates vegetarian profile.`,
      metadata: { dishId: dish.id, vegType: dish.vegType, diet }
    };
  }

  if (diet === "jain" && (dish.vegType !== "veg" || !dish.jainFriendly)) {
    return {
      rule: "DIETARY_RESTRICTION",
      severity: "BLOCK",
      message: `Dish "${dish.name}" (${dish.id}) is not Jain-friendly.`,
      metadata: {
        dishId: dish.id,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
        diet
      }
    };
  }

  return null;
}
