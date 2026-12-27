// Display formatting. Amounts are rounded to whole rupees only here, never when stored.

import type { IsoDate } from "./types";

/** 1234567 -> "12,34,567" (Indian digit grouping). */
export function groupIndian(whole: number): string {
  const digits = String(Math.abs(Math.trunc(whole)));
  if (digits.length <= 3) return digits;
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${head},${digits.slice(-3)}`;
}

/** Whole rupees with Indian grouping and a minus sign for negatives: "-₹1,00,000". */
export function formatINR(amount: number): string {
  const rounded = Math.round(Math.abs(amount));
  return `${amount < 0 && rounded !== 0 ? "-" : ""}₹${groupIndian(rounded)}`;
}

/** Card format: "₹6.90 lakh", "₹1.09 crore"; below one lakh it is the full amount. */
export function formatCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_00_00_000) return `${sign}₹${(abs / 1_00_00_000).toFixed(2)} crore`;
  if (abs >= 1_00_000) return `${sign}₹${(abs / 1_00_000).toFixed(2)} lakh`;
  return formatINR(amount);
}

/** 0.2 -> "20.0%", -1 -> "-100.0%". */
export function formatPct(fraction: number): string {
  return `${(fraction * 100).toFixed(1)}%`;
}

/** A number as typed, without rounding: up to 4 decimals, no grouping. */
export function formatPlain(n: number): string {
  return String(Math.round(n * 10_000) / 10_000);
}

/** A rate or price with Indian grouping and up to 4 decimals: 10000 -> "₹10,000", 125.5 -> "₹125.5". */
export function formatRate(n: number): string {
  const [whole = "0", decimals] = formatPlain(Math.abs(n)).split(".");
  return `${n < 0 ? "-" : ""}₹${groupIndian(Number(whole))}${decimals ? `.${decimals}` : ""}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-27" -> "27 Dec 2026". An empty date stays empty. */
export function formatDate(iso: IsoDate): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return "";
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}
