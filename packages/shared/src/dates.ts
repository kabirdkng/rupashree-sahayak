/** Date helpers. All scheme dates are calendar dates in Asia/Kolkata, with no time-of-day. */

export function todayISO(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True only for a real calendar date in `YYYY-MM-DD`, year 1900-2100. */
export function isRealISODate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const year = Number(value.slice(0, 4));
  if (year < 1900 || year > 2100) return false;
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const utc = new Date(Date.UTC(year, month - 1, day));
  return utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day;
}

export function parseISODate(value: string): number {
  const day = value.slice(0, 10);
  if (!isRealISODate(day)) throw new Error(`Bad date: ${value}`);
  return Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
}

export function formatISODate(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}

export function addDaysISO(value: string, days: number): string {
  return formatISODate(parseISODate(value) + days * 86_400_000);
}

/** Whole days from `from` until `to`. Positive when `to` is later. */
export function daysBetween(from: string, to: string): number {
  return Math.round((parseISODate(to) - parseISODate(from)) / 86_400_000);
}

/** Completed years on `on`. The birthday itself counts as the new age. */
export function ageOn(dob: string, on: string): number {
  const birth = dob.slice(0, 10);
  const day = on.slice(0, 10);
  let age = Number(day.slice(0, 4)) - Number(birth.slice(0, 4));
  const birthdayThisYear = `${day.slice(0, 4)}-${birth.slice(5, 10)}`;
  if (day < birthdayThisYear) age -= 1;
  return age;
}

export function financialYear(isoDate: string): string {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const start = month >= 4 ? year : year - 1;
  return `${start}-${String(start + 1).slice(2)}`;
}

export const PAYMENT_LEAD_DAYS = 5;
export const WINDOW_MIN_DAYS = 30;
export const WINDOW_MAX_DAYS = 60;
export const INCOME_LIMIT = 150_000;
export const GRANT_AMOUNT = 25_000;

export function paymentDeadline(marriageDate: string): string {
  return addDaysISO(marriageDate, -PAYMENT_LEAD_DAYS);
}

export function daysUntilPayment(marriageDate: string, today = todayISO()): number {
  return daysBetween(today, paymentDeadline(marriageDate));
}
