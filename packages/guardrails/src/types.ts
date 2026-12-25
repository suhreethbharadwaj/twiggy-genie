import type { DietType } from "@twiggy/shared";

export type GuardrailSeverity = "BLOCK" | "WARN";

export interface GuardrailViolation {
  rule:
    | "DIETARY_RESTRICTION"
    | "ALLERGEN_EXCLUSION"
    | "BUDGET_EXCEEDED"
    | "HIGH_VALUE_CONFIRMATION_REQUIRED"
    | "CONFIRMATION_REQUIRED"
    | "CONFIRMATION_EXPIRED"
    | "PROMPT_INJECTION_DETECTED"
    | "RESTAURANT_CLOSED";
  severity: GuardrailSeverity;
  message: string;
  metadata?: Record<string, unknown>;
}

export interface GuardrailResult {
  allowed: boolean;
  requiresExtraConfirmation: boolean;
  violations: GuardrailViolation[];
}

export interface UserSafetyProfile {
  diet: DietType;
  allergens: string[];
  budgetPerOrderInr?: number | null;
}
