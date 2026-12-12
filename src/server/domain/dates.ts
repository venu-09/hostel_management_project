/**
 * Date-only helpers. Calendar dates (stay start, due dates, billing periods) are
 * stored as Postgres DATE and represented in JS as UTC midnight, so no timezone
 * shift can move a date to the previous/next day. "Today" is evaluated in IST.
 */

const DAY_MS = 86_400_000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const PERIOD_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

export const BUSINESS_TIMEZONE = "Asia/Kolkata";

/** Parses "YYYY-MM-DD" into a UTC-midnight Date. Returns null for impossible dates. */
export function parseDateOnly(value: string): Date | null {
  const match = DATE_PATTERN.exec(value);
  if (!match) return null;
  const [, y, m, d] = match.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return date;
}

export function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Today's calendar date in the business timezone, as UTC midnight. */
export function todayDateOnly(now: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return parseDateOnly(parts)!;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/** Whole days from `from` to `to` (to − from). */
export function diffDays(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / DAY_MS);
}

export function maxDate(a: Date, b: Date): Date {
  return a.getTime() >= b.getTime() ? a : b;
}

export function minDate(a: Date, b: Date): Date {
  return a.getTime() <= b.getTime() ? a : b;
}

export function isValidPeriod(period: string): boolean {
  return PERIOD_PATTERN.test(period);
}

/** First and last calendar day (inclusive) of a "YYYY-MM" billing period. */
export function periodBounds(period: string): { start: Date; end: Date; days: number } {
  const match = PERIOD_PATTERN.exec(period);
  if (!match) throw new Error(`Invalid billing period: ${period}`);
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const start = new Date(Date.UTC(year, month, 1));
  const end = new Date(Date.UTC(year, month + 1, 0));
  return { start, end, days: end.getUTCDate() };
}

export function periodOf(date: Date): string {
  return toDateKey(date).slice(0, 7);
}

export function shiftPeriod(period: string, months: number): string {
  const { start } = periodBounds(period);
  return periodOf(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 1)));
}

/** Due date of a period: the property's due day, clamped to the month length. */
export function dueDateForPeriod(period: string, dueDay: number): Date {
  const { start, days } = periodBounds(period);
  return addDays(start, Math.min(Math.max(dueDay, 1), days) - 1);
}

const displayFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const displayDateTime = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: BUSINESS_TIMEZONE,
});
const periodFormat = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

/** "5 Dec 2026" for date-only values. */
export function formatDate(date: Date | null | undefined): string {
  return date ? displayFormat.format(date) : "—";
}

/** "5 Dec 2026, 3:04 pm" in IST for timestamps. */
export function formatDateTime(date: Date | null | undefined): string {
  return date ? displayDateTime.format(date) : "—";
}

/** "December 2026" for a "YYYY-MM" period. */
export function formatPeriod(period: string): string {
  return periodFormat.format(periodBounds(period).start);
}
