// The numbers behind each chart of R4. Pure functions, so the charts and their text tables always agree.

import { holdingCalc, metalCalc, totals } from "./calc";
import type { IsoDate, Snapshot } from "./types";

export interface Slice {
  label: string;
  value: number;
}

const ranked = (slices: Slice[]): Slice[] => [...slices].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));

function grouped(pairs: [string, number][]): Slice[] {
  const byLabel = new Map<string, number>();
  for (const [label, value] of pairs) byLabel.set(label, (byLabel.get(label) ?? 0) + value);
  return ranked([...byLabel].map(([label, value]) => ({ label, value: Math.round(value * 100) / 100 })));
}

/** Assets held today by class (the six lines of F6), largest first. */
export function allocationByClass(s: Snapshot): Slice[] {
  const t = totals(s);
  return ranked([
    { label: "Stocks", value: t.stocksCurrentValue },
    { label: "Mutual funds", value: t.mfCurrentValue },
    { label: "Cash reserved", value: t.cashReserved },
    { label: "Bank balances", value: t.bankBalances },
    { label: "Metals", value: t.metalsEstimatedValue },
    { label: "Real estate", value: t.realEstateCurrentValue },
  ]);
}

/** What is owed: each bank loan, and each person the family owes on balance. */
export function loansOutstanding(s: Snapshot): Slice[] {
  return ranked([
    ...s.entries.filter((e) => e.type === "liability").map((e) => ({ label: e.name, value: e.currentValue })),
    ...grouped(s.personalLoans.map((p) => [p.person, p.taken - p.given])).filter((p) => p.value > 0),
  ]);
}

export interface PnlBar {
  label: string;
  /** null when the holding has no price, so no P&L can be stated. */
  pnl: number | null;
  invested: number;
}

/** Holdings P&L by script. Rows of the same script are added together. */
export function pnlByScript(s: Snapshot): PnlBar[] {
  const byScript = new Map<string, PnlBar>();
  for (const h of s.holdings) {
    const c = holdingCalc(h, s.rates.USDINR);
    const bar = byScript.get(h.script) ?? { label: h.script, pnl: 0, invested: 0 };
    bar.invested += c.invested;
    bar.pnl = c.priceUsed === 0 || bar.pnl === null ? null : bar.pnl + c.pnl;
    byScript.set(h.script, bar);
  }
  return [...byScript.values()].sort((a, b) => (b.pnl ?? -Infinity) - (a.pnl ?? -Infinity) || a.label.localeCompare(b.label));
}

function holdingsBy(s: Snapshot, labelOf: (accountId: string) => string): Slice[] {
  return grouped(s.holdings.map((h) => [labelOf(h.accountId), holdingCalc(h, s.rates.USDINR).currentValue]));
}

/** Current value of stock holdings by the owner of their account. */
export function holdingsByOwner(s: Snapshot): Slice[] {
  return holdingsBy(s, (id) => s.accounts.find((a) => a.id === id)?.owner ?? "Account missing");
}

/** Current value of stock holdings by account. */
export function holdingsByAccount(s: Snapshot): Slice[] {
  return holdingsBy(s, (id) => {
    const account = s.accounts.find((a) => a.id === id);
    return account ? `${account.account} (${account.owner})` : "Account missing";
  });
}

/** Estimated value of each metal item, largest first. */
export function metalsByItem(s: Snapshot): Slice[] {
  return ranked(s.metals.map((m) => ({ label: m.item, value: metalCalc(m, s.rates).estimatedValue })));
}

export interface ValuePoint {
  date: IsoDate;
  value: number;
  source: "Bought" | "History" | "Current value";
}
export interface PropertySeries {
  id: string;
  property: string;
  points: ValuePoint[];
}

/** For each property: the buy price, the Property History rows, and the current value as of today. */
export function propertyValueHistory(s: Snapshot, today: IsoDate): PropertySeries[] {
  return s.realEstate.map((r) => {
    const points: ValuePoint[] = [];
    if (r.buyDate && r.buyPrice > 0) points.push({ date: r.buyDate, value: r.buyPrice, source: "Bought" });
    for (const h of s.propertyHistory) {
      if (h.propertyId === r.id && h.date) points.push({ date: h.date, value: h.value, source: "History" });
    }
    points.sort((a, b) => a.date.localeCompare(b.date));
    if (today) points.push({ date: today, value: r.currentValue, source: "Current value" });
    return { id: r.id, property: r.property, points };
  });
}
