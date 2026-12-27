// In-memory store loaded from docs/sample-data.json (made-up numbers). Used by demo mode and tests.
// It behaves like the Sheet: calc values and the Summary tab follow from the stored rows.

import type { Holding, RowTypes, Snapshot, SummaryLine, TabKey } from "../money";
import { sampleSnapshot, summaryFor } from "./fixtureData";
import { AppError, type RowStore } from "./types";

export interface FixtureStore extends RowStore {
  /** Direct access for tests: change a row "behind the app's back", as an edit in the Sheet would. */
  readonly data: Snapshot;
  /** Lets a test doctor the Summary tab (R6), or remove it (null). */
  summaryOverride?: (lines: SummaryLine[]) => SummaryLine[] | null;
}

type AnyRow = { id: string };
const list = (s: Snapshot, tab: TabKey) => s[tab] as unknown as AnyRow[];

export function createFixtureStore(initial: Snapshot = sampleSnapshot()): FixtureStore {
  const data = structuredClone(initial);
  const store: FixtureStore = {
    data,

    async readAll() {
      const copy = structuredClone(data);
      const summary = summaryFor(copy);
      copy.summary = store.summaryOverride ? store.summaryOverride(summary) : summary;
      return copy;
    },

    async insertRow<K extends TabKey>(tab: K, row: RowTypes[K]) {
      // Like the Sheet, a new holding has no live quote until GOOGLEFINANCE answers. The fixture never fetches one.
      const stored = tab === "holdings" ? { ...(row as Holding), liveQuote: null } : row;
      list(data, tab).push(structuredClone(stored));
    },

    async writeRow<K extends TabKey>(tab: K, row: RowTypes[K]) {
      const rows = list(data, tab);
      const index = rows.findIndex((r) => r.id === row.id);
      if (index < 0) throw new AppError(404, "gone", "This row is no longer in the Sheet. Reload to see the latest data.");
      const previous = rows[index] as Partial<Holding>;
      // Live quote is the Sheet's column: keep what is there.
      rows[index] = tab === "holdings" ? { ...structuredClone(row), liveQuote: previous.liveQuote ?? null } : structuredClone(row);
    },

    async deleteRows(targets) {
      for (const { tab, id } of targets) {
        const rows = list(data, tab);
        const index = rows.findIndex((r) => r.id === id);
        if (index >= 0) rows.splice(index, 1);
      }
    },

    async writeRate(key, rate) {
      data.rates[key] = rate;
    },
  };
  return store;
}
