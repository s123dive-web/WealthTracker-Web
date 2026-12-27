// The one module that converts between Sheet cells and app values (N5).
// Cells are read unformatted: numbers are numbers, dates are serial numbers, errors are text like "#N/A".

import {
  ID_HEADER, isIsoDate, isoToSerial, LAST_UPDATED_HEADER, LIVE_QUOTE_HEADER, RATE_KEYS, RATES_TAB, serialToIso,
  type FieldDef, type Rates, type SummaryLine, type TabDef,
} from "../money";
import { AppError } from "./types";

export type Cell = string | number | boolean | null | undefined;

/** Header text compares equal after trimming, collapsing spaces and lower-casing. */
export const normaliseHeader = (h: Cell): string => String(h ?? "").replace(/\s+/g, " ").trim().toLowerCase();

export const cellToNumber = (c: Cell): number => (typeof c === "number" && Number.isFinite(c) ? c : 0);
/** A Live quote that is empty, text or an error means "no live price". */
export const cellToLiveQuote = (c: Cell): number | null => (typeof c === "number" && Number.isFinite(c) ? c : null);
export const cellToText = (c: Cell): string => (c === null || c === undefined ? "" : String(c));
export function cellToDate(c: Cell): string {
  if (typeof c === "number") return serialToIso(c);
  return typeof c === "string" && isIsoDate(c.trim()) ? c.trim() : "";
}

function cellToField(def: FieldDef, c: Cell): unknown {
  switch (def.kind) {
    case "amount":
    case "signedAmount":
    case "positive":
    case "fraction":
      return cellToNumber(c);
    case "date":
      return cellToDate(c);
    case "carat":
      return typeof c === "number" ? c : null;
    default:
      return cellToText(c);
  }
}

/** Where each known column is in one tab, found by header text. */
export interface TabLayout {
  tab: TabDef;
  /** Field key (or "id", "lastUpdated", "liveQuote") to 0-based column index. */
  columns: Map<string, number>;
  /** Row ID to 0-based row index. */
  rowOf: Map<string, number>;
  duplicateIds: Set<string>;
  /** 0-based index of the first row after the last row that has an ID. */
  nextRow: number;
  /** True when that next row has no value in any column. */
  nextRowIsEmpty: boolean;
}

function missingColumn(tab: string, header: string): AppError {
  return new AppError(502, "sheet_changed", `The Sheet tab "${tab}" has no column "${header}". Check the header row in the Sheet.`);
}

function headerIndex(values: Cell[][]): Map<string, number> {
  const index = new Map<string, number>();
  (values[0] ?? []).forEach((h, i) => {
    const key = normaliseHeader(h);
    if (key && !index.has(key)) index.set(key, i);
  });
  return index;
}

/** Reads one data tab: finds columns by header text, never by position. */
export function parseTab(tab: TabDef, values: Cell[][]): { rows: Record<string, unknown>[]; layout: TabLayout } {
  const headers = headerIndex(values);
  const columns = new Map<string, number>();
  const need = (key: string, header: string) => {
    const col = headers.get(normaliseHeader(header));
    if (col === undefined) throw missingColumn(tab.sheet, header);
    columns.set(key, col);
  };
  need("id", ID_HEADER);
  for (const def of tab.fields) need(def.key, def.header);
  if (tab.hasLastUpdated) need("lastUpdated", LAST_UPDATED_HEADER);
  if (tab.key === "holdings") need("liveQuote", LIVE_QUOTE_HEADER);

  const idCol = columns.get("id")!;
  const rows: Record<string, unknown>[] = [];
  const rowOf = new Map<string, number>();
  const duplicateIds = new Set<string>();
  let nextRow = 1;
  for (let r = 1; r < values.length; r++) {
    const cells = values[r] ?? [];
    const id = cellToText(cells[idCol]).trim();
    if (id === "") continue;
    nextRow = r + 1;
    if (rowOf.has(id)) {
      duplicateIds.add(id);
      continue;
    }
    rowOf.set(id, r);
    const row: Record<string, unknown> = { id };
    for (const def of tab.fields) row[def.key] = cellToField(def, cells[columns.get(def.key)!]);
    if (tab.hasLastUpdated) row.lastUpdated = cellToDate(cells[columns.get("lastUpdated")!]);
    if (tab.key === "holdings") row.liveQuote = cellToLiveQuote(cells[columns.get("liveQuote")!]);
    rows.push(row);
  }
  const nextRowIsEmpty = (values[nextRow] ?? []).every((c) => cellToText(c).trim() === "");
  return { rows, layout: { tab, columns, rowOf, duplicateIds, nextRow, nextRowIsEmpty } };
}

export interface RatesLayout {
  rateColumn: number;
  rowOf: Map<string, number>;
}

export function parseRates(values: Cell[][]): { rates: Rates; layout: RatesLayout } {
  const headers = headerIndex(values);
  const keyCol = headers.get(normaliseHeader(RATES_TAB.keyHeader));
  const rateColumn = headers.get(normaliseHeader(RATES_TAB.rateHeader));
  if (keyCol === undefined) throw missingColumn(RATES_TAB.sheet, RATES_TAB.keyHeader);
  if (rateColumn === undefined) throw missingColumn(RATES_TAB.sheet, RATES_TAB.rateHeader);
  const rates = Object.fromEntries(RATE_KEYS.map((k) => [k, null])) as Rates;
  const rowOf = new Map<string, number>();
  for (let r = 1; r < values.length; r++) {
    const key = cellToText(values[r]?.[keyCol]).trim();
    if (!(RATE_KEYS as readonly string[]).includes(key) || rowOf.has(key)) continue;
    rowOf.set(key, r);
    rates[key as keyof Rates] = cellToLiveQuote(values[r]?.[rateColumn]);
  }
  return { rates, layout: { rateColumn, rowOf } };
}

/** Summary tab: labels in column A, amounts in column B. */
export function parseSummary(values: Cell[][]): SummaryLine[] {
  return values
    .map((row) => ({ label: cellToText(row?.[0]).trim(), amount: cellToLiveQuote(row?.[1]) }))
    .filter((line) => line.label !== "");
}

/** Sheets API cell value. Text is always a stringValue, so "=1+1" or "+91..." is stored as text (S4). */
export type CellData = {
  userEnteredValue?: { numberValue: number } | { stringValue: string } | { formulaValue: string };
  userEnteredFormat?: { numberFormat: { type: "DATE"; pattern: string } };
};

export function fieldToCell(kind: FieldDef["kind"], value: unknown, withDateFormat: boolean): CellData {
  if (kind === "date") {
    const serial = typeof value === "string" ? isoToSerial(value) : null;
    if (serial === null) return {};
    // A real date: a serial number, shown as a date.
    return withDateFormat
      ? { userEnteredValue: { numberValue: serial }, userEnteredFormat: { numberFormat: { type: "DATE", pattern: "yyyy-mm-dd" } } }
      : { userEnteredValue: { numberValue: serial } };
  }
  if (typeof value === "number") return { userEnteredValue: { numberValue: value } };
  if (typeof value === "string" && value !== "") return { userEnteredValue: { stringValue: value } };
  return {}; // empty: clears the cell
}

/** 0 -> "A", 25 -> "Z", 26 -> "AA". */
export function columnLetter(index: number): string {
  let letters = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}

/** N4: the Live quote formula for a new Holdings row (1-based row number). */
export function liveQuoteFormula(priceSymbolColumn: number, rowNumber: number): string {
  const cell = `${columnLetter(priceSymbolColumn)}${rowNumber}`;
  return `=IF(${cell}="","",IFERROR(GOOGLEFINANCE(${cell},"price"),""))`;
}
