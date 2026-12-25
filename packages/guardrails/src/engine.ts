import { checkAllergenExclusions, type AllergenDishInput } from "./allergens.js";
import { checkBudgetAndHighValue } from "./budget.js";
import { checkOrderConfirmation } from "./confirmation.js";
import { checkDietaryRestriction, type DietaryDishInput } from "./dietary.js";
import type { GuardrailResult, GuardrailViolation, UserSafetyProfile } from "./types.js";

export interface OrderGuardrailInput {
  profile: UserSafetyProfile;
  restaurantIsOpen: boolean;
  items: Array<DietaryDishInput & AllergenDishInput>;
  orderTotalInr: number;
  confirmationToken?: string | null;
  confirmationExpiresAt?: Date | string | null;
  highValueConfirmed?: boolean;
}

/**
 * Composable backend safety engine combining all core non-LLM guardrails.
 * Phase 4+ commerce API routes and MCP tools will invoke this before mutations.
 */
export function evaluateOrderGuardrails(input: OrderGuardrailInput): GuardrailResult {
  const violations: GuardrailViolation[] = [];

  if (!input.restaurantIsOpen) {
    violations.push({
      rule: "RESTAURANT_CLOSED",
      severity: "BLOCK",
      message: "This restaurant is currently closed and cannot accept orders."
    });
  }

  for (const item of input.items) {
    const dietaryViolation = checkDietaryRestriction(item, input.profile.diet);
    if (dietaryViolation) {
      violations.push(dietaryViolation);
    }

    const allergenViolations = checkAllergenExclusions(item, input.profile.allergens);
    violations.push(...allergenViolations);
  }

  violations.push(
    ...checkBudgetAndHighValue({
      orderTotalInr: input.orderTotalInr,
      budgetLimitInr: input.profile.budgetPerOrderInr,
      highValueConfirmed: input.highValueConfirmed
    })
  );

  const confirmationViolation = checkOrderConfirmation({
    confirmationToken: input.confirmationToken,
    expiresAt: input.confirmationExpiresAt
  });
  if (confirmationViolation) {
    violations.push(confirmationViolation);
  }

  const requiresExtraConfirmation = violations.some(
    (v) => v.rule === "HIGH_VALUE_CONFIRMATION_REQUIRED"
  );
  const allowed = !violations.some((v) => v.severity === "BLOCK");

  return {
    allowed,
    requiresExtraConfirmation,
    violations
  };
}
