import type { GuardrailViolation } from "./types.js";

export interface ConfirmationStateInput {
  confirmationToken?: string | null;
  expiresAt?: Date | string | null;
  now?: Date;
}

/**
 * Verifies that an order carries a valid, unexpired confirmation token.
 * No restaurant description or LLM claim can bypass this backend check.
 */
export function checkOrderConfirmation(input: ConfirmationStateInput): GuardrailViolation | null {
  if (!input.confirmationToken || input.confirmationToken.trim().length === 0) {
    return {
      rule: "CONFIRMATION_REQUIRED",
      severity: "BLOCK",
      message: "An explicit preview confirmation token is required before placing an order."
    };
  }

  if (input.expiresAt) {
    const expiryDate =
      input.expiresAt instanceof Date ? input.expiresAt : new Date(input.expiresAt);
    const now = input.now ?? new Date();
    if (Number.isNaN(expiryDate.getTime()) || expiryDate.getTime() <= now.getTime()) {
      return {
        rule: "CONFIRMATION_EXPIRED",
        severity: "BLOCK",
        message: "Order confirmation has expired. Please preview the order again."
      };
    }
  }

  return null;
}
