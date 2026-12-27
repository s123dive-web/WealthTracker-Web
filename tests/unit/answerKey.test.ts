// D2: the fixture produces the answer key in docs/sample-data.json exactly.
import { describe, expect, it } from "vitest";
import { accountCalc, dataChecks, holdingCalc, metalCalc, realEstateCalc, totals } from "../../src/money";
import { answerKey, sampleSnapshot } from "../../src/sheets/fixtureData";

const TODAY = "2026-12-27";
const s = sampleSnapshot();

describe("answer key (made-up sample data)", () => {
  it("F1, F2: holdings", () => {
    const got = Object.fromEntries(s.holdings.map((h) => [h.id, holdingCalc(h, s.rates.USDINR)]));
    expect(got).toEqual(answerKey.holdings);
  });

  it("accounts: MF gain", () => {
    const acc = s.accounts.find((a) => a.id === "acc000002")!;
    expect({ acc000002: accountCalc(acc) }).toEqual(answerKey.accounts);
  });

  it("F3: metals", () => {
    const got = Object.fromEntries(s.metals.map((m) => [m.id, metalCalc(m, s.rates)]));
    expect(got).toEqual(answerKey.metals);
  });

  it("real estate: gain", () => {
    const got = Object.fromEntries(s.realEstate.map((r) => [r.id, realEstateCalc(r)]));
    expect(got).toEqual(answerKey.realEstate);
  });

  it("F4 to F7: summary", () => {
    expect(totals(s)).toEqual(answerKey.summary);
  });

  it("F8: data checks list", () => {
    const got = dataChecks(s, TODAY).map(({ rule, tab, id }) => ({ rule, tab, id }));
    expect(got).toEqual(answerKey.dataChecks);
  });
});
