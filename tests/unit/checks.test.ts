import { describe, expect, it } from "vitest";
import {
  checkBuyAfterUpdate, checkFutureBuyDate, checkLargeInvestedNoValue, checkMetalBuyPrice, checkNoPrice,
  checkOwnerNames, dataChecks, differByOneChar,
} from "../../src/money";
import { sampleSnapshot } from "../../src/sheets/fixtureData";

const TODAY = "2026-12-27";
const ids = (hits: { id: string }[]) => hits.map((h) => h.id);

describe("F8a holding with price used 0", () => {
  it("flags the holding with no live quote and no manual price", () => {
    expect(ids(checkNoPrice(sampleSnapshot()))).toEqual(["hol000002"]);
  });
  it("clears once a manual price is set", () => {
    const s = sampleSnapshot();
    s.holdings[1]!.manualPrice = 10;
    expect(checkNoPrice(s)).toEqual([]);
  });
});

describe("F8b buy date later than today", () => {
  it("flags tomorrow, not today", () => {
    const s = sampleSnapshot();
    s.metals[0]!.buyDate = TODAY;
    expect(checkFutureBuyDate(s, TODAY)).toEqual([]);
    s.metals[0]!.buyDate = "2026-12-28";
    s.realEstate[0]!.buyDate = "2027-01-01";
    s.entries[2]!.buyDate = "2030-06-15";
    expect(ids(checkFutureBuyDate(s, TODAY))).toEqual(["ent000003", "met000001", "rea000001"]);
  });
  it("ignores empty buy dates", () => {
    expect(checkFutureBuyDate(sampleSnapshot(), "1990-01-01").map((h) => h.id)).not.toContain("ent000001");
  });
});

describe("F8c buy date later than last updated", () => {
  it("flags only the row where it happens", () => {
    const s = sampleSnapshot();
    expect(checkBuyAfterUpdate(s)).toEqual([]);
    s.realEstate[0]!.buyDate = "2026-12-02";
    expect(ids(checkBuyAfterUpdate(s))).toEqual(["rea000001"]);
    s.realEstate[0]!.buyDate = "2026-12-01";
    expect(checkBuyAfterUpdate(s)).toEqual([]);
  });
});

describe("F8d owner names", () => {
  const withOwners = (...owners: string[]) => {
    const s = sampleSnapshot();
    s.accounts = owners.map((owner, i) => ({ ...s.accounts[0]!, id: `acc00000${i + 1}`, owner }));
    return s;
  };
  it("is quiet for clearly different names and for the same exact name", () => {
    expect(checkOwnerNames(sampleSnapshot())).toEqual([]);
    expect(checkOwnerNames(withOwners("Asha", "Asha"))).toEqual([]);
  });
  it("flags names equal after trimming and lower-casing", () => {
    expect(ids(checkOwnerNames(withOwners("Asha", " asha ")))).toEqual(["acc000002"]);
  });
  it("flags names that differ by exactly 1 character", () => {
    expect(ids(checkOwnerNames(withOwners("Asha", "Ashaa")))).toEqual(["acc000002"]);
    expect(ids(checkOwnerNames(withOwners("Asha", "Asta")))).toEqual(["acc000002"]);
    expect(ids(checkOwnerNames(withOwners("Asha", "Aha")))).toEqual(["acc000002"]);
  });
  it("does not flag names that differ by 2 characters", () => {
    expect(checkOwnerNames(withOwners("Asha", "Usta"))).toEqual([]);
    expect(checkOwnerNames(withOwners("Asha", "Ashaaa"))).toEqual([]);
  });
  it("differByOneChar", () => {
    expect(differByOneChar("abc", "abc")).toBe(false);
    expect(differByOneChar("abc", "abd")).toBe(true);
    expect(differByOneChar("abc", "ab")).toBe(true);
    expect(differByOneChar("abc", "xabc")).toBe(true);
    expect(differByOneChar("abc", "acb")).toBe(false);
    expect(differByOneChar("", "a")).toBe(true);
  });
});

describe("F8e metal buy price far below the rate", () => {
  it("flags below 20% of the rate, not at 20%", () => {
    const s = sampleSnapshot(); // Gold22 rate 9000, weight 10: 20% is 18,000
    s.metals[0]!.buyPrice = 18000;
    expect(checkMetalBuyPrice(s)).toEqual([]);
    s.metals[0]!.buyPrice = 17999.99;
    expect(ids(checkMetalBuyPrice(s))).toEqual(["met000001"]);
  });
  it("ignores a buy price of 0 and a missing rate", () => {
    const s = sampleSnapshot();
    s.metals[0]!.buyPrice = 0;
    expect(checkMetalBuyPrice(s)).toEqual([]);
    s.metals[0]!.buyPrice = 1;
    s.rates.Gold22 = null;
    expect(checkMetalBuyPrice(s)).toEqual([]);
  });
});

describe("F8f large invested amount with no value", () => {
  it("flags above ₹1 crore invested with current value 0, not at exactly ₹1 crore", () => {
    const s = sampleSnapshot();
    Object.assign(s.holdings[1]!, { qty: 1_00_000, avgBuy: 100 }); // exactly 1 crore
    expect(checkLargeInvestedNoValue(s)).toEqual([]);
    s.holdings[1]!.avgBuy = 100.01;
    expect(ids(checkLargeInvestedNoValue(s))).toEqual(["hol000002"]);
    s.holdings[1]!.manualPrice = 1;
    expect(checkLargeInvestedNoValue(s)).toEqual([]);
  });
});

describe("dataChecks", () => {
  it("lists hits in rule order with a tab and row id for the link", () => {
    const s = sampleSnapshot();
    s.metals[0]!.buyDate = "2026-12-28";
    const hits = dataChecks(s, TODAY);
    expect(hits.map((h) => h.rule)).toEqual(["F8a", "F8b", "F8c"]);
    expect(hits.every((h) => h.tabKey && h.id && h.message)).toBe(true);
  });
});
