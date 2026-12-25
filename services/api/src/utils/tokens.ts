import crypto from "node:crypto";

export const CONFIRMATION_TTL_MINUTES = 10;

export function generateConfirmationToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function hashConfirmationToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}
