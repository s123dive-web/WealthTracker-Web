import { describe, expect, it } from "vitest";
import {
  allocationByClass, holdingsByAccount, holdingsByOwner, loansOutstanding, metalsByItem, pnlByScript, propertyValueHistory, totals,
} from "../../src/money";
import { sampleSnapshot } from "../../src/sheets";

const s = sampleSnapshot();

describe("chart numbers from the fixture (made-up data)", () => {
  it("allocation by asset class adds up to assets held today", () => {
    const slices = allocationByClass(s);
    expect(slices[0]).toEqual({ label: "Real estate", value: 1000000 });
    expect(slices.map((x) => x.label)).toEqual(["Real estate", "Metals", "Mutual funds", "Stocks", "Bank balances", "Cash reserved"]);
    expect(slices.reduce((a, b) => a + b.value, 0)).toBe(totals(s).assetsHeldToday);
  });
  it("loans outstanding adds up to liabilities", () => {
    expect(loansOutstanding(s)).toEqual([{ label: "Home loan", value: 400000 }, { label: "Person X", value: 3000 }]);
    expect(loansOutstanding(s).reduce((a, b) => a + b.value, 0)).toBe(totals(s).liabilities);
  });
  it("leaves out people who owe the family", () => {
    const t = sampleSnapshot();
    t.personalLoans.push({ id: "per000002", type: "", relation: "", person: "Person Z", comment: "", taken: 0, given: 700, lastUpdated: "" });
    expect(loansOutstanding(t).map((x) => x.label)).toEqual(["Home loan", "Person X"]);
  });
  it("P&L by script: no P&L is stated for a holding with no price", () => {
    expect(pnlByScript(s)).toEqual([{ label: "AAA", pnl: 200, invested: 1000 }, { label: "BBB", pnl: null, invested: 1000 }]);
  });
  it("P&L by script adds rows of the same script", () => {
    const t = sampleSnapshot();
    t.holdings.push({ ...t.holdings[0]!, id: "hol000003", qty: 5 });
    expect(pnlByScript(t)[0]).toEqual({ label: "AAA", pnl: 300, invested: 1500 });
  });
  it("holdings by owner and by account", () => {
    expect(holdingsByOwner(s)).toEqual([{ label: "Asha", value: 1200 }]);
    expect(holdingsByAccount(s)).toEqual([{ label: "Broker One (Asha)", value: 1200 }]);
  });
  it("metals by item", () => {
    expect(metalsByItem(s)).toEqual([{ label: "Chain", value: 85500 }]);
  });
  it("property value history: bought, history, current", () => {
    expect(propertyValueHistory(s, "2026-12-27")).toEqual([
      {
        id: "rea000001", property: "Flat One",
        points: [
          { date: "2020-01-15", value: 800000, source: "Bought" },
          { date: "2023-01-15", value: 900000, source: "History" },
          { date: "2026-12-27", value: 1000000, source: "Current value" },
        ],
      },
    ]);
  });
});
