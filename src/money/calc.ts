// F1 to F7 from the specification (C6). Pure functions: same input, same output.

import type { Account, Holding, Metal, Rates, RealEstate, Snapshot, SummaryLine } from "./types";

/** Round to 2 decimals (paise), half away from zero. */
export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return (Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-7)) / 100;
}

const num = (n: number | null | undefined): number => (typeof n === "number" && Number.isFinite(n) ? n : 0);

export type PriceSource = "Live" | "Manual";

export interface HoldingCalc {
  priceUsed: number;
  priceSource: PriceSource;
  invested: number;
  currentValue: number;
  pnl: number;
  pnlPct: number;
}

/**
 * F1. Price used = Live quote x (USDINR if Currency is USD, else 1) when Live quote is a number;
 * otherwise Manual price. A USD quote with no USDINR rate cannot be converted, so it is "no live price".
 */
export function priceUsed(h: Holding, usdInr: number | null): { priceUsed: number; priceSource: PriceSource } {
  const live = h.liveQuote;
  if (typeof live === "number" && Number.isFinite(live)) {
    if (h.currency !== "USD") return { priceUsed: live, priceSource: "Live" };
    if (typeof usdInr === "number" && Number.isFinite(usdInr)) {
      return { priceUsed: round2(live * usdInr), priceSource: "Live" };
    }
  }
  return { priceUsed: num(h.manualPrice), priceSource: "Manual" };
}

/** F2. */
export function holdingCalc(h: Holding, usdInr: number | null): HoldingCalc {
  const price = priceUsed(h, usdInr);
  const invested = round2(num(h.qty) * num(h.avgBuy));
  const currentValue = round2(num(h.qty) * price.priceUsed);
  const pnl = round2(currentValue - invested);
  return { ...price, invested, currentValue, pnl, pnlPct: invested === 0 ? 0 : pnl / invested };
}

export interface AccountCalc {
  mfGain: number;
  mfGainPct: number;
}

export function accountCalc(a: Account): AccountCalc {
  const mfGain = round2(num(a.mfCurrentValue) - num(a.mfInvested));
  return { mfGain, mfGainPct: num(a.mfInvested) === 0 ? 0 : mfGain / a.mfInvested };
}

export interface MetalCalc {
  /** null when the Rates tab has no rate for this metal and carat. */
  rate: number | null;
  estimatedValue: number;
  gain: number;
}

/** F3. Metal rate = Silver rate when Metal is Silver, else the rate for key "Gold" + Carat. */
export function metalRate(m: Metal, rates: Rates): number | null {
  const key = m.metal === "Silver" ? "Silver" : `Gold${m.carat ?? ""}`;
  const rate = (rates as Record<string, number | null | undefined>)[key];
  return typeof rate === "number" && Number.isFinite(rate) ? rate : null;
}

export function metalCalc(m: Metal, rates: Rates): MetalCalc {
  const rate = metalRate(m, rates);
  const estimatedValue = round2(num(m.weight) * num(rate) * (1 - num(m.reduction)));
  return { rate, estimatedValue, gain: round2(estimatedValue - num(m.buyPrice)) };
}

export interface RealEstateCalc {
  gain: number;
  gainPct: number;
}

export function realEstateCalc(r: RealEstate): RealEstateCalc {
  const gain = round2(num(r.currentValue) - num(r.buyPrice));
  return { gain, gainPct: num(r.buyPrice) === 0 ? 0 : gain / r.buyPrice };
}

/** The lines of F4 to F7, in the order they are shown. */
export const TOTAL_LINES = [
  { key: "stocksCurrentValue", label: "Stocks current value" },
  { key: "mfCurrentValue", label: "MF current value" },
  { key: "cashReserved", label: "Cash reserved" },
  { key: "bankBalances", label: "Bank balances" },
  { key: "metalsEstimatedValue", label: "Metals estimated value" },
  { key: "realEstateCurrentValue", label: "Real estate current value" },
  { key: "assetsHeldToday", label: "Assets held today" },
  { key: "projections", label: "Projections" },
  { key: "assetsWithProjections", label: "Assets with projections" },
  { key: "bankLoans", label: "Bank loans" },
  { key: "personalBorrowing", label: "Personal borrowing" },
  { key: "liabilities", label: "Liabilities" },
  { key: "netWorthToday", label: "Net worth today" },
  { key: "netWorthWithProjections", label: "Net worth with projections" },
] as const;

export type TotalKey = (typeof TOTAL_LINES)[number]["key"];
export type Totals = Record<TotalKey, number>;

const sum = (values: number[]): number => round2(values.reduce((a, b) => a + num(b), 0));

/** F4 to F7. */
export function totals(s: Snapshot): Totals {
  const usdInr = s.rates.USDINR;
  const stocksCurrentValue = sum(s.holdings.map((h) => holdingCalc(h, usdInr).currentValue));
  const mfCurrentValue = sum(s.accounts.map((a) => a.mfCurrentValue));
  const cashReserved = sum(s.accounts.map((a) => a.cashReserved));
  const bankBalances = sum(
    s.entries.filter((e) => e.category === "Savings & Bank Accounts").map((e) => e.currentValue),
  );
  const projections = sum(s.entries.filter((e) => e.category === "Future Projections").map((e) => e.currentValue));
  const bankLoans = sum(s.entries.filter((e) => e.type === "liability").map((e) => e.currentValue));
  const personalBorrowing = sum(s.personalLoans.map((p) => num(p.taken) - num(p.given)));
  const metalsEstimatedValue = sum(s.metals.map((m) => metalCalc(m, s.rates).estimatedValue));
  const realEstateCurrentValue = sum(s.realEstate.map((r) => r.currentValue));

  const assetsHeldToday = round2(
    stocksCurrentValue + mfCurrentValue + cashReserved + bankBalances + metalsEstimatedValue + realEstateCurrentValue,
  );
  const liabilities = round2(bankLoans + personalBorrowing);
  return {
    stocksCurrentValue,
    mfCurrentValue,
    cashReserved,
    bankBalances,
    metalsEstimatedValue,
    realEstateCurrentValue,
    assetsHeldToday,
    projections,
    assetsWithProjections: round2(assetsHeldToday + projections),
    bankLoans,
    personalBorrowing,
    liabilities,
    netWorthToday: round2(assetsHeldToday - liabilities),
    netWorthWithProjections: round2(assetsHeldToday + projections - liabilities),
  };
}

/** Labels compare equal when they match after lower-casing and dropping "(₹)", punctuation and extra spaces. */
export function normaliseLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/\(₹\)|₹/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export interface SummaryWarning {
  key: TotalKey;
  label: string;
  kind: "mismatch" | "missing";
  app: number;
  /** null when the line is not in the Summary tab. */
  sheet: number | null;
}

/** R6. Lists every total that differs from the Summary tab by more than ₹1, or that the tab does not have. */
export function compareSummary(app: Totals, summary: SummaryLine[] | null): SummaryWarning[] {
  const byLabel = new Map<string, number | null>();
  for (const line of summary ?? []) byLabel.set(normaliseLabel(line.label), line.amount);
  const warnings: SummaryWarning[] = [];
  for (const { key, label } of TOTAL_LINES) {
    const sheet = byLabel.get(normaliseLabel(label));
    if (typeof sheet !== "number" || !Number.isFinite(sheet)) {
      warnings.push({ key, label, kind: "missing", app: app[key], sheet: null });
    } else if (Math.abs(sheet - app[key]) > 1) {
      warnings.push({ key, label, kind: "mismatch", app: app[key], sheet });
    }
  }
  return warnings;
}
