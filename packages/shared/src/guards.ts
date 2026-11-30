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

const ZERO_WIDTH = new Set(['\u200B', '\u200C', '\u200D', '\uFEFF']);

/** Code point of zero for each Unicode decimal-digit block. An unknown Nd still counts as a digit. */
const ND_ZERO = [
  0x0030, 0x0660, 0x06f0, 0x07c0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6,
  0x0c66, 0x0ce6, 0x0d66, 0x0de6, 0x0e50, 0x0ed0, 0x0f20, 0x1040, 0x1090, 0x17e0,
  0x1810, 0x1946, 0x19d0, 0x1a80, 0x1a90, 0x1b50, 0x1bb0, 0x1c40, 0x1c50, 0xa620,
  0xa8d0, 0xa900, 0xa9d0, 0xa9f0, 0xaa50, 0xabf0, 0xff10, 0x104a0, 0x10d30, 0x11066,
  0x110f0, 0x11136, 0x111d0, 0x112f0, 0x11450, 0x114d0, 0x11650, 0x116c0, 0x11730,
  0x118e0, 0x11c50, 0x11d50, 0x16a60, 0x16b50, 0x1e140, 0x1e2f0, 0x1e950,
];

type Normalised = { text: string; start: number[]; end: number[] };

function asciiDigit(char: string): string | null {
  const code = char.codePointAt(0);
  if (code == null) return null;
  for (const zero of ND_ZERO) {
    if (code >= zero && code < zero + 10) return String(code - zero);
  }
  if (/\p{Nd}/u.test(char)) return '0';
  return null;
}

function isLetter(char: string): boolean {
  return /\p{L}/u.test(char);
}

function isAsciiLetter(char: string): boolean {
  return (char >= 'A' && char <= 'Z') || (char >= 'a' && char <= 'z');
}

function isNewline(char: string): boolean {
  return char === '\n' || char === '\r';
}

/** Fold every decimal digit to ASCII and drop zero-width characters. Other characters stay. */
function normalise(text: string): Normalised {
  let normalised = '';
  const start: number[] = [];
  const end: number[] = [];
  for (let index = 0; index < text.length; ) {
    const code = text.codePointAt(index);
    if (code == null) break;
    const char = String.fromCodePoint(code);
    const next = index + char.length;
    if (!ZERO_WIDTH.has(char)) {
      const digit = asciiDigit(char);
      start.push(index);
      end.push(next);
      normalised += digit ?? char;
    }
    index = next;
  }
  return { text: normalised, start, end };
}

function isRealDate(day: number, month: number, year: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isSingleDate(slice: string): boolean {
  const match = /^(\d{2})([-/])(\d{2})\2(\d{4})$/.exec(slice);
  if (!match) return false;
  return isRealDate(Number(match[1]), Number(match[3]), Number(match[4]));
}

/** A date, a pair of dates, or this app's application number. Anything else of 8 digits or more goes. */
function isAllowedRun(slice: string): boolean {
  if (isSingleDate(slice)) return true;
  const pair = /^(\d{2}[-/]\d{2}[-/]\d{4})\s+(\d{2}[-/]\d{2}[-/]\d{4})$/.exec(slice);
  if (pair && isSingleDate(pair[1]) && isSingleDate(pair[2])) return true;
  return /^\d{3}\/\d{4}-\d{2}$/.test(slice);
}

function separatorBetween(text: string, from: number, to: number): boolean {
  for (let index = from; index < to; index += 1) {
    const char = text[index];
    if (isLetter(char) || isNewline(char) || (char >= '0' && char <= '9')) return false;
  }
  return true;
}

/** Maximal runs of digits joined by any number of non-letter, non-newline characters. */
function digitRuns(text: string): Array<{ from: number; to: number; digits: number }> {
  const runs: Array<{ from: number; to: number; digits: number }> = [];
  let index = 0;
  while (index < text.length) {
    if (!(text[index] >= '0' && text[index] <= '9')) {
      index += 1;
      continue;
    }
    const from = index;
    let digits = 0;
    let last = index;
    let cursor = index;
    while (cursor < text.length) {
      const char = text[cursor];
      if (char >= '0' && char <= '9') {
        digits += 1;
        last = cursor;
        cursor += 1;
        continue;
      }
      if (isLetter(char) || isNewline(char)) break;
      let look = cursor + 1;
      while (look < text.length && !(text[look] >= '0' && text[look] <= '9') && !isLetter(text[look]) && !isNewline(text[look])) {
        look += 1;
      }
      if (look < text.length && text[look] >= '0' && text[look] <= '9' && separatorBetween(text, cursor, look)) {
        cursor = look;
        continue;
      }
      break;
    }
    runs.push({ from, to: last + 1, digits });
    index = last + 1;
  }
  return runs;
}

/** Three Latin letters, separators allowed between them, then seven digits. */
function epicRuns(text: string): Array<{ from: number; to: number }> {
  const found: Array<{ from: number; to: number }> = [];
  for (let index = 0; index < text.length; index += 1) {
    if (!isAsciiLetter(text[index]) || (index > 0 && isAsciiLetter(text[index - 1]))) continue;
    let cursor = index;
    let letters = 0;
    while (letters < 3 && cursor < text.length) {
      if (!isAsciiLetter(text[cursor])) break;
      letters += 1;
      cursor += 1;
      if (letters === 3) break;
      let look = cursor;
      while (look < text.length && !isAsciiLetter(text[look]) && !(text[look] >= '0' && text[look] <= '9') && !isNewline(text[look])) {
        look += 1;
      }
      if (look < text.length && isAsciiLetter(text[look]) && separatorBetween(text, cursor, look)) cursor = look;
      else break;
    }
    if (letters !== 3) continue;
    let look = cursor;
    while (look < text.length && !(text[look] >= '0' && text[look] <= '9') && !isLetter(text[look]) && !isNewline(text[look])) {
      look += 1;
    }
    if (look >= text.length || !(text[look] >= '0' && text[look] <= '9')) continue;
    let digits = 0;
    let last = look;
    cursor = look;
    while (digits < 7 && cursor < text.length) {
      if (text[cursor] >= '0' && text[cursor] <= '9') {
        digits += 1;
        last = cursor;
        cursor += 1;
        if (digits === 7) break;
        continue;
      }
      if (isLetter(text[cursor]) || isNewline(text[cursor])) break;
      let next = cursor + 1;
      while (next < text.length && !(text[next] >= '0' && text[next] <= '9') && !isLetter(text[next]) && !isNewline(text[next])) {
        next += 1;
      }
      if (next < text.length && text[next] >= '0' && text[next] <= '9' && separatorBetween(text, cursor, next)) cursor = next;
      else break;
    }
    if (digits === 7) found.push({ from: index, to: last + 1 });
  }
  return found;
}

function toOriginal(span: { from: number; to: number }, map: Normalised): [number, number] {
  return [map.start[span.from], map.end[span.to - 1]];
}

/**
 * Remove long numbers and voter-card numbers.
 * Digits in any script count. Separators between them do not split the number.
 * A real dd-mm-yyyy or dd/mm/yyyy date, a pair of those dates, and an application
 * number (001/2026-27, including Bangla digits) are kept.
 */
export function redactSensitiveNumbers(text: string): string {
  const map = normalise(text);
  const spans: Array<[number, number]> = [];
  for (const run of digitRuns(map.text)) {
    if (run.digits < 8) continue;
    if (isAllowedRun(map.text.slice(run.from, run.to))) continue;
    spans.push(toOriginal(run, map));
  }
  for (const epic of epicRuns(map.text)) spans.push(toOriginal(epic, map));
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
