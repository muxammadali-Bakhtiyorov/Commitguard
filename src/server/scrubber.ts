import crypto from 'node:crypto';
import type { PiiScrubResult } from '../shared/types.ts';

interface ScrubPattern {
  label: string;
  tokenPrefix: string;
  regex: RegExp;
}

const SCRUB_PATTERNS: ScrubPattern[] = [
  {
    label: 'API Key / Secret',
    tokenPrefix: 'SECRET_KEY',
    regex: /\b(?:sk-[A-Za-z0-9_-]{12,}|AIza[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|xoxb-[A-Za-z0-9-]{15,})\b/g,
  },
  {
    label: 'Email Address',
    tokenPrefix: 'CLIENT_EMAIL',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    label: 'Phone Number',
    tokenPrefix: 'PHONE',
    regex: /(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
  },
  {
    label: 'Tax / EIN / SSN',
    tokenPrefix: 'TAX_ID',
    regex: /\b(?:\d{3}-\d{2}-\d{4}|\d{2}-\d{7})\b/g,
  },
  {
    label: 'Invoice / Contract ID',
    tokenPrefix: 'INVOICE_ID',
    regex: /\b(?:INV|PO|ACCT)-\d{4,10}\b/g,
  },
];

export function scrubPii(input: string): PiiScrubResult {
  const tokenMap: Record<string, string> = {};
  const reverseMap = new Map<string, string>();
  const maskedTypes = new Set<string>();
  const counters: Record<string, number> = {};

  let redacted = input;

  for (const pattern of SCRUB_PATTERNS) {
    redacted = redacted.replace(pattern.regex, (match) => {
      const existing = reverseMap.get(match);
      if (existing) {
        return existing;
      }
      const nextCount = (counters[pattern.tokenPrefix] ?? 0) + 1;
      counters[pattern.tokenPrefix] = nextCount;
      const placeholder = `<${pattern.tokenPrefix}_${nextCount}>`;
      tokenMap[placeholder] = match;
      reverseMap.set(match, placeholder);
      maskedTypes.add(pattern.label);
      return placeholder;
    });
  }

  const promptHash = crypto.createHash('sha256').update(redacted).digest('hex');

  return {
    redactedText: redacted,
    tokenMap,
    maskedCount: Object.keys(tokenMap).length,
    maskedTypes: Array.from(maskedTypes),
    promptHash,
  };
}

export function rehydratePii(text: string, tokenMap: Record<string, string>): string {
  let output = text;
  for (const [placeholder, original] of Object.entries(tokenMap)) {
    output = output.split(placeholder).join(original);
  }
  return output;
}
