// Google store tests against a fake Sheets API: header-based mapping, N4 write rules, S3, S4 and retries.
// The real Sheet is NOT exercised here; that is the owner's D3 check.
import { beforeEach, describe, expect, it } from "vitest";
import { isoToSerial, type Snapshot } from "../../src/money";
import { createAdapter, createGoogleStore, sampleSnapshot } from "../../src/sheets";
import { columnLetter, liveQuoteFormula } from "../../src/sheets/convert";
import { clearTokenCache } from "../../src/sheets/googleAuth";
import { BRIDGE_SECRET, BRIDGE_URL, CALC, FakeGoogle, SERVICE_ACCOUNT_JSON } from "./fakeGoogle";
import { adapterFor, TODAY, valuesOf } from "./helpers";

// Every test runs twice: through the service account, and through the bridge script inside the Sheet.
describe.each(["service account", "bridge"] as const)("Sheet access by %s", (route) => {
  const SHEET = "test-sheet";
  const storeFor = (google: FakeGoogle) =>
    route === "bridge"
      ? createGoogleStore({ bridge: { url: BRIDGE_URL, secret: BRIDGE_SECRET }, fetch: google.fetch })
      : createGoogleStore({ serviceAccountJson: SERVICE_ACCOUNT_JSON, sheetId: SHEET, fetch: google.fetch });
  const setup = (options?: ConstructorParameters<typeof FakeGoogle>[0]) => {
    const google = new FakeGoogle(options);
    return { google, adapter: adapterFor(storeFor(google)) };
  };
  /** The fake Summary tab has a title line with no amount; the fixture has only the 14 amount lines. */
  const amountsOnly = (data: Snapshot): Snapshot => ({ ...data, summary: data.summary!.filter((l) => l.amount !== null) });
  const calcCells = (google: FakeGoogle) =>
    google.sheets.flatMap((s) => s.grid.flat()).filter((c) => c === CALC).length;

  beforeEach(() => clearTokenCache());

  describe("reading", () => {
    it("maps every tab of the sample Sheet to the same data as the fixture", async () => {
      const { adapter } = setup();
      const data = await adapter.readAll();
      expect(data.summary![0]).toEqual({ label: "Summary", amount: null });
      expect(amountsOnly(data)).toEqual(sampleSnapshot());
    });
    it("finds columns by header text, not by position", async () => {
      const { adapter } = setup({ reverseColumns: true });
      expect(amountsOnly(await adapter.readAll())).toEqual(sampleSnapshot());
    });
    it("ignores case and extra spaces in header text", async () => {
      const { google, adapter } = setup();
      const headers = google.sheet("Holdings").grid[0]!;
      headers[headers.indexOf("Avg buy (₹)")] = "  avg  BUY (₹) ";
      expect((await adapter.readAll()).holdings[0]!.avgBuy).toBe(100);
    });
    it("reads all tabs in one batch call and signs in once per token lifetime", async () => {
      const { google, adapter } = setup();
      await adapter.readAll();
      await adapter.readAll();
      expect(google.reads).toHaveLength(2);
      expect(google.calls).toHaveLength(2);
      expect(google.tokenCalls).toBe(route === "bridge" ? 0 : 1);
    });
    it("a Live quote that is empty, text or an error means no live price", async () => {
      const { google, adapter } = setup();
      const grid = google.sheet("Holdings").grid;
      const col = grid[0]!.indexOf("Live quote");
      for (const value of ["", "#N/A", "Loading...", "#REF!"]) {
        grid[1]![col] = value;
        expect((await adapter.readAll()).holdings[0]!.liveQuote).toBeNull();
      }
    });
    it("skips rows without an ID and reads text dates written as YYYY-MM-DD", async () => {
      const { google, adapter } = setup();
      const grid = google.sheet("Metals").grid;
      grid[1]![grid[0]!.indexOf("Buy date")] = "2022-03-31";
      grid.push(["", "Gold", "Total", 22, "", 99, 0, 0, CALC, CALC, CALC, ""]);
      const data = await adapter.readAll();
      expect(data.metals).toHaveLength(1);
      expect(data.metals[0]!.buyDate).toBe("2022-03-31");
    });
    it("N10: a missing Summary tab does not stop the app", async () => {
      const { google, adapter } = setup();
      google.sheets = google.sheets.filter((s) => s.title !== "Summary");
      const data = await adapter.readAll();
      expect(data.summary).toBeNull();
      expect(data.holdings).toHaveLength(2);
    });
    it("names the tab and column when a needed column is missing", async () => {
      const { google, adapter } = setup();
      const headers = google.sheet("Metals").grid[0]!;
      headers[headers.indexOf("Weight (g)")] = "Grams";
      await expect(adapter.readAll()).rejects.toMatchObject({
        status: 502, code: "sheet_changed", message: 'The Sheet tab "Metals" has no column "Weight (g)". Check the header row in the Sheet.',
      });
    });
    it("explains a Sheet that is not shared or not found", async () => {
      const { google, adapter } = setup();
      google.failNext = [403];
      await expect(adapter.readAll()).rejects.toMatchObject({ code: "sheet_forbidden" });
      google.failNext = [404];
      await expect(adapter.readAll()).rejects.toMatchObject({ code: "sheet_not_found" });
    });
    it.skipIf(route === "bridge")("refuses to start without a Sheet ID or with a broken key", async () => {
      expect(() => createGoogleStore({ serviceAccountJson: SERVICE_ACCOUNT_JSON, sheetId: "" })).toThrow(/SHEET_ID/);
      const google = new FakeGoogle();
      const broken = createGoogleStore({ serviceAccountJson: "{not json", sheetId: SHEET, fetch: google.fetch });
      await expect(broken.readAll()).rejects.toMatchObject({ code: "not_configured" });
    });
  });

  describe("writing (N4) and S3", () => {
    for (const reverseColumns of [false, true]) {
      it(`update writes only the row's own writable cells (columns ${reverseColumns ? "reversed" : "in C5 order"})`, async () => {
        const { google, adapter } = setup({ reverseColumns });
        const loaded = (await adapter.readAll()).holdings[0]!;
        const calcBefore = calcCells(google);
        const data = await adapter.update("holdings", loaded.id, loaded, { ...valuesOf(loaded), qty: 25, label: "=SUM(A1:A9)" });
        expect(google.violations).toEqual([]);
        expect(calcCells(google)).toBe(calcBefore);
        expect(google.cell("Holdings", loaded.id, "Qty")).toBe(25);
        expect(google.cell("Holdings", loaded.id, "Last updated")).toBe(isoToSerial(TODAY));
        expect(google.cell("Holdings", loaded.id, "Live quote")).toBe(120);
        expect(data.holdings[0]).toMatchObject({ qty: 25, label: "=SUM(A1:A9)", lastUpdated: TODAY, liveQuote: 120 });
        // the other row is untouched
        expect(data.holdings[1]).toEqual(sampleSnapshot().holdings[1]);
      });
    }
    it("S4: text starting with = + - or @ is sent as a string value, never as a formula", async () => {
      const { google, adapter } = setup();
      const texts = ["=1+1", "+91 12345", "-5", "@name", "<script>alert(1)</script>"];
      for (const [i, text] of texts.entries()) {
        await adapter.create("personal-loans", { id: `per0000t${i}`, person: text, type: "", relation: "", taken: 0, given: 0, comment: text });
        expect(google.cell("Personal Loans", `per0000t${i}`, "Person")).toBe(text);
      }
      expect(google.formulas).toEqual([]);
      const sent = JSON.stringify(google.writes.map((w) => w.body));
      expect(sent).not.toContain("formulaValue");
      expect(sent).toContain('"stringValue":"=1+1"');
      expect(google.violations).toEqual([]);
    });
    it("stores dates as serial numbers and numbers as numbers; an empty date clears the cell", async () => {
      const { google, adapter } = setup();
      const loaded = (await adapter.readAll()).realEstate[0]!;
      await adapter.update("real-estate", loaded.id, loaded, { ...valuesOf(loaded), buyDate: "2024-02-29", currentValue: 1234567.89 });
      expect(google.cell("Real Estate", loaded.id, "Buy date")).toBe(45351);
      expect(google.cell("Real Estate", loaded.id, "Current value (₹)")).toBe(1234567.89);
      const again = (await adapter.readAll()).realEstate[0]!;
      await adapter.update("real-estate", loaded.id, again, { ...valuesOf(again), buyDate: "" });
      expect(google.cell("Real Estate", loaded.id, "Buy date")).toBe("");
    });
    it("create puts the row after the last record, with the ID and the format of the row above", async () => {
      const { google, adapter } = setup();
      const data = await adapter.create("metals", { id: "met0000zz", metal: "Silver", item: "Coin", carat: null, weight: 50, reduction: 0, buyPrice: 5000, buyDate: "2025-01-10" });
      const grid = google.sheet("Metals").grid;
      expect(grid[2]![0]).toBe("met0000zz");
      expect(google.cell("Metals", "met0000zz", "Carat")).toBe("");
      expect(google.cell("Metals", "met0000zz", "Last updated")).toBe(isoToSerial(TODAY));
      expect(google.formats).toEqual(["Metals:PASTE_FORMAT"]);
      expect(google.violations).toEqual([]);
      expect(data.metals.map((m) => m.id)).toEqual(["met000001", "met0000zz"]);
    });
    for (const reverseColumns of [false, true]) {
      it(`a new holding gets the Live quote formula pointing at its own Price symbol cell (columns ${reverseColumns ? "reversed" : "in C5 order"})`, async () => {
        const { google, adapter } = setup({ reverseColumns });
        await adapter.create("holdings", {
          id: "hol0000zz", accountId: "acc000001", script: "CCC", label: "", status: "", qty: 1, avgBuy: 1, manualPrice: 1,
          priceSymbol: "NSE:CCC", currency: "INR", dayGain: 0, plannedAmount: 0,
        });
        const headers = google.sheet("Holdings").grid[0]!;
        const symbol = `${columnLetter(headers.indexOf("Price symbol"))}4`;
        expect(google.formulas).toEqual([
          { sheet: "Holdings", row: 3, col: headers.indexOf("Live quote"), formula: `=IF(${symbol}="","",IFERROR(GOOGLEFINANCE(${symbol},"price"),""))` },
        ]);
        expect(google.violations).toEqual([]);
      });
    }
    it("the formula matches N4 exactly when Price symbol is column Q", () => {
      expect(liveQuoteFormula(16, 7)).toBe('=IF(Q7="","",IFERROR(GOOGLEFINANCE(Q7,"price"),""))');
      expect([columnLetter(0), columnLetter(25), columnLetter(26), columnLetter(701), columnLetter(702)]).toEqual(["A", "Z", "AA", "ZZ", "AAA"]);
    });
    it("adds a sheet row when the grid is full", async () => {
      const { google, adapter } = setup({ spareRows: 0 });
      const before = google.sheet("Accounts").rowCount;
      await adapter.create("accounts", { id: "acc0000zz", owner: "Asha", account: "New", type: "MF", cashReserved: 0, mfInvested: 0, mfCurrentValue: 0, mfDayGain: 0 });
      expect(google.sheet("Accounts").rowCount).toBe(before + 1);
      expect(google.violations).toEqual([]);
    });
    it("sets date formats itself when the tab has no row to copy from", async () => {
      const empty: Snapshot = { ...sampleSnapshot(), metals: [] };
      const { google, adapter } = setup({ snapshot: empty });
      await adapter.create("metals", { id: "met0000zz", metal: "Gold", item: "Ring", carat: 22, weight: 5, reduction: 0, buyPrice: 0, buyDate: "2025-01-10" });
      expect(google.formats.sort()).toEqual(["Metals:Buy date:DATE", "Metals:Last updated:DATE"]);
      expect(google.sheet("Metals").grid[1]![0]).toBe("met0000zz");
    });
    it("refuses to add a row when the row below the last record is not empty", async () => {
      const { google, adapter } = setup();
      google.sheet("Metals").grid.push(["", "", "TOTAL"]);
      await expect(adapter.create("metals", { id: "met0000zz", metal: "Gold", item: "Ring", carat: 22, weight: 5, reduction: 0, buyPrice: 0, buyDate: "" }))
        .rejects.toMatchObject({ status: 409, code: "sheet_layout" });
      expect(google.writes).toEqual([]);
    });
    it("delete removes the whole sheet row, found by ID", async () => {
      const { google, adapter } = setup();
      const loaded = (await adapter.readAll()).entries[1]!;
      const data = await adapter.remove("entries", loaded.id, loaded, false);
      expect(google.sheet("Bank Loans Projections").grid.map((r) => r[0])).toEqual(["ID", "ent000001", "ent000003"]);
      expect(data.entries.map((e) => e.id)).toEqual(["ent000001", "ent000003"]);
      expect(google.writes[0]!.body!.requests).toEqual([{ deleteDimension: { range: { sheetId: 102, dimension: "ROWS", startIndex: 2, endIndex: 3 } } }]);
    });
    it("deleting a property deletes its history rows in the same request, bottom-up", async () => {
      const withHistory = sampleSnapshot();
      withHistory.propertyHistory.push({ id: "phi000002", propertyId: "rea000001", date: "2024-01-15", value: 950000 }, { id: "phi000003", propertyId: "rea0000xx", date: "2024-01-15", value: 1 });
      const { google, adapter } = setup({ snapshot: withHistory });
      const loaded = (await adapter.readAll()).realEstate[0]!;
      await expect(adapter.remove("real-estate", loaded.id, loaded, false)).rejects.toMatchObject({ code: "confirm_cascade" });
      const data = await adapter.remove("real-estate", loaded.id, loaded, true);
      expect(data.realEstate).toEqual([]);
      expect(data.propertyHistory.map((p) => p.id)).toEqual(["phi000003"]);
      expect(google.writes).toHaveLength(1);
      const history = google.writes[0]!.body!.requests!.map((r) => r.deleteDimension!.range as { sheetId: number; startIndex: number }).filter((r) => r.sheetId === 106);
      expect(history.map((r) => r.startIndex)).toEqual([2, 1]);
    });
    it("a rate edit writes one cell; USDINR and the Summary tab are never written", async () => {
      const { google, adapter } = setup();
      const data = await adapter.setRate("Silver", 120, 125.5);
      expect(data.rates.Silver).toBe(125.5);
      expect(google.cell("Rates", "Silver", "Rate (₹ per gram)")).toBe(125.5);
      await expect(adapter.setRate("USDINR", 90, 91)).rejects.toMatchObject({ status: 403 });
      await expect(adapter.create("summary", {})).rejects.toMatchObject({ status: 403 });
      expect(google.cell("Rates", "USDINR", "Rate (₹ per gram)")).toBe(90);
      expect(google.writes).toHaveLength(1);
      expect(google.violations).toEqual([]);
    });
    it("S5: refuses when the Sheet row changed after the browser loaded it", async () => {
      const { google, adapter } = setup();
      const loaded = (await adapter.readAll()).entries[0]!;
      const grid = google.sheet("Bank Loans Projections").grid;
      grid[1]![grid[0]!.indexOf("Current value (₹)")] = 999;
      await expect(adapter.update("entries", loaded.id, loaded, { ...valuesOf(loaded), currentValue: 800 }))
        .rejects.toMatchObject({ status: 409, message: "Changed by someone else. Reload and try again." });
      expect(google.writes).toEqual([]);
    });
    it("refuses to write when two rows share the ID", async () => {
      const { google, adapter } = setup();
      const grid = google.sheet("Metals").grid;
      grid.push([...grid[1]!]);
      const loaded = (await adapter.readAll()).metals[0]!;
      await expect(adapter.update("metals", loaded.id, loaded, { ...valuesOf(loaded), weight: 12 })).rejects.toMatchObject({ code: "duplicate_id" });
      expect(google.writes).toEqual([]);
    });
  });

  describe("retries on 429 and 5xx (N4)", () => {
    const withSleeps = (google: FakeGoogle) => {
      const sleeps: number[] = [];
      const adapter = createAdapter(storeFor(google), { today: () => TODAY, sleep: async (ms) => void sleeps.push(ms) });
      return { adapter, sleeps };
    };
    it("waits 1 s, 2 s, 4 s and then succeeds", async () => {
      const google = new FakeGoogle();
      const { adapter, sleeps } = withSleeps(google);
      google.failNext = [429, 500, 503];
      expect((await adapter.readAll()).holdings).toHaveLength(2);
      expect(sleeps).toEqual([1000, 2000, 4000]);
    });
    it("gives up after the third wait with a clear message", async () => {
      const google = new FakeGoogle();
      const { adapter, sleeps } = withSleeps(google);
      google.failNext = [429, 429, 429, 429];
      await expect(adapter.readAll()).rejects.toMatchObject({
        status: 503, message: "Google Sheets is not responding. Nothing you typed is lost. Wait a minute and try again.",
      });
      expect(sleeps).toEqual([1000, 2000, 4000]);
    });
    it("does not retry other errors", async () => {
      const google = new FakeGoogle();
      const { adapter, sleeps } = withSleeps(google);
      google.failNext = [403];
      await expect(adapter.readAll()).rejects.toMatchObject({ code: "sheet_forbidden" });
      expect(sleeps).toEqual([]);
    });
    it("a delete whose reply was lost is not repeated on another row", async () => {
      const google = new FakeGoogle();
      const { adapter } = withSleeps(google);
      const loaded = (await adapter.readAll()).entries[0]!;
      google.failAfterWrite = 503;
      const data = await adapter.remove("entries", loaded.id, loaded, false);
      expect(data.entries.map((e) => e.id)).toEqual(["ent000002", "ent000003"]);
      expect(google.writes).toHaveLength(1);
    });
    it("an update whose reply was lost is seen as done on the retry", async () => {
      const google = new FakeGoogle();
      const { adapter } = withSleeps(google);
      const loaded = (await adapter.readAll()).entries[0]!;
      google.failAfterWrite = 500;
      const data = await adapter.update("entries", loaded.id, loaded, { ...valuesOf(loaded), currentValue: 750 });
      expect(data.entries[0]!.currentValue).toBe(750);
      expect(google.writes).toHaveLength(1);
    });
    it("a create whose reply was lost does not make a duplicate", async () => {
      const google = new FakeGoogle();
      const { adapter } = withSleeps(google);
      google.failAfterWrite = 502;
      const data = await adapter.create("metals", { id: "met0000zz", metal: "Gold", item: "Ring", carat: 22, weight: 5, reduction: 0, buyPrice: 0, buyDate: "" });
      expect(data.metals.filter((m) => m.id === "met0000zz")).toHaveLength(1);
      expect(google.writes).toHaveLength(1);
    });
  });
});

describe("bridge script route", () => {
  const bridgeStore = (google: FakeGoogle, secret = BRIDGE_SECRET, url = BRIDGE_URL) =>
    adapterFor(createGoogleStore({ bridge: { url, secret }, fetch: google.fetch }));
  it("needs no Google Cloud key and asks for no token", async () => {
    const google = new FakeGoogle();
    const data = await bridgeStore(google).readAll();
    expect(data.holdings).toHaveLength(2);
    expect(google.tokenCalls).toBe(0);
    expect(google.bridgeCalls).toBeGreaterThan(0);
  });
  it("is used when both routes are configured", async () => {
    const google = new FakeGoogle();
    const store = createGoogleStore({
      bridge: { url: BRIDGE_URL, secret: BRIDGE_SECRET }, serviceAccountJson: SERVICE_ACCOUNT_JSON, sheetId: "test-sheet", fetch: google.fetch,
    });
    await adapterFor(store).readAll();
    expect(google.tokenCalls).toBe(0);
  });
  it("explains a wrong password", async () => {
    const google = new FakeGoogle();
    await expect(bridgeStore(google, "x".repeat(40)).readAll()).rejects.toMatchObject({ code: "sheet_forbidden", message: expect.stringContaining("BRIDGE_SECRET") });
    expect(google.calls).toEqual([]);
  });
  it("explains an address that answers with a web page", async () => {
    const google = new FakeGoogle();
    google.bridgeBroken = true;
    await expect(bridgeStore(google).readAll()).rejects.toMatchObject({ code: "bridge_unreachable" });
  });
  it("refuses to start with a short password or an address that is not an Apps Script web app", () => {
    const google = new FakeGoogle();
    expect(() => createGoogleStore({ bridge: { url: BRIDGE_URL, secret: "short" }, fetch: google.fetch })).toThrow(/BRIDGE_SECRET/);
    for (const url of ["https://example.org/exec", "http://script.google.com/macros/s/abc/exec", "https://script.google.com/macros/s/abc/dev", ""]) {
      expect(() => createGoogleStore({ bridge: { url, secret: BRIDGE_SECRET }, fetch: google.fetch })).toThrow(/BRIDGE_URL/);
    }
  });
  it("sends the password in the body, never in the address", async () => {
    const google = new FakeGoogle();
    const seen: string[] = [];
    const spy: typeof fetch = (input, init) => {
      seen.push(String(input));
      return google.fetch(input, init);
    };
    await adapterFor(createGoogleStore({ bridge: { url: BRIDGE_URL, secret: BRIDGE_SECRET }, fetch: spy })).readAll();
    expect(seen.every((u) => u === BRIDGE_URL)).toBe(true);
  });
});
