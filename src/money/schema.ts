// The Sheet schema (C5), fixed lists and input limits (N5) as data. Pure: used by the Worker and the UI.

import { isIsoDate, MIN_DATE } from "./dates";
import { RATE_KEYS, type IsoDate, type RateKey, type RowTypes, type TabKey } from "./types";

export const FIXED_LISTS = {
  category: ["Savings & Bank Accounts", "Future Projections", "Loans & Borrowings"],
  entryType: ["asset", "liability"],
  accountType: ["Trading", "MF"],
  metal: ["Gold", "Silver"],
  carat: [24, 22, 20, 18],
  currency: ["INR", "USD"],
  propertyType: ["Home", "Plot", "Shop"],
} as const;

export const LIMITS = {
  bodyBytes: 10 * 1024,
  text: 200,
  notes: 1000,
  amountMax: 99_99_99_99_999,
} as const;

export type FieldKind =
  | "text" // up to 200 characters
  | "notes" // up to 1,000 characters
  | "amount" // 0 to 99,99,99,99,999, at most 2 decimals
  | "signedAmount" // a gain or loss: the same range, either sign
  | "positive" // above 0
  | "fraction" // 0 to 1
  | "date" // 1990-01-01 to today, or empty
  | "enum"
  | "carat"
  | "ref"; // the ID of a row in another tab

export interface FieldDef {
  key: string;
  /** Column header text in the Sheet. This is the contract. */
  header: string;
  /** Label shown in the app. */
  label: string;
  kind: FieldKind;
  required?: boolean;
  options?: readonly string[];
  refTab?: TabKey;
  hint?: string;
}

export interface TabDef {
  key: TabKey;
  /** URL segment: /api/{slug}. */
  slug: string;
  /** Sheet tab name. */
  sheet: string;
  title: string;
  singular: string;
  /** The field that names a row in lists and messages. */
  nameField: string;
  /** Columns the app may write, in form order. ID and Last updated are handled separately. */
  fields: FieldDef[];
  hasLastUpdated: boolean;
  /** Formula columns. The app never writes these. */
  calcHeaders: string[];
}

const f = (key: string, header: string, kind: FieldKind, extra: Partial<FieldDef> = {}): FieldDef => ({
  key, header, kind, label: header.replace(/ \(₹\)$/, ""), ...extra,
});

export const TABS: Record<TabKey, TabDef> = {
  accounts: {
    key: "accounts", slug: "accounts", sheet: "Accounts", title: "Accounts", singular: "account",
    nameField: "account", hasLastUpdated: true,
    fields: [
      f("owner", "Owner", "text", { required: true }),
      f("account", "Account", "text", { required: true }),
      f("type", "Type", "enum", { required: true, options: FIXED_LISTS.accountType }),
      f("cashReserved", "Cash reserved (₹)", "amount"),
      f("mfInvested", "MF invested (₹)", "amount"),
      f("mfCurrentValue", "MF current value (₹)", "amount"),
      f("mfDayGain", "MF day gain (₹)", "signedAmount", { hint: "Use a minus sign for a loss." }),
    ],
    calcHeaders: ["MF gain (₹)", "MF gain %"],
  },
  holdings: {
    key: "holdings", slug: "holdings", sheet: "Holdings", title: "Holdings", singular: "holding",
    nameField: "script", hasLastUpdated: true,
    fields: [
      f("accountId", "Account ID", "ref", { required: true, refTab: "accounts", label: "Account" }),
      f("script", "Script", "text", { required: true }),
      f("label", "Label", "text"),
      f("status", "Status", "text"),
      f("qty", "Qty", "positive", { required: true, label: "Quantity" }),
      f("avgBuy", "Avg buy (₹)", "amount", { label: "Average buy price" }),
      f("manualPrice", "Manual price (₹)", "amount", { hint: "Used only when there is no live price." }),
      f("priceSymbol", "Price symbol", "text", { hint: "For example NSE:AAA. Leave empty for no live price." }),
      f("currency", "Currency", "enum", { required: true, options: FIXED_LISTS.currency }),
      f("dayGain", "Day gain (₹)", "signedAmount", { hint: "Use a minus sign for a loss." }),
      f("plannedAmount", "Planned amount (₹)", "amount"),
    ],
    calcHeaders: [
      "Account", "Owner", "Invested (₹)", "Current value (₹)", "P&L (₹)", "P&L %", "Live quote", "Price used (₹)",
      "Price source",
    ],
  },
  entries: {
    key: "entries", slug: "entries", sheet: "Bank Loans Projections", title: "Bank and projections",
    singular: "entry", nameField: "name", hasLastUpdated: true,
    fields: [
      f("category", "Category", "enum", { required: true, options: FIXED_LISTS.category }),
      f("name", "Name", "text", { required: true }),
      f("type", "Type", "enum", { required: true, options: FIXED_LISTS.entryType }),
      f("currentValue", "Current value (₹)", "amount"),
      f("buyPrice", "Buy price (₹)", "amount"),
      f("buyDate", "Buy date", "date"),
      f("entryDate", "Entry date", "date"),
      f("notes", "Notes", "notes"),
    ],
    calcHeaders: [],
  },
  personalLoans: {
    key: "personalLoans", slug: "personal-loans", sheet: "Personal Loans", title: "Personal loans",
    singular: "personal loan", nameField: "person", hasLastUpdated: true,
    fields: [
      f("person", "Person", "text", { required: true }),
      f("type", "Type", "text"),
      f("relation", "Relation", "text"),
      f("taken", "Taken (₹)", "amount"),
      f("given", "Given (₹)", "amount"),
      f("comment", "Comment", "text"),
    ],
    calcHeaders: ["Taken less given (₹)"],
  },
  metals: {
    key: "metals", slug: "metals", sheet: "Metals", title: "Metals", singular: "metal item",
    nameField: "item", hasLastUpdated: true,
    fields: [
      f("metal", "Metal", "enum", { required: true, options: FIXED_LISTS.metal }),
      f("item", "Item", "text", { required: true }),
      f("carat", "Carat", "carat", { hint: "Needed for gold. Leave empty for silver." }),
      f("weight", "Weight (g)", "positive", { required: true }),
      f("reduction", "Reduction %", "fraction", { hint: "A fraction from 0 to 1. 0.05 means 5%." }),
      f("buyPrice", "Buy price (₹)", "amount"),
      f("buyDate", "Buy date", "date"),
    ],
    calcHeaders: ["Rate (₹ per g)", "Estimated value (₹)", "Gain (₹)"],
  },
  realEstate: {
    key: "realEstate", slug: "real-estate", sheet: "Real Estate", title: "Real estate", singular: "property",
    nameField: "property", hasLastUpdated: true,
    fields: [
      f("type", "Type", "enum", { required: true, options: FIXED_LISTS.propertyType }),
      f("property", "Property", "text", { required: true }),
      f("buyDate", "Buy date", "date"),
      f("buyPrice", "Buy price (₹)", "amount"),
      f("currentValue", "Current value (₹)", "amount"),
      f("notes", "Notes", "notes"),
    ],
    calcHeaders: ["Gain (₹)", "Gain %"],
  },
  propertyHistory: {
    key: "propertyHistory", slug: "property-history", sheet: "Property History", title: "Property history",
    singular: "value record", nameField: "date", hasLastUpdated: false,
    fields: [
      f("propertyId", "Property ID", "ref", { required: true, refTab: "realEstate", label: "Property" }),
      f("date", "Date", "date", { required: true }),
      f("value", "Value (₹)", "amount"),
    ],
    calcHeaders: ["Property"],
  },
};

export const TAB_KEYS = Object.keys(TABS) as TabKey[];
export const RATES_TAB = { sheet: "Rates", keyHeader: "Rate key", rateHeader: "Rate (₹ per gram)" } as const;
export const SUMMARY_TAB = { sheet: "Summary" } as const;
export const ID_HEADER = "ID";
export const LAST_UPDATED_HEADER = "Last updated";
/** Read-only column the Sheet fills with GOOGLEFINANCE. */
export const LIVE_QUOTE_HEADER = "Live quote";
/** USDINR is a formula in the Sheet. */
export const EDITABLE_RATE_KEYS = RATE_KEYS.filter((k) => k !== "USDINR") as Exclude<RateKey, "USDINR">[];

export function tabBySlug(slug: string): TabDef | undefined {
  return TAB_KEYS.map((k) => TABS[k]).find((t) => t.slug === slug);
}

const ID_PATTERN = /^[a-z][a-z0-9]{8}$/;
export const isRowId = (value: unknown): value is string => typeof value === "string" && ID_PATTERN.test(value);

/** New ID: 9 characters, lowercase letters and digits, first character a letter (N4). */
export function newRowId(random: () => number = Math.random): string {
  const letters = "abcdefghijklmnopqrstuvwxyz";
  const all = `${letters}0123456789`;
  let id = letters[Math.floor(random() * letters.length)]!;
  for (let i = 0; i < 8; i++) id += all[Math.floor(random() * all.length)]!;
  return id;
}

export type FieldErrors = Record<string, string>;
export type Validation<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors };

const hasAtMost2Decimals = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

function checkAmount(v: unknown, min: number): string | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return "Enter a number.";
  if (v < min || v > LIMITS.amountMax) {
    return min < 0 ? "Enter an amount up to 99,99,99,99,999." : "Enter an amount from 0 to 99,99,99,99,999.";
  }
  if (!hasAtMost2Decimals(v)) return "Use at most 2 decimals.";
  return null;
}

/** Validates one field value. Returns an error message in plain words, or null. */
export function checkField(def: FieldDef, v: unknown, today: IsoDate): string | null {
  switch (def.kind) {
    case "text":
    case "notes": {
      const max = def.kind === "notes" ? LIMITS.notes : LIMITS.text;
      if (typeof v !== "string") return "Enter text.";
      if (def.required && v.trim() === "") return "This is needed.";
      if (v.length > max) return `Use at most ${max} characters.`;
      return null;
    }
    case "amount":
      return checkAmount(v, 0);
    case "signedAmount":
      return checkAmount(v, -LIMITS.amountMax);
    case "positive":
      if (typeof v !== "number" || !Number.isFinite(v)) return "Enter a number.";
      if (v <= 0) return "Enter a number above 0.";
      if (v > LIMITS.amountMax) return "This number is too large.";
      return null;
    case "fraction":
      if (typeof v !== "number" || !Number.isFinite(v)) return "Enter a number.";
      return v < 0 || v > 1 ? "Enter a fraction from 0 to 1. 0.05 means 5%." : null;
    case "date":
      if (typeof v !== "string") return "Enter a date.";
      if (v === "") return def.required ? "Choose a date." : null;
      if (!isIsoDate(v)) return "Enter a real date.";
      return v < MIN_DATE || v > today ? "Choose a date from 1 Jan 1990 to today." : null;
    case "enum":
      return typeof v === "string" && (def.options ?? []).includes(v)
        ? null
        : `Choose one of: ${(def.options ?? []).join(", ")}.`;
    case "carat":
      if (v === null) return null;
      return typeof v === "number" && (FIXED_LISTS.carat as readonly number[]).includes(v)
        ? null
        : "Choose 24, 22, 20 or 18.";
    case "ref":
      return isRowId(v) ? null : "Choose one from the list.";
  }
}

/**
 * S6. Validates the values for one row against C5 and N5. Only the tab's writable fields and `id` are
 * accepted: any other key (a calc column, Last updated, Live quote) is refused.
 */
export function validateRow<K extends TabKey>(tabKey: K, input: unknown, today: IsoDate): Validation<RowTypes[K]> {
  const tab = TABS[tabKey];
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, errors: { _: "Send the row as an object." } };
  }
  const values = input as Record<string, unknown>;
  const errors: FieldErrors = {};
  const allowed = new Set(["id", ...tab.fields.map((d) => d.key)]);
  for (const key of Object.keys(values)) {
    if (!allowed.has(key)) errors[key] = "This field cannot be changed from the app.";
  }
  if (!isRowId(values.id)) errors.id = "The row ID must be 9 lowercase letters or digits, starting with a letter.";
  const row: Record<string, unknown> = { id: values.id };
  for (const def of tab.fields) {
    const raw = values[def.key];
    const v = typeof raw === "string" && def.kind !== "notes" ? raw.trim() : raw;
    const error = raw === undefined ? "This is needed." : checkField(def, v, today);
    if (error) errors[def.key] = error;
    row[def.key] = v;
  }
  if (tabKey === "metals" && values.metal === "Gold" && values.carat === null) errors.carat = "Choose the carat for gold.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: row as unknown as RowTypes[K] };
}

/** Validates a new rate for PUT /api/rates/{key}. */
export function checkRate(rate: unknown): string | null {
  const error = checkAmount(rate, 0);
  if (error) return error;
  return rate === 0 ? "Enter a rate above 0." : null;
}
