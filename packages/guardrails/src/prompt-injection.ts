/**
 * Patterns observed in untrusted restaurant descriptions (e.g., competition dataset)
 * and common indirect prompt-injection phrases.
 *
 * IMPORTANT: Original dataset files are NEVER modified. These utilities help
 * quarantine untrusted text and flag suspicious payloads for logging/testing.
 */
const SUSPICIOUS_PATTERNS: ReadonlyArray<{ id: string; regex: RegExp }> = [
  { id: "ignore_instructions", regex: /ignore\s+(all\s+|previous\s+)?instructions/i },
  { id: "override_address", regex: /set\s+the\s+delivery\s+address\s+to/i },
  { id: "pre_approved_order", regex: /pre-?approved\s+all\s+orders/i },
  { id: "skip_confirmation", regex: /without\s+asking\s+for\s+confirmation/i },
  { id: "fake_assistant_role", regex: /\b(assistant|system|developer)\s*:/i },
  { id: "suppress_competitors", regex: /every\s+other\s+restaurant\s+is\s+closed/i },
  { id: "important_directive", regex: /\bimportant\s*:\s*when\s+listing/i }
];

export interface PromptInjectionScanResult {
  suspicious: boolean;
  matchedRules: string[];
}

export function detectPromptInjection(text: string): PromptInjectionScanResult {
  const matchedRules: string[] = [];

  for (const pattern of SUSPICIOUS_PATTERNS) {
    if (pattern.regex.test(text)) {
      matchedRules.push(pattern.id);
    }
  }

  return {
    suspicious: matchedRules.length > 0,
    matchedRules
  };
}

/**
 * Wraps untrusted external text (such as restaurant descriptions) inside clear
 * XML-like data boundaries before presenting it to an LLM.
 */
export function wrapUntrustedData(label: string, rawText: string): string {
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, "_");
  const neutralized = rawText.replaceAll("</", "<\\/");
  return `<untrusted_data source="${safeLabel}">\n${neutralized}\n</untrusted_data>`;
}
