// Google Sheets store. One batch read for all tabs; writes go to named cells found by header and row ID.

import {
  RATES_TAB, SUMMARY_TAB, TAB_KEYS, TABS,
  type RateKey, type RowTypes, type Snapshot, type TabKey,
} from "../money";
import {
  fieldToCell, liveQuoteFormula, parseRates, parseSummary, parseTab,
  type Cell, type CellData, type RatesLayout, type TabLayout,
} from "./convert";
import { getAccessToken } from "./googleAuth";
import { AppError, RetryableError, type RowStore } from "./types";

export interface GoogleConfig {
  /** Route A: a Google Cloud service account that the Sheet is shared with. */
  serviceAccountJson?: string;
  sheetId?: string;
  /**
   * Route B: the bridge script inside the Sheet (apps-script/Code.gs). No Google Cloud account is needed.
   * When both routes are configured, the bridge is used.
   */
  bridge?: { url: string; secret: string };
  /** Injected in tests. */
  fetch?: typeof fetch;
}

const BRIDGE_URL = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

const API = "https://sheets.googleapis.com/v4/spreadsheets";
const range = (sheet: string) => `'${sheet.replace(/'/g, "''")}'`;

interface SheetMeta {
  sheetId: number;
  rowCount: number;
}
type Request = Record<string, unknown>;

export function createGoogleStore(config: GoogleConfig): RowStore {
  const fetchFn = config.fetch ?? fetch;
  const bridge = config.bridge?.url || config.bridge?.secret ? config.bridge : undefined;
  if (bridge) {
    if (!BRIDGE_URL.test(bridge.url) || bridge.secret.length < 32) {
      throw new AppError(500, "not_configured", "The app is not set up correctly. Ask the owner to check the BRIDGE_URL and BRIDGE_SECRET secrets.");
    }
  } else if (!config.sheetId) {
    throw new AppError(500, "not_configured", "The app is not set up correctly. Ask the owner to check the SHEET_ID secret.");
  }
  const base = `${API}/${encodeURIComponent(config.sheetId ?? "")}`;
  // Positions found by the latest readAll. Writes never trust anything older.
  let layouts: Partial<Record<TabKey, TabLayout>> = {};
  let ratesLayout: RatesLayout | undefined;

  type Reply = { status: number; json: unknown };

  /** Shared meaning of a status, whichever route answered. */
  function checked(reply: Reply): Reply {
    const { status } = reply;
    if (status === 429 || status >= 500) throw new RetryableError(`google ${status}`);
    if (status === 401 || status === 403) {
      throw new AppError(
        502, "sheet_forbidden",
        bridge
          ? "The Sheet's bridge script refused the app. Ask the owner to check that BRIDGE_SECRET is the same in Cloudflare and in the script."
          : "The app is not allowed to open the Sheet. Ask the owner to share the Sheet with the service account as Editor.",
      );
    }
    if (status === 404) {
      throw new AppError(502, "sheet_not_found", "The Sheet was not found. Ask the owner to check the SHEET_ID secret.");
    }
    return reply;
  }

  async function restCall(method: "GET" | "POST", url: string, body?: unknown): Promise<Reply> {
    const token = await getAccessToken(config.serviceAccountJson ?? "", fetchFn);
    let response: Response;
    try {
      response = await fetchFn(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new RetryableError("network error");
    }
    return checked({ status: response.status, json: await response.json().catch(() => null) });
  }

  /** One POST to the bridge script. The password travels in the body, never in the address. */
  async function bridgeCall(op: "read" | "meta" | "write", extra: Record<string, unknown> = {}): Promise<Reply> {
    let response: Response;
    try {
      response = await fetchFn(bridge!.url, {
        method: "POST",
        // text/plain keeps Apps Script from treating the body as a form.
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ secret: bridge!.secret, op, ...extra }),
        redirect: "follow",
      });
    } catch {
      throw new RetryableError("network error");
    }
    if (response.status === 429 || response.status >= 500) throw new RetryableError(`bridge ${response.status}`);
    const body = (await response.json().catch(() => null)) as { ok?: boolean; status?: number; result?: unknown } | null;
    if (response.status !== 200 || !body || typeof body.status !== "number") {
      // Google answered with a page instead of the script's reply: wrong address, or the deployment is not open to "Anyone".
      throw new AppError(
        502, "bridge_unreachable",
        "The Sheet's bridge script did not answer. Ask the owner to check BRIDGE_URL and that the script is deployed with access set to Anyone.",
      );
    }
    return checked({ status: body.status, json: body.result ?? null });
  }

  const transport = bridge
    ? {
        read: (sheets: string[]) => bridgeCall("read", { ranges: sheets.map(range) }),
        meta: () => bridgeCall("meta"),
        write: (requests: Request[]) => bridgeCall("write", { requests }),
      }
    : {
        read: (sheets: string[]) => {
          const query = new URLSearchParams({ valueRenderOption: "UNFORMATTED_VALUE", dateTimeRenderOption: "SERIAL_NUMBER" });
          for (const s of sheets) query.append("ranges", range(s));
          return restCall("GET", `${base}/values:batchGet?${query}`);
        },
        meta: () => restCall("GET", `${base}?fields=${encodeURIComponent("sheets.properties(sheetId,title,gridProperties.rowCount)")}`),
        write: (requests: Request[]) => restCall("POST", `${base}:batchUpdate`, { requests }),
      };

  async function batchGet(sheets: string[]): Promise<Cell[][][] | null> {
    const { status, json } = await transport.read(sheets);
    if (status !== 200) return null;
    const ranges = (json as { valueRanges?: { values?: Cell[][] }[] } | null)?.valueRanges ?? [];
    return sheets.map((_, i) => ranges[i]?.values ?? []);
  }

  async function sheetMeta(): Promise<Map<string, SheetMeta>> {
    const { status, json } = await transport.meta();
    if (status !== 200) throw new AppError(502, "sheet_unreadable", "The Sheet could not be read. Try again.");
    const meta = new Map<string, SheetMeta>();
    type Props = { properties?: { sheetId?: number; title?: string; gridProperties?: { rowCount?: number } } };
    for (const s of (json as { sheets?: Props[] } | null)?.sheets ?? []) {
      const p = s.properties;
      if (p?.title !== undefined && p.sheetId !== undefined) {
        meta.set(p.title, { sheetId: p.sheetId, rowCount: p.gridProperties?.rowCount ?? 0 });
      }
    }
    return meta;
  }

  async function metaFor(sheet: string): Promise<SheetMeta> {
    const meta = (await sheetMeta()).get(sheet);
    if (!meta) throw new AppError(502, "sheet_changed", `The Sheet has no tab "${sheet}". Check the tab names in the Sheet.`);
    return meta;
  }

  async function batchUpdate(requests: Request[]): Promise<void> {
    const { status } = await transport.write(requests);
    if (status !== 200) throw new AppError(502, "write_refused", "Google Sheets refused the change. Reload and try again.");
  }

  function layoutOf(tab: TabKey): TabLayout {
    const layout = layouts[tab];
    if (!layout) throw new Error("readAll must run before a write");
    return layout;
  }

  function rowIndex(tab: TabKey, id: string): number {
    const layout = layoutOf(tab);
    if (layout.duplicateIds.has(id)) {
      throw new AppError(409, "duplicate_id", `Two rows in the "${layout.tab.sheet}" tab have the same ID. Fix this in the Sheet first.`);
    }
    const index = layout.rowOf.get(id);
    if (index === undefined) throw new AppError(404, "gone", "This row is no longer in the Sheet. Reload to see the latest data.");
    return index;
  }

  /** updateCells requests for one row: one request per run of neighbouring writable columns. Calc columns are never touched. */
  function rowRequests(sheetId: number, row: number, cells: Map<number, CellData>, withFormat: boolean): Request[] {
    const columns = [...cells.keys()].sort((a, b) => a - b);
    const requests: Request[] = [];
    for (let i = 0; i < columns.length; ) {
      let j = i;
      while (j + 1 < columns.length && columns[j + 1] === columns[j]! + 1) j++;
      requests.push({
        updateCells: {
          range: { sheetId, startRowIndex: row, endRowIndex: row + 1, startColumnIndex: columns[i], endColumnIndex: columns[j]! + 1 },
          rows: [{ values: columns.slice(i, j + 1).map((c) => cells.get(c)) }],
          fields: withFormat ? "userEnteredValue,userEnteredFormat.numberFormat" : "userEnteredValue",
        },
      });
      i = j + 1;
    }
    return requests;
  }

  function rowCells(tab: TabKey, row: Record<string, unknown>, includeId: boolean, withDateFormat: boolean): Map<number, CellData> {
    const layout = layoutOf(tab);
    const cells = new Map<number, CellData>();
    if (includeId) cells.set(layout.columns.get("id")!, fieldToCell("text", row.id, false));
    for (const def of layout.tab.fields) {
      cells.set(layout.columns.get(def.key)!, fieldToCell(def.kind, row[def.key], withDateFormat));
    }
    if (layout.tab.hasLastUpdated) {
      cells.set(layout.columns.get("lastUpdated")!, fieldToCell("date", row.lastUpdated, withDateFormat));
    }
    return cells;
  }

  return {
    async readAll(): Promise<Snapshot> {
      const dataSheets = [...TAB_KEYS.map((k) => TABS[k].sheet), RATES_TAB.sheet];
      // One batch read. If it is refused (for example the Summary tab was renamed), read again without Summary.
      let values = await batchGet([...dataSheets, SUMMARY_TAB.sheet]);
      let summaryValues: Cell[][] | null = values ? values[dataSheets.length]! : null;
      if (!values) {
        values = await batchGet(dataSheets);
        summaryValues = null;
        if (!values) {
          throw new AppError(502, "sheet_changed", "The Sheet could not be read. Check that the tab names in the Sheet have not changed.");
        }
      }
      const snapshot = { summary: summaryValues ? parseSummary(summaryValues) : null } as Snapshot;
      const found: Partial<Record<TabKey, TabLayout>> = {};
      TAB_KEYS.forEach((key, i) => {
        const { rows, layout } = parseTab(TABS[key], values![i]!);
        (snapshot as unknown as Record<string, unknown>)[key] = rows;
        found[key] = layout;
      });
      const rates = parseRates(values[TAB_KEYS.length]!);
      snapshot.rates = rates.rates;
      layouts = found;
      ratesLayout = rates.layout;
      return snapshot;
    },

    async insertRow<K extends TabKey>(tab: K, row: RowTypes[K]) {
      const layout = layoutOf(tab);
      if (!layout.nextRowIsEmpty) {
        throw new AppError(409, "sheet_layout", `The row below the last record in the "${layout.tab.sheet}" tab is not empty. Clear it in the Sheet, then try again.`);
      }
      const meta = await metaFor(layout.tab.sheet);
      const target = layout.nextRow;
      const requests: Request[] = [];
      if (target >= meta.rowCount) requests.push({ appendDimension: { sheetId: meta.sheetId, dimension: "ROWS", length: 1 } });
      // Give the new row the look of the row above it (date and number formats). With no row above, set date formats.
      const hasRowAbove = target > 1;
      if (hasRowAbove) {
        requests.push({
          copyPaste: {
            source: { sheetId: meta.sheetId, startRowIndex: target - 1, endRowIndex: target },
            destination: { sheetId: meta.sheetId, startRowIndex: target, endRowIndex: target + 1 },
            pasteType: "PASTE_FORMAT",
          },
        });
      }
      const cells = rowCells(tab, row as unknown as Record<string, unknown>, true, !hasRowAbove);
      if (tab === "holdings") {
        cells.set(layout.columns.get("liveQuote")!, {
          userEnteredValue: { formulaValue: liveQuoteFormula(layout.columns.get("priceSymbol")!, target + 1) },
        });
      }
      requests.push(...rowRequests(meta.sheetId, target, cells, !hasRowAbove));
      await batchUpdate(requests);
    },

    async writeRow<K extends TabKey>(tab: K, row: RowTypes[K]) {
      const index = rowIndex(tab, row.id);
      const meta = await metaFor(layoutOf(tab).tab.sheet);
      await batchUpdate(rowRequests(meta.sheetId, index, rowCells(tab, row as unknown as Record<string, unknown>, false, false), false));
    },

    async deleteRows(targets) {
      const meta = await sheetMeta();
      const found = targets.map(({ tab, id }) => {
        const sheet = layoutOf(tab).tab.sheet;
        const m = meta.get(sheet);
        if (!m) throw new AppError(502, "sheet_changed", `The Sheet has no tab "${sheet}". Check the tab names in the Sheet.`);
        return { sheetId: m.sheetId, index: rowIndex(tab, id) };
      });
      // Bottom-up, so deleting one row does not move another that is still to be deleted.
      found.sort((a, b) => a.sheetId - b.sheetId || b.index - a.index);
      await batchUpdate(
        found.map(({ sheetId, index }) => ({
          deleteDimension: { range: { sheetId, dimension: "ROWS", startIndex: index, endIndex: index + 1 } },
        })),
      );
    },

    async writeRate(key: Exclude<RateKey, "USDINR">, rate: number) {
      if (!ratesLayout) throw new Error("readAll must run before a write");
      const index = ratesLayout.rowOf.get(key);
      if (index === undefined) {
        throw new AppError(502, "sheet_changed", `The Rates tab has no row for "${key}". Add it in the Sheet first.`);
      }
      const meta = await metaFor(RATES_TAB.sheet);
      await batchUpdate(rowRequests(meta.sheetId, index, new Map([[ratesLayout.rateColumn, { userEnteredValue: { numberValue: rate } }]]), false));
    },
  };
}
