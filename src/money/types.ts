// Domain types shared by the adapter, the Worker and the UI. Pure data, no behaviour.

export const RATE_KEYS = ["Gold24", "Gold22", "Gold20", "Gold18", "Silver", "USDINR"] as const;
export type RateKey = (typeof RATE_KEYS)[number];
export type Rates = Record<RateKey, number | null>;

/** A date is an ISO string "YYYY-MM-DD", or "" when the cell is empty. */
export type IsoDate = string;

export interface Account {
  id: string;
  owner: string;
  account: string;
  type: string;
  cashReserved: number;
  mfInvested: number;
  mfCurrentValue: number;
  mfDayGain: number;
  lastUpdated: IsoDate;
}

export interface Holding {
  id: string;
  accountId: string;
  script: string;
  label: string;
  status: string;
  qty: number;
  avgBuy: number;
  manualPrice: number;
  priceSymbol: string;
  currency: string;
  /** null means "no live price" (empty cell, text or error). Read-only: the Sheet fills it. */
  liveQuote: number | null;
  dayGain: number;
  plannedAmount: number;
  lastUpdated: IsoDate;
}

export interface Entry {
  id: string;
  category: string;
  name: string;
  type: string;
  buyDate: IsoDate;
  currentValue: number;
  buyPrice: number;
  notes: string;
  entryDate: IsoDate;
  lastUpdated: IsoDate;
}

export interface PersonalLoan {
  id: string;
  type: string;
  relation: string;
  person: string;
  comment: string;
  taken: number;
  given: number;
  lastUpdated: IsoDate;
}

export interface Metal {
  id: string;
  metal: string;
  item: string;
  carat: number | null;
  buyDate: IsoDate;
  weight: number;
  reduction: number;
  buyPrice: number;
  lastUpdated: IsoDate;
}

export interface RealEstate {
  id: string;
  type: string;
  property: string;
  buyDate: IsoDate;
  buyPrice: number;
  currentValue: number;
  notes: string;
  lastUpdated: IsoDate;
}

export interface PropertyHistory {
  id: string;
  propertyId: string;
  date: IsoDate;
  value: number;
}

/** One line of the Summary tab: label from column A, amount from column B. */
export interface SummaryLine {
  label: string;
  amount: number | null;
}

/** Everything the app reads from the Sheet in one batch. */
export interface Snapshot {
  rates: Rates;
  accounts: Account[];
  holdings: Holding[];
  entries: Entry[];
  personalLoans: PersonalLoan[];
  metals: Metal[];
  realEstate: RealEstate[];
  propertyHistory: PropertyHistory[];
  /** null when the Summary tab is missing or unreadable. */
  summary: SummaryLine[] | null;
}

export type TabKey =
  | "accounts"
  | "holdings"
  | "entries"
  | "personalLoans"
  | "metals"
  | "realEstate"
  | "propertyHistory";

export interface RowTypes {
  accounts: Account;
  holdings: Holding;
  entries: Entry;
  personalLoans: PersonalLoan;
  metals: Metal;
  realEstate: RealEstate;
  propertyHistory: PropertyHistory;
}
