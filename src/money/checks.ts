// F8 data checks. Each rule is a pure function of the snapshot (and today's date).

import { holdingCalc, metalCalc } from "./calc";
import { isAfter } from "./dates";
import type { IsoDate, Snapshot, TabKey } from "./types";

export type RuleId = "F8a" | "F8b" | "F8c" | "F8d" | "F8e" | "F8f";

export interface DataCheckHit {
  rule: RuleId;
  /** Sheet tab name, as in the specification. */
  tab: string;
  tabKey: TabKey;
  id: string;
  message: string;
}

const ONE_CRORE = 1_00_00_000;

/** True when the two strings differ by exactly one inserted, removed or replaced character. */
export function differByOneChar(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  return short.length === long.length ? short.slice(i + 1) === long.slice(i + 1) : short.slice(i) === long.slice(i + 1);
}

function datedRows(s: Snapshot) {
  return [
    ...s.entries.map((r) => ({ tab: "Bank Loans Projections", tabKey: "entries" as const, row: r, name: r.name })),
    ...s.metals.map((r) => ({ tab: "Metals", tabKey: "metals" as const, row: r, name: r.item })),
    ...s.realEstate.map((r) => ({ tab: "Real Estate", tabKey: "realEstate" as const, row: r, name: r.property })),
  ];
}

/** a. Holding with Price used = 0. */
export function checkNoPrice(s: Snapshot): DataCheckHit[] {
  return s.holdings
    .filter((h) => holdingCalc(h, s.rates.USDINR).priceUsed === 0)
    .map((h) => ({
      rule: "F8a", tab: "Holdings", tabKey: "holdings", id: h.id,
      message: `${h.script} has no price. Add a price symbol or a manual price.`,
    }));
}

/** b. Any buy date later than today (Asia/Kolkata). */
export function checkFutureBuyDate(s: Snapshot, today: IsoDate): DataCheckHit[] {
  return datedRows(s)
    .filter(({ row }) => isAfter(row.buyDate, today))
    .map(({ tab, tabKey, row, name }) => ({
      rule: "F8b", tab, tabKey, id: row.id, message: `${name} has a buy date in the future (${row.buyDate}).`,
    }));
}

/** c. Buy date later than Last updated on the same row. */
export function checkBuyAfterUpdate(s: Snapshot): DataCheckHit[] {
  return datedRows(s)
    .filter(({ row }) => isAfter(row.buyDate, row.lastUpdated))
    .map(({ tab, tabKey, row, name }) => ({
      rule: "F8c", tab, tabKey, id: row.id,
      message: `${name} was bought (${row.buyDate}) after it was last updated (${row.lastUpdated}).`,
    }));
}

/** d. Two owner names that are equal after trimming and lower-casing, or differ by exactly 1 character. */
export function checkOwnerNames(s: Snapshot): DataCheckHit[] {
  const firstRow = new Map<string, string>();
  for (const a of s.accounts) if (!firstRow.has(a.owner)) firstRow.set(a.owner, a.id);
  const names = [...firstRow.keys()];
  const hits: DataCheckHit[] = [];
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const [a, b] = [names[i]!, names[j]!];
      const [na, nb] = [a.trim().toLowerCase(), b.trim().toLowerCase()];
      if (na === nb || differByOneChar(na, nb)) {
        hits.push({
          rule: "F8d", tab: "Accounts", tabKey: "accounts", id: firstRow.get(b)!,
          message: `Owner names "${a}" and "${b}" look like the same person. Use one spelling.`,
        });
      }
    }
  }
  return hits;
}

/** e. Metal with Buy price > 0 and Buy price / Weight below 20% of its current rate. */
export function checkMetalBuyPrice(s: Snapshot): DataCheckHit[] {
  return s.metals
    .filter((m) => {
      const { rate } = metalCalc(m, s.rates);
      return rate !== null && m.buyPrice > 0 && m.weight > 0 && m.buyPrice / m.weight < 0.2 * rate;
    })
    .map((m) => ({
      rule: "F8e", tab: "Metals", tabKey: "metals", id: m.id,
      message: `${m.item}: the buy price per gram is below 20% of today's rate. Check the buy price and weight.`,
    }));
}

/** f. Holding where Invested is above ₹1,00,00,000 and Current value is 0. */
export function checkLargeInvestedNoValue(s: Snapshot): DataCheckHit[] {
  return s.holdings
    .filter((h) => {
      const c = holdingCalc(h, s.rates.USDINR);
      return c.invested > ONE_CRORE && c.currentValue === 0;
    })
    .map((h) => ({
      rule: "F8f", tab: "Holdings", tabKey: "holdings", id: h.id,
      message: `${h.script} has more than ₹1 crore invested and a current value of 0.`,
    }));
}

/** All F8 hits, in rule order. */
export function dataChecks(s: Snapshot, today: IsoDate): DataCheckHit[] {
  return [
    ...checkNoPrice(s),
    ...checkFutureBuyDate(s, today),
    ...checkBuyAfterUpdate(s),
    ...checkOwnerNames(s),
    ...checkMetalBuyPrice(s),
    ...checkLargeInvestedNoValue(s),
  ];
}
