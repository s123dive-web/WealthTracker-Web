// An in-memory stand-in for the Google token endpoint and the Sheets API, for adapter tests.
// It is NOT Google: it proves what the app sends and how it reads replies, not how the real Sheet behaves.

import { generateKeyPairSync, createVerify } from "node:crypto";
import { isoToSerial, RATE_KEYS, TABS, TAB_KEYS, type Snapshot, type TabKey } from "../../src/money";
import { sampleSnapshot, summaryFor } from "../../src/sheets/fixtureData";

export type Cell = string | number;

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
// A throwaway key made at test time. Nothing is written to disk.
export const SERVICE_ACCOUNT_JSON = JSON.stringify({
  client_email: ["robot", "test.invalid"].join("@"),
  [["private", "key"].join("_")]: privateKey.export({ type: "pkcs8", format: "pem" }),
});

/** Column order from C5, calc columns included. */
const HEADERS: Record<TabKey, string[]> = {
  accounts: ["ID", "Owner", "Account", "Type", "Cash reserved (₹)", "MF invested (₹)", "MF current value (₹)", "MF gain (₹)", "MF gain %", "MF day gain (₹)", "Last updated"],
  holdings: ["ID", "Account", "Owner", "Script", "Label", "Status", "Qty", "Avg buy (₹)", "Manual price (₹)", "Invested (₹)", "Current value (₹)", "P&L (₹)", "P&L %", "Day gain (₹)", "Planned amount (₹)", "Account ID", "Price symbol", "Currency", "Live quote", "Price used (₹)", "Price source", "Last updated"],
  entries: ["ID", "Category", "Name", "Type", "Buy date", "Current value (₹)", "Buy price (₹)", "Notes", "Entry date", "Last updated"],
  personalLoans: ["ID", "Type", "Relation", "Person", "Comment", "Taken (₹)", "Given (₹)", "Taken less given (₹)", "Last updated"],
  metals: ["ID", "Metal", "Item", "Carat", "Buy date", "Weight (g)", "Reduction %", "Buy price (₹)", "Rate (₹ per g)", "Estimated value (₹)", "Gain (₹)", "Last updated"],
  realEstate: ["ID", "Type", "Property", "Buy date", "Buy price (₹)", "Current value (₹)", "Gain (₹)", "Gain %", "Notes", "Last updated"],
  propertyHistory: ["ID", "Property ID", "Property", "Date", "Value (₹)"],
};
export const CALC = "calc";

function tabGrid(key: TabKey, s: Snapshot, reverseColumns: boolean): Cell[][] {
  const tab = TABS[key];
  const headers = reverseColumns ? [...HEADERS[key]].reverse() : [...HEADERS[key]];
  const rows = (s[key] as unknown as Record<string, unknown>[]).map((row) =>
    headers.map((h): Cell => {
      if (h === "ID") return row.id as string;
      if (h === "Last updated") return isoToSerial(row.lastUpdated as string) ?? "";
      if (h === "Live quote") return (row.liveQuote as number | null) ?? "";
      const def = tab.fields.find((d) => d.header === h);
      if (!def) return CALC;
      const v = row[def.key];
      if (def.kind === "date") return isoToSerial(v as string) ?? "";
      return (v ?? "") as Cell;
    }),
  );
  return [headers, ...rows];
}

interface Sheet {
  title: string;
  sheetId: number;
  rowCount: number;
  grid: Cell[][];
}

export interface Recorded {
  method: string;
  url: string;
  body?: { requests?: Record<string, Record<string, unknown>>[] };
}

/** A made-up bridge address and password, for tests only. */
export const BRIDGE_URL = "https://script.google.com/macros/s/TESTDEPLOYMENTID/exec";
export const BRIDGE_SECRET = "test-bridge-secret-0123456789abcdefghij";

export class FakeGoogle {
  sheets: Sheet[];
  calls: Recorded[] = [];
  tokenCalls = 0;
  /** Writes that must never happen: calc columns, the Summary tab, the USDINR rate. */
  violations: string[] = [];
  formulas: { sheet: string; row: number; col: number; formula: string }[] = [];
  formats: string[] = [];
  /** HTTP statuses to answer the next Sheets calls with, before working normally. */
  failNext: number[] = [];
  /** Apply the next batchUpdate, then answer with this status (a reply lost after the write). */
  failAfterWrite?: number;

  constructor(options: { reverseColumns?: boolean; snapshot?: Snapshot; spareRows?: number } = {}) {
    const s = options.snapshot ?? sampleSnapshot();
    const spare = options.spareRows ?? 5;
    const data = TAB_KEYS.map((key, i) => {
      const grid = tabGrid(key, s, options.reverseColumns ?? false);
      return { title: TABS[key].sheet, sheetId: 100 + i, rowCount: grid.length + spare, grid };
    });
    const rates: Cell[][] = [["Rate key", "Rate (₹ per gram)", "Description"], ...RATE_KEYS.map((k): Cell[] => [k, s.rates[k] ?? "", `${k} rate`])];
    const summary: Cell[][] = [["Summary", ""], ...summaryFor(s).map((l): Cell[] => [l.label, l.amount ?? ""])];
    this.sheets = [
      ...data,
      { title: "Rates", sheetId: 200, rowCount: rates.length + spare, grid: rates },
      { title: "Summary", sheetId: 300, rowCount: summary.length + spare, grid: summary },
    ];
  }

  sheet(title: string): Sheet {
    const found = this.sheets.find((s) => s.title === title);
    if (!found) throw new Error(`no sheet ${title}`);
    return found;
  }

  /** The cell under a header for the row with this ID. */
  cell(title: string, id: string, header: string): Cell | undefined {
    const { grid } = this.sheet(title);
    const row = grid.find((r) => r[grid[0]!.indexOf(title === "Rates" ? "Rate key" : "ID")] === id);
    return row?.[grid[0]!.indexOf(header)];
  }

  get writes(): Recorded[] {
    return this.calls.filter((c) => c.method === "POST");
  }
  get reads(): Recorded[] {
    return this.calls.filter((c) => c.method === "GET" && c.url.includes("values:batchGet"));
  }

  fetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

    if (url === "https://oauth2.googleapis.com/token") {
      this.tokenCalls++;
      const assertion = new URLSearchParams(String(init?.body)).get("assertion") ?? "";
      const [head, payload, signature] = assertion.split(".");
      const valid = createVerify("RSA-SHA256").update(`${head}.${payload}`).verify(publicKey, signature ?? "", "base64url");
      if (!valid) return reply(400, { error: "invalid_grant" });
      return reply(200, { access_token: "test-token", expires_in: 3600 });
    }

    if (url === BRIDGE_URL) return this.bridge(String(init?.body));

    const body = init?.body ? (JSON.parse(String(init.body)) as Recorded["body"]) : undefined;
    this.calls.push({ method, url, body });
    if ((init?.headers as Record<string, string>).Authorization !== "Bearer test-token") return reply(401, {});
    const fail = this.failNext.shift();
    if (fail) return reply(fail, { error: { code: fail } });

    const parsed = new URL(url);
    if (parsed.pathname.endsWith("/values:batchGet")) {
      if (parsed.searchParams.get("valueRenderOption") !== "UNFORMATTED_VALUE" || parsed.searchParams.get("dateTimeRenderOption") !== "SERIAL_NUMBER") {
        return reply(400, { error: "the app must read unformatted values and serial dates" });
      }
      const titles = parsed.searchParams.getAll("ranges").map((r) => r.replace(/^'|'$/g, ""));
      if (titles.some((t) => !this.sheets.some((s) => s.title === t))) return reply(400, { error: "Unable to parse range" });
      return reply(200, { valueRanges: titles.map((t) => ({ values: this.sheet(t).grid })) });
    }
    if (parsed.pathname.endsWith(":batchUpdate")) {
      for (const request of body?.requests ?? []) this.apply(request);
      if (this.failAfterWrite) {
        const status = this.failAfterWrite;
        this.failAfterWrite = undefined;
        return reply(status, {});
      }
      return reply(200, {});
    }
    if (method === "GET") {
      return reply(200, {
        sheets: this.sheets.map((s) => ({ properties: { sheetId: s.sheetId, title: s.title, gridProperties: { rowCount: s.rowCount } } })),
      });
    }
    return reply(404, {});
  };

  /**
   * Stands in for apps-script/Code.gs: checks the password, allows three operations, and passes them to the same
   * fake Sheets API. Like the real script it always answers HTTP 200 and puts the status in the body.
   */
  bridgeCalls = 0;
  /** When set, the bridge address answers with a web page, as Google does for a wrong or closed deployment. */
  bridgeBroken = false;
  private async bridge(raw: string): Promise<Response> {
    this.bridgeCalls++;
    if (this.bridgeBroken) return new Response("<html>Sign in</html>", { status: 200, headers: { "Content-Type": "text/html" } });
    const out = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    const input = JSON.parse(raw) as { secret?: string; op?: string; ranges?: string[]; requests?: Record<string, unknown>[] };
    if (input.secret !== BRIDGE_SECRET) return out({ ok: false, status: 401, message: "not allowed" });
    const auth = { Authorization: "Bearer test-token" };
    const base = "https://sheets.googleapis.com/v4/spreadsheets/bound-sheet";
    let response: Response;
    if (input.op === "read") {
      const query = new URLSearchParams({ valueRenderOption: "UNFORMATTED_VALUE", dateTimeRenderOption: "SERIAL_NUMBER" });
      for (const r of input.ranges ?? []) query.append("ranges", r);
      response = await this.fetch(`${base}/values:batchGet?${query}`, { headers: auth });
    } else if (input.op === "meta") {
      response = await this.fetch(`${base}?fields=x`, { headers: auth });
    } else if (input.op === "write") {
      const allowed = ["updateCells", "deleteDimension", "appendDimension", "copyPaste"];
      const ok = (input.requests ?? []).every((r) => Object.keys(r).length === 1 && allowed.includes(Object.keys(r)[0]!));
      if (!ok || !input.requests?.length) return out({ ok: false, status: 400, message: "write not allowed" });
      response = await this.fetch(`${base}:batchUpdate`, { method: "POST", headers: auth, body: JSON.stringify({ requests: input.requests }) });
    } else {
      return out({ ok: false, status: 400, message: "unknown op" });
    }
    if (response.status !== 200) return out({ ok: false, status: response.status, message: "sheets error" });
    return out({ ok: true, status: 200, result: await response.json() });
  }

  private apply(request: Record<string, Record<string, unknown>>): void {
    const byId = (id: unknown) => this.sheets.find((s) => s.sheetId === id)!;
    if (request.appendDimension) {
      byId(request.appendDimension.sheetId).rowCount += request.appendDimension.length as number;
    } else if (request.copyPaste) {
      this.formats.push(`${byId((request.copyPaste.destination as { sheetId: number }).sheetId).title}:${request.copyPaste.pasteType}`);
    } else if (request.deleteDimension) {
      const r = request.deleteDimension.range as { sheetId: number; startIndex: number; endIndex: number };
      const sheet = byId(r.sheetId);
      if (sheet.title === "Summary") this.violations.push("delete in Summary");
      sheet.grid.splice(r.startIndex, r.endIndex - r.startIndex);
      sheet.rowCount -= r.endIndex - r.startIndex;
    } else if (request.updateCells) {
      const r = request.updateCells.range as { sheetId: number; startRowIndex: number; startColumnIndex: number; endColumnIndex: number };
      const cells = (request.updateCells.rows as { values: Record<string, Record<string, unknown>>[] }[])[0]!.values;
      const sheet = byId(r.sheetId);
      if (sheet.title === "Summary") this.violations.push("write to Summary");
      if (r.startRowIndex >= sheet.rowCount) this.violations.push(`write below the grid in ${sheet.title}`);
      if (r.startRowIndex === 0) this.violations.push(`write to the header row of ${sheet.title}`);
      if (cells.length !== r.endColumnIndex - r.startColumnIndex) this.violations.push("range and values differ in width");
      while (sheet.grid.length <= r.startRowIndex) sheet.grid.push([]);
      const row = sheet.grid[r.startRowIndex]!;
      cells.forEach((cell, i) => {
        const col = r.startColumnIndex + i;
        const header = String(sheet.grid[0]![col]);
        const value = cell.userEnteredValue;
        const tabKey = TAB_KEYS.find((k) => TABS[k].sheet === sheet.title);
        const isFormula = value !== undefined && "formulaValue" in value;
        if (tabKey && TABS[tabKey].calcHeaders.includes(header) && !(header === "Live quote" && isFormula)) {
          this.violations.push(`write to calc column "${header}" in ${sheet.title}`);
        }
        if (isFormula && header !== "Live quote") this.violations.push(`formula written to "${header}"`);
        if (sheet.title === "Rates" && (header !== "Rate (₹ per gram)" || row[0] === "USDINR")) this.violations.push(`write to Rates ${row[0]} ${header}`);
        if (cell.userEnteredFormat) this.formats.push(`${sheet.title}:${header}:${(cell.userEnteredFormat.numberFormat as { type: string }).type}`);
        while (row.length <= col) row.push("");
        if (isFormula) {
          this.formulas.push({ sheet: sheet.title, row: r.startRowIndex, col, formula: value.formulaValue as string });
          row[col] = ""; // GOOGLEFINANCE has not answered
        } else {
          row[col] = value === undefined ? "" : ((value.numberValue ?? value.stringValue) as Cell);
        }
      });
    }
  }
}
