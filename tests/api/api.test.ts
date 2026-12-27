// API tests on the fixture adapter: S3, S4, S5, S6, R3 and the N4 write rules.
import { describe, expect, it } from "vitest";
import { holdingCalc, totals } from "../../src/money";
import { fixtureApp, TODAY, valuesOf } from "./helpers";

const newHolding = (over: Record<string, unknown> = {}) => ({
  id: "hol0000zz", accountId: "acc000001", script: "CCC", label: "", status: "Active", qty: 2, avgBuy: 50,
  manualPrice: 60, priceSymbol: "", currency: "INR", dayGain: 0, plannedAmount: 0, ...over,
});

describe("GET /api/data", () => {
  it("returns every tab in one reply, with today's date", async () => {
    const { api } = fixtureApp();
    const { status, body } = await api("GET", "/api/data");
    expect(status).toBe(200);
    expect(body.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Object.keys(body.data!).sort()).toEqual(
      ["accounts", "entries", "holdings", "metals", "personalLoans", "propertyHistory", "rates", "realEstate", "summary"],
    );
  });
});

describe("R3: after a save the reply holds the recalculated numbers", () => {
  it("create: totals and the Summary tab include the new row", async () => {
    const { api } = fixtureApp();
    const { status, body } = await api("POST", "/api/holdings", { values: newHolding() });
    expect(status).toBe(201);
    const row = body.data!.holdings.find((h) => h.id === "hol0000zz")!;
    expect(row.lastUpdated).toBe(TODAY);
    expect(holdingCalc(row, body.data!.rates.USDINR)).toMatchObject({ invested: 100, currentValue: 120, pnl: 20 });
    expect(totals(body.data!).netWorthToday).toBe(689700 + 120);
    expect(body.data!.summary!.find((l) => l.label === "Net worth today")!.amount).toBe(689820);
  });
  it("update: a changed rate changes the metal value and net worth", async () => {
    const { api } = fixtureApp();
    const { status, body } = await api("PUT", "/api/rates/Gold22", { expected: 9000, rate: 10000 });
    expect(status).toBe(200);
    expect(totals(body.data!).metalsEstimatedValue).toBe(95000);
    expect(body.data!.summary!.find((l) => l.label === "Metals estimated value")!.amount).toBe(95000);
  });
  it("update: sets Last updated to today and keeps the Sheet's live quote", async () => {
    const { api, store } = fixtureApp();
    const loaded = (await api("GET", "/api/data")).body.data!.holdings[0]!;
    const { status, body } = await api("PUT", `/api/holdings/${loaded.id}`, { expected: loaded, values: { ...valuesOf(loaded), qty: 20 } });
    expect(status).toBe(200);
    expect(body.data!.holdings[0]).toMatchObject({ qty: 20, lastUpdated: TODAY, liveQuote: 120 });
    expect(store.data.holdings[0]!.qty).toBe(20);
  });
  it("delete removes the row", async () => {
    const { api } = fixtureApp();
    const loaded = (await api("GET", "/api/data")).body.data!.metals[0]!;
    const { status, body } = await api("DELETE", `/api/metals/${loaded.id}`, { expected: loaded });
    expect(status).toBe(200);
    expect(body.data!.metals).toEqual([]);
    expect(totals(body.data!).metalsEstimatedValue).toBe(0);
  });
});

describe("S3: calc columns, the Summary tab and USDINR are never written", () => {
  it("refuses a calc column in the values", async () => {
    const { api, store } = fixtureApp();
    for (const calc of ["invested", "currentValue", "pnl", "pnlPct", "priceUsed", "priceSource", "liveQuote", "account", "owner", "lastUpdated"]) {
      const { status, body } = await api("POST", "/api/holdings", { values: { ...newHolding(), [calc]: 1 } });
      expect([calc, status]).toEqual([calc, 400]);
      expect(body.error!.fields![calc]).toBe("This field cannot be changed from the app.");
    }
    expect(store.data.holdings).toHaveLength(2);
  });
  it("refuses calc columns of the other tabs", async () => {
    const { api } = fixtureApp();
    const cases: [string, Record<string, unknown>, string][] = [
      ["accounts", { id: "acc0000zz", owner: "A", account: "B", type: "MF", cashReserved: 0, mfInvested: 0, mfCurrentValue: 0, mfDayGain: 0 }, "mfGain"],
      ["personal-loans", { id: "per0000zz", person: "P", type: "", relation: "", taken: 0, given: 0, comment: "" }, "takenLessGiven"],
      ["metals", { id: "met0000zz", metal: "Silver", item: "Coin", carat: null, weight: 1, reduction: 0, buyPrice: 0, buyDate: "" }, "estimatedValue"],
      ["real-estate", { id: "rea0000zz", type: "Plot", property: "P", buyDate: "", buyPrice: 0, currentValue: 0, notes: "" }, "gain"],
    ];
    for (const [tab, values, calc] of cases) {
      expect((await api("POST", `/api/${tab}`, { values: { ...values, [calc]: 5 } })).status).toBe(400);
      expect((await api("POST", `/api/${tab}`, { values })).status).toBe(201);
    }
  });
  it("refuses any write to the Summary tab", async () => {
    const { api, adapter } = fixtureApp();
    expect((await api("POST", "/api/summary", { values: { id: "sum000001" } })).status).toBe(403);
    expect((await api("PUT", "/api/summary/sum000001", { expected: {}, values: {} })).status).toBe(403);
    expect((await api("DELETE", "/api/summary/sum000001", { expected: {} })).status).toBe(403);
    await expect(adapter.create("Summary", {})).rejects.toMatchObject({ status: 403 });
  });
  it("refuses to write USDINR, and to add or delete rates", async () => {
    const { api, adapter, store } = fixtureApp();
    const reply = await api("PUT", "/api/rates/USDINR", { expected: 90, rate: 95 });
    expect(reply.status).toBe(403);
    expect(reply.body.error!.message).toContain("USDINR is a formula");
    await expect(adapter.setRate("USDINR", 90, 95)).rejects.toMatchObject({ status: 403 });
    expect(store.data.rates.USDINR).toBe(90);
    expect((await api("POST", "/api/rates", { values: {} })).status).toBe(403);
    expect((await api("DELETE", "/api/rates/Gold22", { expected: 9000 })).status).toBe(405);
    expect((await api("PUT", "/api/rates/Platinum", { expected: 1, rate: 2 })).status).toBe(404);
  });
});

describe("S4: typed text is stored and returned as text", () => {
  it("keeps formula-like text and a script tag exactly as typed", async () => {
    const { api, store } = fixtureApp();
    const texts = ["=SUM(A1:A9)", "+91 12345", "-10%", "@mention", "<script>alert(1)</script>", '=HYPERLINK("http://x","y")'];
    for (const [i, text] of texts.entries()) {
      const id = `per0000t${i}`;
      const { status, body } = await api("POST", "/api/personal-loans", {
        values: { id, person: text, type: text, relation: "", taken: 0, given: 0, comment: text },
      });
      expect(status).toBe(201);
      const row = body.data!.personalLoans.find((p) => p.id === id)!;
      expect([row.person, row.type, row.comment]).toEqual([text, text, text]);
      expect(typeof store.data.personalLoans.find((p) => p.id === id)!.person).toBe("string");
    }
  });
  it("refuses text where a number is needed, so text never lands in a number cell", async () => {
    const { api } = fixtureApp();
    const { status, body } = await api("POST", "/api/holdings", { values: newHolding({ qty: "=1+1", avgBuy: "100" }) });
    expect(status).toBe(400);
    expect(Object.keys(body.error!.fields!)).toEqual(["qty", "avgBuy"]);
  });
});

describe("S5: an edit never overwrites someone else's newer edit", () => {
  it("refuses an update when the row changed between load and save", async () => {
    const { api, store } = fixtureApp();
    const loaded = (await api("GET", "/api/data")).body.data!.entries[0]!;
    store.data.entries[0]!.currentValue = 999; // someone edits the Sheet
    const { status, body } = await api("PUT", `/api/entries/${loaded.id}`, { expected: loaded, values: { ...valuesOf(loaded), currentValue: 800 } });
    expect(status).toBe(409);
    expect(body.error!.message).toBe("Changed by someone else. Reload and try again.");
    expect(store.data.entries[0]!.currentValue).toBe(999);
  });
  it("refuses when only Last updated changed", async () => {
    const { api, store } = fixtureApp();
    const loaded = (await api("GET", "/api/data")).body.data!.entries[0]!;
    store.data.entries[0]!.lastUpdated = "2026-12-20";
    const { status } = await api("PUT", `/api/entries/${loaded.id}`, { expected: loaded, values: { ...valuesOf(loaded), currentValue: 800 } });
    expect(status).toBe(409);
  });
  it("refuses a delete when the row changed", async () => {
    const { api, store } = fixtureApp();
    const loaded = (await api("GET", "/api/data")).body.data!.metals[0]!;
    store.data.metals[0]!.weight = 11;
    expect((await api("DELETE", `/api/metals/${loaded.id}`, { expected: loaded })).status).toBe(409);
    expect(store.data.metals).toHaveLength(1);
  });
  it("refuses a rate change when the rate changed", async () => {
    const { api, store } = fixtureApp();
    store.data.rates.Silver = 130;
    expect((await api("PUT", "/api/rates/Silver", { expected: 120, rate: 125 })).status).toBe(409);
    expect(store.data.rates.Silver).toBe(130);
  });
  it("refuses a save with no loaded row", async () => {
    const { api } = fixtureApp();
    const loaded = (await api("GET", "/api/data")).body.data!.entries[0]!;
    expect((await api("PUT", `/api/entries/${loaded.id}`, { values: { ...valuesOf(loaded), currentValue: 1 } })).status).toBe(409);
  });
  it("says so when the row is gone", async () => {
    const { api, store } = fixtureApp();
    const loaded = (await api("GET", "/api/data")).body.data!.metals[0]!;
    store.data.metals.length = 0;
    expect((await api("PUT", `/api/metals/${loaded.id}`, { expected: loaded, values: { ...valuesOf(loaded), weight: 12 } })).status).toBe(404);
    expect((await api("DELETE", `/api/metals/${loaded.id}`, { expected: loaded })).status).toBe(404);
  });
});

describe("S6: every write is validated on the server", () => {
  const bad: [string, Record<string, unknown>, string][] = [
    ["ID with capitals", { id: "HOL0000zz" }, "id"],
    ["ID too short", { id: "hol1" }, "id"],
    ["ID starting with a digit", { id: "1ol0000zz" }, "id"],
    ["missing required text", { script: "  " }, "script"],
    ["text above 200 characters", { label: "x".repeat(201) }, "label"],
    ["quantity 0", { qty: 0 }, "qty"],
    ["negative quantity", { qty: -1 }, "qty"],
    ["negative amount", { avgBuy: -0.01 }, "avgBuy"],
    ["amount above the maximum", { avgBuy: 99_99_99_99_999.01 }, "avgBuy"],
    ["amount with 3 decimals", { manualPrice: 1.234 }, "manualPrice"],
    ["amount that is not a number", { plannedAmount: null }, "plannedAmount"],
    ["infinite amount as text", { plannedAmount: "Infinity" }, "plannedAmount"],
    ["currency outside the list", { currency: "EUR" }, "currency"],
    ["account that does not exist", { accountId: "acc0000no" }, "accountId"],
    ["missing field", { status: undefined }, "status"],
  ];
  for (const [name, over, field] of bad) {
    it(`holdings: rejects ${name}`, async () => {
      const { api, store } = fixtureApp();
      const { status, body } = await api("POST", "/api/holdings", { values: newHolding(over) });
      expect(status).toBe(400);
      expect(Object.keys(body.error!.fields!)).toEqual([field]);
      expect(store.data.holdings).toHaveLength(2);
    });
  }
  it("accepts the limits themselves", async () => {
    const { api } = fixtureApp();
    const values = newHolding({ avgBuy: 99_99_99_99_999, manualPrice: 0, label: "x".repeat(200), qty: 0.001, dayGain: -500.25 });
    expect((await api("POST", "/api/holdings", { values })).status).toBe(201);
  });

  const entry = (over: Record<string, unknown>) => ({
    id: "ent0000zz", category: "Savings & Bank Accounts", name: "N", type: "asset", currentValue: 1, buyPrice: 0,
    buyDate: "", entryDate: "", notes: "", ...over,
  });
  it("fixed lists: Category and Entry Type", async () => {
    const { api } = fixtureApp();
    expect((await api("POST", "/api/entries", { values: entry({ category: "Crypto" }) })).body.error!.fields).toHaveProperty("category");
    expect((await api("POST", "/api/entries", { values: entry({ type: "Asset" }) })).body.error!.fields).toHaveProperty("type");
  });
  it("dates: from 1990-01-01 to today (Asia/Kolkata), real dates only", async () => {
    const { api } = fixtureApp();
    for (const buyDate of ["1989-12-31", "2026-12-28", "2026-02-29", "27/12/2026", 46383]) {
      const { status, body } = await api("POST", "/api/entries", { values: entry({ buyDate }) });
      expect([buyDate, status]).toEqual([buyDate, 400]);
      expect(body.error!.fields).toHaveProperty("buyDate");
    }
    expect((await api("POST", "/api/entries", { values: entry({ buyDate: "1990-01-01", entryDate: TODAY }) })).status).toBe(201);
    expect((await api("POST", "/api/entries", { values: entry({ id: "ent0000zy", buyDate: "2024-02-29" }) })).status).toBe(201);
  });
  it("notes: up to 1,000 characters", async () => {
    const { api } = fixtureApp();
    expect((await api("POST", "/api/entries", { values: entry({ notes: "n".repeat(1001) }) })).status).toBe(400);
    expect((await api("POST", "/api/entries", { values: entry({ notes: "n".repeat(1000) }) })).status).toBe(201);
  });
  const metal = (over: Record<string, unknown>) => ({
    id: "met0000zz", metal: "Gold", item: "Ring", carat: 22, weight: 5, reduction: 0, buyPrice: 0, buyDate: "", ...over,
  });
  it("metals: Metal, Carat, Weight and Reduction %", async () => {
    const { api } = fixtureApp();
    const cases: [Record<string, unknown>, string][] = [
      [{ metal: "Platinum" }, "metal"], [{ carat: 21 }, "carat"], [{ carat: null }, "carat"], [{ weight: 0 }, "weight"],
      [{ reduction: 1.01 }, "reduction"], [{ reduction: -0.1 }, "reduction"], [{ reduction: 5 }, "reduction"],
    ];
    for (const [over, field] of cases) {
      const { status, body } = await api("POST", "/api/metals", { values: metal(over) });
      expect([field, status]).toEqual([field, 400]);
      expect(body.error!.fields).toHaveProperty(field);
    }
    expect((await api("POST", "/api/metals", { values: metal({ metal: "Silver", carat: null, reduction: 1 }) })).status).toBe(201);
  });
  it("accounts and real estate: Account Type and Property Type", async () => {
    const { api } = fixtureApp();
    const account = { id: "acc0000zz", owner: "A", account: "B", type: "Savings", cashReserved: 0, mfInvested: 0, mfCurrentValue: 0, mfDayGain: 0 };
    expect((await api("POST", "/api/accounts", { values: account })).body.error!.fields).toHaveProperty("type");
    const property = { id: "rea0000zz", type: "Villa", property: "P", buyDate: "", buyPrice: 0, currentValue: 0, notes: "" };
    expect((await api("POST", "/api/real-estate", { values: property })).body.error!.fields).toHaveProperty("type");
  });
  it("rates: amount rules", async () => {
    const { api } = fixtureApp();
    for (const rate of [-1, 0, 1.234, "9000", null, 1e12]) {
      expect([rate, (await api("PUT", "/api/rates/Gold24", { expected: 9800, rate })).status]).toEqual([rate, 400]);
    }
  });
  it("body: at most 10 KB, and it must be a JSON object", async () => {
    const { api } = fixtureApp();
    const big = await api("POST", "/api/entries", { values: entry({ notes: "n".repeat(11_000) }) });
    expect(big.status).toBe(413);
    expect((await api("POST", "/api/entries", "{not json")).status).toBe(400);
    expect((await api("POST", "/api/entries", "[1,2]")).status).toBe(400);
    expect((await api("POST", "/api/entries", { values: "text" })).status).toBe(400);
  });
  it("update validates too, and the ID in the address must match the body", async () => {
    const { api } = fixtureApp();
    const loaded = (await api("GET", "/api/data")).body.data!.metals[0]!;
    expect((await api("PUT", `/api/metals/${loaded.id}`, { expected: loaded, values: { ...valuesOf(loaded), weight: -5 } })).status).toBe(400);
    expect((await api("PUT", "/api/metals/met0000zz", { expected: loaded, values: valuesOf(loaded) })).status).toBe(400);
  });
  it("writes must come from the app: header, origin and content type", async () => {
    const { api } = fixtureApp();
    expect((await api("POST", "/api/entries", { values: entry({}) }, { "X-Requested-With": "" })).status).toBe(403);
    expect((await api("POST", "/api/entries", { values: entry({}) }, { Origin: "https://evil.test" })).status).toBe(403);
    expect((await api("POST", "/api/entries", { values: entry({}) }, { "Content-Type": "text/plain" })).status).toBe(415);
    expect((await api("POST", "/api/entries", { values: entry({}) }, { Origin: "https://app.test" })).status).toBe(201);
  });
  it("unknown tabs and methods", async () => {
    const { api } = fixtureApp();
    expect((await api("POST", "/api/nothing", { values: {} })).status).toBe(404);
    expect((await api("POST", "/api/data", {})).status).toBe(405);
    expect((await api("GET", "/api/holdings")).status).toBe(405);
    expect((await api("GET", "/api/a/b/c")).status).toBe(404);
  });
});

describe("N4 write rules", () => {
  it("a retried create with the same values succeeds without a duplicate", async () => {
    const { api, store } = fixtureApp();
    expect((await api("POST", "/api/holdings", { values: newHolding() })).status).toBe(201);
    expect((await api("POST", "/api/holdings", { values: newHolding() })).status).toBe(201);
    expect(store.data.holdings.filter((h) => h.id === "hol0000zz")).toHaveLength(1);
  });
  it("a create with a used ID and different values is refused", async () => {
    const { api } = fixtureApp();
    await api("POST", "/api/holdings", { values: newHolding() });
    expect((await api("POST", "/api/holdings", { values: newHolding({ qty: 3 }) })).status).toBe(409);
  });
  it("deleting an account that still has holdings is refused", async () => {
    const { api, store } = fixtureApp();
    const data = (await api("GET", "/api/data")).body.data!;
    const reply = await api("DELETE", "/api/accounts/acc000001", { expected: data.accounts[0] });
    expect(reply.status).toBe(409);
    expect(reply.body.error!.message).toBe("This account still has 2 holdings. Move or delete them first.");
    expect(store.data.accounts).toHaveLength(2);
    expect((await api("DELETE", "/api/accounts/acc000002", { expected: data.accounts[1] })).status).toBe(200);
  });
  it("deleting a property needs one confirmation, then deletes its history rows too", async () => {
    const { api, store } = fixtureApp();
    const property = (await api("GET", "/api/data")).body.data!.realEstate[0]!;
    const first = await api("DELETE", `/api/real-estate/${property.id}`, { expected: property });
    expect([first.status, first.body.error!.code]).toEqual([409, "confirm_cascade"]);
    expect(store.data.propertyHistory).toHaveLength(1);
    const second = await api("DELETE", `/api/real-estate/${property.id}`, { expected: property, cascade: true });
    expect(second.status).toBe(200);
    expect(second.body.data!.realEstate).toEqual([]);
    expect(second.body.data!.propertyHistory).toEqual([]);
  });
  it("a save with nothing changed succeeds and leaves Last updated alone", async () => {
    const { api } = fixtureApp();
    const loaded = (await api("GET", "/api/data")).body.data!.metals[0]!;
    const { status, body } = await api("PUT", `/api/metals/${loaded.id}`, { expected: loaded, values: valuesOf(loaded) });
    expect(status).toBe(200);
    expect(body.data!.metals[0]!.lastUpdated).toBe("2026-12-01");
  });
});
