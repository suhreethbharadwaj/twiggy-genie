/**
 * Normalizes an Indian phone number into E.164 format (+91XXXXXXXXXX).
 * Returns null if the input does not contain a valid 10-digit Indian mobile number.
 */
export function normalizeIndianPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("91") && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  return null;
}
