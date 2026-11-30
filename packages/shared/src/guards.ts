// U+0964 and U+0965 are the danda marks Bangla uses as a full stop. They live in the Devanagari block.
const DEVANAGARI = /[\u0900-\u0963\u0966-\u097F]/;
const BENGALI = /[\u0980-\u09FF]/;
const LATIN_WORD = /[A-Za-z]{2,}/g;

/** Short English tokens that already appear on the official form. */
const LATIN_ALLOW = new Set(['ifsc', 'neft', 'bdo', 'gp', 'epic', 'micr']);

export type ScriptGuard = { ok: true } | { ok: false; reason: 'empty' | 'length' | 'devanagari' | 'no_bengali' | 'latin' };

export function bengaliScriptGuard(text: string, extraAllow: string[] = [], maxLen = 800): ScriptGuard {
  const value = text.normalize('NFC').trim();
  if (!value) return { ok: false, reason: 'empty' };
  if (value.length > maxLen) return { ok: false, reason: 'length' };
  if (DEVANAGARI.test(value)) return { ok: false, reason: 'devanagari' };
  if (!BENGALI.test(value)) return { ok: false, reason: 'no_bengali' };

  let scrubbed = value;
  for (const token of extraAllow) {
    const clean = token?.trim();
    if (clean && clean.length >= 2) scrubbed = scrubbed.split(clean).join(' ');
  }
  const latin = scrubbed.match(LATIN_WORD) ?? [];
  const stray = latin.filter((word) => !LATIN_ALLOW.has(word.toLowerCase()));
  if (stray.length) return { ok: false, reason: 'latin' };
  return { ok: true };
}

export function normaliseForMatch(value: string): string {
  return value.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** The quote has to be a real span of the officer's notes, not a paraphrase. */
export function quoteAppearsInNotes(notes: string, quote: string | null | undefined): boolean {
  if (!quote) return false;
  const needle = normaliseForMatch(quote);
  if (needle.length < 8) return false;
  return normaliseForMatch(notes).includes(needle);
}

const SECRET_KEYS = new Set([
  'bank_last4',
  'banklast4',
  'ifsc',
  'aadhaar',
  'aadhar',
  'epic',
  'account',
  'account_no',
  'accountno',
  'phone',
  'password',
  'password_hash',
]);

export function redactForModel<T>(value: T, extraSecrets: string[] = []): T {
  const secrets = extraSecrets.filter((item) => item && item.length >= 4);
  return walk(value) as T;

  function walk(input: unknown): unknown {
    if (typeof input === 'string') return scrubText(input, secrets);
    if (Array.isArray(input)) return input.map((item) => walk(item));
    if (input && typeof input === 'object') {
      const out: Record<string, unknown> = {};
      for (const [key, item] of Object.entries(input)) {
        if (SECRET_KEYS.has(key.toLowerCase())) continue;
        out[key] = walk(item);
      }
      return out;
    }
    return input;
  }
}

function scrubText(text: string, secrets: string[]): string {
  let out = text;
  for (const secret of secrets) out = out.split(secret).join('[বাদ]');
  out = out.replace(/\b[A-Z]{3}\d{7}\b/g, '[বাদ]');
  out = out.replace(/\b\d{12}\b/g, '[বাদ]');
  out = out.replace(/\b\d{9,18}\b/g, '[বাদ]');
  return out;
}

export function assertNoSecrets(payload: string, secrets: string[]): void {
  for (const secret of secrets) {
    if (secret && secret.length >= 4 && payload.includes(secret)) {
      throw new Error('Refusing to send a personal number to the model');
    }
  }
  if (/\b[A-Z]{3}\d{7}\b/.test(payload) || /\b\d{12}\b/.test(payload)) {
    throw new Error('Refusing to send a personal number to the model');
  }
}

export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
