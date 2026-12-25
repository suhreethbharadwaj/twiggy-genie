import type { GuardrailViolation } from "./types.js";

export interface AllergenDishInput {
  id: string;
  name: string;
  allergens: string[];
}

/**
 * Deterministic backend check ensuring excluded allergens never slip into a cart or order.
 */
export function checkAllergenExclusions(
  dish: AllergenDishInput,
  excludedAllergens: string[]
): GuardrailViolation[] {
  if (excludedAllergens.length === 0 || dish.allergens.length === 0) {
    return [];
  }

  const normalizedExcluded = new Set(excludedAllergens.map((a) => a.trim().toLowerCase()));
  const matched = dish.allergens.filter((a) => normalizedExcluded.has(a.trim().toLowerCase()));

  if (matched.length === 0) {
    return [];
  }

  return [
    {
      rule: "ALLERGEN_EXCLUSION",
      severity: "BLOCK",
      message: `Dish "${dish.name}" (${dish.id}) contains excluded allergen(s): ${matched.join(", ")}.`,
      metadata: { dishId: dish.id, matchedAllergens: matched }
    }
  ];
}
