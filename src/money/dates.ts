// Date helpers. The only place where Sheet serial numbers and Asia/Kolkata "today" are handled.

import type { IsoDate } from "./types";

const DAY_MS = 86_400_000;
/** Google Sheets day 0 is 30 Dec 1899. */
const SERIAL_EPOCH_MS = Date.UTC(1899, 11, 30);
/** Asia/Kolkata is UTC+05:30 all year (no daylight saving). */
const IST_OFFSET_MS = 5.5 * 3_600_000;

export const MIN_DATE: IsoDate = "1990-01-01";

/** True for a real calendar date written as YYYY-MM-DD (29 Feb only in leap years). */
export function isIsoDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** Today's date in Asia/Kolkata for the given instant. */
export function todayIST(now: Date = new Date()): IsoDate {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Sheet serial number (days since 30 Dec 1899, time of day ignored) to ISO date. */
export function serialToIso(serial: number): IsoDate {
  if (!Number.isFinite(serial)) return "";
  return new Date(SERIAL_EPOCH_MS + Math.floor(serial) * DAY_MS).toISOString().slice(0, 10);
}

/** ISO date to Sheet serial number. Returns null for anything that is not a real date. */
export function isoToSerial(iso: IsoDate): number | null {
  if (!isIsoDate(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return Math.round((Date.UTC(y, m - 1, d) - SERIAL_EPOCH_MS) / DAY_MS);
}

/** True when a is a later date than b. Empty dates are never later or earlier. */
export function isAfter(a: IsoDate, b: IsoDate): boolean {
  return a !== "" && b !== "" && a > b;
}
