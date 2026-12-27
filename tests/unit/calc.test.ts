import { describe, expect, it } from "vitest";
import {
  compareSummary, holdingCalc, metalCalc, priceUsed, round2, totals,
  type Holding, type Metal, type Rates, type Snapshot,
} from "../../src/money";
import { sampleSnapshot, summaryFor } from "../../src/sheets/fixtureData";

const rates: Rates = { Gold24: 9800, Gold22: 9000, Gold20: 8200, Gold18: 7400, Silver: 120, USDINR: 90 };
const holding = (over: Partial<Holding> = {}): Holding => ({
  id: "hol00000x", accountId: "acc000001", script: "X", label: "", status: "Active", qty: 1, avgBuy: 1,
  manualPrice: 0, priceSymbol: "", currency: "INR", liveQuote: null, dayGain: 0, plannedAmount: 0,
  lastUpdated: "2026-12-01", ...over,
});
const metal = (over: Partial<Metal> = {}): Metal => ({
  id: "met00000x", metal: "Gold", item: "Ring", carat: 22, buyDate: "", weight: 1, reduction: 0, buyPrice: 0,
  lastUpdated: "2026-12-01", ...over,
});
const empty = (): Snapshot => ({
  rates, accounts: [], holdings: [], entries: [], personalLoans: [], metals: [], realEstate: [],
  propertyHistory: [], summary: null,
});

describe("round2", () => {
  it("rounds half away from zero at the paise", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(-1.005)).toBe(-1.01);
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(Number.NaN)).toBe(0);
  });
});

describe("F1 price used", () => {
  it("uses the live quote for INR", () => {
    expect(priceUsed(holding({ liveQuote: 120, manualPrice: 110 }), 90)).toEqual({ priceUsed: 120, priceSource: "Live" });
  });
  it("multiplies a USD live quote by USDINR", () => {
    expect(priceUsed(holding({ liveQuote: 10.5, currency: "USD" }), 90)).toEqual({ priceUsed: 945, priceSource: "Live" });
  });
  it("falls back to the manual price when there is no live quote", () => {
    expect(priceUsed(holding({ liveQuote: null, manualPrice: 55.25 }), 90)).toEqual({ priceUsed: 55.25, priceSource: "Manual" });
  });
  it("does not convert the manual price for USD holdings", () => {
    expect(priceUsed(holding({ liveQuote: null, manualPrice: 800, currency: "USD" }), 90).priceUsed).toBe(800);
  });
  it("treats a USD quote with no USDINR rate as no live price", () => {
    expect(priceUsed(holding({ liveQuote: 10, manualPrice: 7, currency: "USD" }), null)).toEqual({ priceUsed: 7, priceSource: "Manual" });
  });
  it("keeps a live quote of 0 as a live price of 0", () => {
    expect(priceUsed(holding({ liveQuote: 0, manualPrice: 5 }), 90)).toEqual({ priceUsed: 0, priceSource: "Live" });
  });
  it("ignores a non-finite live quote", () => {
    expect(priceUsed(holding({ liveQuote: Number.NaN, manualPrice: 5 }), 90).priceSource).toBe("Manual");
  });
});

describe("F2 holdings", () => {
  it("P&L % is 0 when invested is 0", () => {
    const c = holdingCalc(holding({ qty: 10, avgBuy: 0, liveQuote: 50 }), 90);
    expect(c).toMatchObject({ invested: 0, currentValue: 500, pnl: 500, pnlPct: 0 });
  });
  it("keeps 2-decimal amounts exact", () => {
    const c = holdingCalc(holding({ qty: 3, avgBuy: 33.33, liveQuote: 33.34 }), 90);
    expect(c).toMatchObject({ invested: 99.99, currentValue: 100.02, pnl: 0.03 });
  });
  it("handles amounts above ₹10 crore", () => {
    const c = holdingCalc(holding({ qty: 1_00_000, avgBuy: 1234.56, liveQuote: 2345.67 }), 90);
    expect(c).toMatchObject({ invested: 12_34_56_000, currentValue: 23_45_67_000, pnl: 11_11_11_000 });
  });
  it("handles fractional quantity", () => {
    expect(holdingCalc(holding({ qty: 0.5, avgBuy: 101.01, liveQuote: 101.01 }), 90).invested).toBe(50.51);
  });
});

describe("F3 metals", () => {
  it("uses the Silver rate for silver, whatever the carat", () => {
    expect(metalCalc(metal({ metal: "Silver", carat: null, weight: 100 }), rates)).toMatchObject({ rate: 120, estimatedValue: 12000 });
  });
  it("uses Gold + carat for gold", () => {
    expect(metalCalc(metal({ carat: 18, weight: 2 }), rates).estimatedValue).toBe(14800);
    expect(metalCalc(metal({ carat: 24, weight: 2 }), rates).estimatedValue).toBe(19600);
  });
  it("applies Reduction % as a fraction", () => {
    expect(metalCalc(metal({ weight: 10, reduction: 0.05, buyPrice: 60000 }), rates)).toEqual({ rate: 9000, estimatedValue: 85500, gain: 25500 });
  });
  it("reports a missing rate as null, not a guessed number", () => {
    expect(metalCalc(metal({ carat: 14, weight: 5 }), rates)).toMatchObject({ rate: null, estimatedValue: 0 });
    expect(metalCalc(metal(), { ...rates, Gold22: null }).rate).toBeNull();
  });
});

describe("F4 to F7 totals", () => {
  it("is all zero for an empty Sheet", () => {
    expect(Object.values(totals(empty())).every((v) => v === 0)).toBe(true);
  });
  it("F4: bank loans are every liability, whatever the category", () => {
    const s = empty();
    const base = { buyDate: "", buyPrice: 0, notes: "", entryDate: "", lastUpdated: "" };
    s.entries = [
      { ...base, id: "a", category: "Loans & Borrowings", name: "L1", type: "liability", currentValue: 100.5 },
      { ...base, id: "b", category: "Savings & Bank Accounts", name: "Overdraft", type: "liability", currentValue: 50 },
      { ...base, id: "c", category: "Loans & Borrowings", name: "Lent out", type: "asset", currentValue: 9 },
    ];
    const t = totals(s);
    expect(t.bankLoans).toBe(150.5);
    expect(t.bankBalances).toBe(50);
  });
  it("F5: personal borrowing can be negative when more was given than taken", () => {
    const s = empty();
    s.personalLoans = [{ id: "p", type: "Lending", relation: "", person: "P", comment: "", taken: 0, given: 2500.75, lastUpdated: "" }];
    const t = totals(s);
    expect(t.personalBorrowing).toBe(-2500.75);
    expect(t.netWorthToday).toBe(2500.75);
  });
  it("F7: projections are added only to the second net worth figure", () => {
    const t = totals(sampleSnapshot());
    expect(t.netWorthWithProjections - t.netWorthToday).toBe(t.projections);
  });
  it("sums many 2-decimal amounts without drift", () => {
    const s = empty();
    s.realEstate = Array.from({ length: 1000 }, (_, i) => ({
      id: `r${i}`, type: "Plot", property: "P", buyDate: "", buyPrice: 0, currentValue: 0.1, notes: "", lastUpdated: "",
    }));
    expect(totals(s).realEstateCurrentValue).toBe(100);
  });
});

describe("R6 summary comparison", () => {
  const s = sampleSnapshot();
  const app = totals(s);
  it("has no warning when the Summary tab agrees", () => {
    expect(compareSummary(app, summaryFor(s))).toEqual([]);
  });
  it("names the line when a Summary value is doctored by more than ₹1", () => {
    const doctored = summaryFor(s).map((l) => (l.label === "Bank loans" ? { ...l, amount: l.amount! + 1.01 } : l));
    expect(compareSummary(app, doctored)).toEqual([
      { key: "bankLoans", label: "Bank loans", kind: "mismatch", app: 400000, sheet: 400001.01 },
    ]);
  });
  it("tolerates a difference of exactly ₹1", () => {
    const off = summaryFor(s).map((l) => (l.label === "Bank loans" ? { ...l, amount: l.amount! + 1 } : l));
    expect(compareSummary(app, off)).toEqual([]);
  });
  it("matches labels whatever their case, spacing or (₹) suffix", () => {
    const relabelled = summaryFor(s).map((l) => ({ ...l, label: `  ${l.label.toUpperCase()} (₹) ` }));
    expect(compareSummary(app, relabelled)).toEqual([]);
  });
  it("reports every line as missing when the Summary tab is missing", () => {
    const w = compareSummary(app, null);
    expect(w).toHaveLength(14);
    expect(w.every((x) => x.kind === "missing" && x.sheet === null)).toBe(true);
  });
  it("reports a text amount as missing", () => {
    const broken = summaryFor(s).map((l) => (l.label === "Liabilities" ? { ...l, amount: null } : l));
    expect(compareSummary(app, broken).map((w) => [w.key, w.kind])).toEqual([["liabilities", "missing"]]);
  });
});
