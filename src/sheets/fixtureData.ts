// Loads docs/sample-data.json (made-up numbers) into the app's Snapshot shape.

import sample from "../../docs/sample-data.json";
import { TOTAL_LINES, totals, type Holding, type Snapshot, type SummaryLine } from "../money";

type SampleHolding = Omit<Holding, "liveQuote"> & { liveQuote: number | string };

/** The answer key that ships with the sample data. */
export const answerKey = sample.answerKey;

/** What the Sheet's Summary tab would show for this snapshot. */
export function summaryFor(snapshot: Snapshot): SummaryLine[] {
  const t = totals(snapshot);
  return TOTAL_LINES.map(({ key, label }) => ({ label, amount: t[key] }));
}

/** A fresh, independent copy of the sample data. */
export function sampleSnapshot(): Snapshot {
  const copy = structuredClone(sample);
  const snapshot: Snapshot = {
    rates: copy.rates,
    accounts: copy.accounts,
    holdings: (copy.holdings as SampleHolding[]).map((h) => ({
      ...h,
      liveQuote: typeof h.liveQuote === "number" ? h.liveQuote : null,
    })),
    entries: copy.entries,
    personalLoans: copy.personalLoans,
    metals: copy.metals,
    realEstate: copy.realEstate,
    propertyHistory: copy.propertyHistory,
    summary: null,
  };
  snapshot.summary = summaryFor(snapshot);
  return snapshot;
}
