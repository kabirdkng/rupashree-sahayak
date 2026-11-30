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

const BENGALI_DIGITS = '০১২৩৪৫৬৭৮৯';
const ZERO_WIDTH = new Set(['\u200B', '\u200C', '\u200D', '\uFEFF']);

function isDigitChar(ch: string): boolean {
  return (ch >= '0' && ch <= '9') || BENGALI_DIGITS.includes(ch);
}

function digitValue(ch: string): string {
  const bangla = BENGALI_DIGITS.indexOf(ch);
  return bangla >= 0 ? String(bangla) : ch;
}

function isPunctuationSeparator(ch: string): boolean {
  return ch === '-' || ch === '.' || ch === '/' || ch === '\u2013' || ch === '\u2014';
}

function isSeparator(ch: string): boolean {
  return /\s/.test(ch) || isPunctuationSeparator(ch);
}

function looksLikeDate(digits: string): boolean {
  if (digits.length !== 8) return false;
  const ymd = { y: Number(digits.slice(0, 4)), m: Number(digits.slice(4, 6)), d: Number(digits.slice(6, 8)) };
  const dmy = { y: Number(digits.slice(4, 8)), m: Number(digits.slice(2, 4)), d: Number(digits.slice(0, 2)) };
  return isRealDate(ymd) || isRealDate(dmy);
}

function isRealDate(parts: { y: number; m: number; d: number }): boolean {
  if (parts.y < 1900 || parts.y > 2100 || parts.m < 1 || parts.m > 12 || parts.d < 1 || parts.d > 31) return false;
  const date = new Date(Date.UTC(parts.y, parts.m - 1, parts.d));
  return date.getUTCFullYear() === parts.y && date.getUTCMonth() === parts.m - 1 && date.getUTCDate() === parts.d;
}

function trailingRun(normalized: string, kind: 'digit' | 'letter'): string {
  let run = '';
  for (let index = normalized.length - 1; index >= 0; index -= 1) {
    const ch = normalized[index];
    const ok = kind === 'digit' ? ch >= '0' && ch <= '9' : ch >= 'A' && ch <= 'Z';
    if (!ok) break;
    run = ch + run;
  }
  return run;
}

function nextSignificant(text: string, start: number): number {
  let index = start;
  while (index < text.length && ZERO_WIDTH.has(text[index])) index += 1;
  return index;
}

/** Digits of the next token, ignoring dots, slashes, and dashes inside it. Stops at a space or a letter. */
function followingDigitToken(text: string, start: number): string {
  let index = start;
  let digits = '';
  while (index < text.length) {
    const ch = text[index];
    if (ZERO_WIDTH.has(ch)) {
      index += 1;
      continue;
    }
    if (isDigitChar(ch)) {
      digits += digitValue(ch);
      index += 1;
      continue;
    }
    if (isPunctuationSeparator(ch)) {
      const after = nextSignificant(text, index + 1);
      if (after < text.length && isDigitChar(text[after])) {
        index = after;
        continue;
      }
    }
    break;
  }
  return digits;
}

/**
 * Fold Bangla digits, drop zero-width characters, and drop separators that sit inside an ID.
 * A space between two real dates is kept, so 30-11-2026 and 01-12-2026 are not glued into one number.
 */
function normaliseNumbers(text: string): { normalized: string; starts: number[] } {
  let normalized = '';
  const starts: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index];
    if (ZERO_WIDTH.has(ch)) continue;
    if (isDigitChar(ch)) {
      starts.push(index);
      normalized += digitValue(ch);
      continue;
    }
    if (/[A-Za-z]/.test(ch)) {
      starts.push(index);
      normalized += ch.toUpperCase();
      continue;
    }
    if (ch === '+') {
      starts.push(index);
      normalized += ch;
      continue;
    }
    if (isSeparator(ch)) {
      const next = nextSignificant(text, index + 1);
      const nextChar = text[next];
      const leftDigits = trailingRun(normalized, 'digit');
      const leftLetters = trailingRun(normalized, 'letter');
      const joinsDigits = leftDigits.length > 0 && nextChar != null && isDigitChar(nextChar);
      const joinsIdPrefix = (leftLetters.length === 2 || leftLetters.length === 3) && nextChar != null && isDigitChar(nextChar);
      const twoDates = /\s/.test(ch) && looksLikeDate(leftDigits) && looksLikeDate(followingDigitToken(text, next));
      if ((joinsDigits && !twoDates) || joinsIdPrefix) continue;
    }
    starts.push(index);
    normalized += ch;
  }
  return { normalized, starts };
}

const SECRET_PATTERNS = [
  /(?<![A-Z0-9])\+[0-9]{10,15}(?![0-9])/g,
  /(?<![A-Z0-9])[A-Z]{3}[0-9]{7}(?![A-Z0-9])/g,
  /(?<![A-Z0-9])[A-Z]{2}[0-9]{10,14}(?![A-Z0-9])/g,
  /(?<![A-Z0-9])[0-9]{9,18}(?![A-Z0-9])/g,
];

const APPLICATION_NUMBER = /^\d{3}\s*\/\s*\d{4}\s*-\s*\d{2}$/;

/** Replace Aadhaar, EPIC, account, phone, and WB-style IDs after the normalisation above. */
export function redactSensitiveNumbers(text: string): string {
  const { normalized, starts } = normaliseNumbers(text);
  const spans: Array<[number, number]> = [];
  for (const pattern of SECRET_PATTERNS) {
    for (const match of normalized.matchAll(pattern)) {
      const from = match.index ?? 0;
      const to = from + match[0].length;
      const originalFrom = starts[from];
      const originalTo = starts[to - 1] + 1;
      const original = text.slice(originalFrom, originalTo);
      if (APPLICATION_NUMBER.test(original)) continue;
      spans.push([originalFrom, originalTo]);
    }
  }
  if (!spans.length) return text;
  spans.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Array<[number, number]> = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (!last || span[0] > last[1]) merged.push([span[0], span[1]]);
    else last[1] = Math.max(last[1], span[1]);
  }
  let out = text;
  for (let index = merged.length - 1; index >= 0; index -= 1) {
    const [from, to] = merged[index];
    out = `${out.slice(0, from)}[বাদ]${out.slice(to)}`;
  }
  return out;
}

function scrubText(text: string, secrets: string[]): string {
  let out = text;
  for (const secret of secrets) out = out.split(secret).join('[বাদ]');
  return redactSensitiveNumbers(out);
}

export function assertNoSecrets(payload: string, secrets: string[]): void {
  for (const secret of secrets) {
    if (secret && secret.length >= 4 && payload.includes(secret)) {
      throw new Error('Refusing to send a personal number to the model');
    }
  }
  if (redactSensitiveNumbers(payload) !== payload) {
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
