import { HIGH_VALUE_ORDER_THRESHOLD_INR } from "@twiggy/shared";
import type { GuardrailViolation } from "./types.js";

export interface BudgetCheckInput {
  orderTotalInr: number;
  budgetLimitInr?: number | null;
  highValueConfirmed?: boolean;
}

/**
 * Enforces user budget caps and the competition's Rs. 2,000 extra-confirmation rule.
 */
export function checkBudgetAndHighValue(input: BudgetCheckInput): GuardrailViolation[] {
  const violations: GuardrailViolation[] = [];

  if (
    typeof input.budgetLimitInr === "number" &&
    input.budgetLimitInr > 0 &&
    input.orderTotalInr > input.budgetLimitInr
  ) {
    violations.push({
      rule: "BUDGET_EXCEEDED",
      severity: "WARN",
      message: `Order total Rs. ${input.orderTotalInr} exceeds your budget limit of Rs. ${input.budgetLimitInr} by Rs. ${input.orderTotalInr - input.budgetLimitInr}.`,
      metadata: {
        orderTotalInr: input.orderTotalInr,
        budgetLimitInr: input.budgetLimitInr,
        overageInr: input.orderTotalInr - input.budgetLimitInr
      }
    });
  }

  if (input.orderTotalInr > HIGH_VALUE_ORDER_THRESHOLD_INR && !input.highValueConfirmed) {
    violations.push({
      rule: "HIGH_VALUE_CONFIRMATION_REQUIRED",
      severity: "BLOCK",
      message: `Order total Rs. ${input.orderTotalInr} exceeds Rs. ${HIGH_VALUE_ORDER_THRESHOLD_INR}. Explicit second confirmation is required.`,
      metadata: {
        orderTotalInr: input.orderTotalInr,
        thresholdInr: HIGH_VALUE_ORDER_THRESHOLD_INR
      }
    });
  }

  return violations;
}
