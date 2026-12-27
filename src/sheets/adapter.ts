// Business rules for writing (N4), shared by both stores: validate, re-read, refuse stale edits, retry.

import {
  checkRate, EDITABLE_RATE_KEYS, RATE_KEYS, tabBySlug, TABS, validateRow,
  type IsoDate, type RateKey, type Snapshot, type TabDef, type TabKey,
} from "../money";
import { AppError, CONFLICT_MESSAGE, RetryableError, type RowStore, type SheetsAdapter } from "./types";

export interface AdapterOptions {
  /** Today's date in Asia/Kolkata. */
  today: () => IsoDate;
  /** Injected in tests so retries do not wait. */
  sleep?: (ms: number) => Promise<void>;
}

/** N4: retry after 1 s, 2 s, 4 s, then fail with a clear message. */
export const RETRY_DELAYS_MS = [1000, 2000, 4000];

const READ_ONLY_TABS = new Set(["summary", "rates"]);
type AnyRow = Record<string, unknown> & { id: string };

function resolveTab(slug: string): TabDef {
  if (READ_ONLY_TABS.has(slug.toLowerCase())) {
    throw new AppError(403, "read_only", "This tab cannot be changed from the app.");
  }
  const tab = tabBySlug(slug);
  if (!tab) throw new AppError(404, "unknown_tab", "There is no such tab.");
  return tab;
}

const rowsOf = (s: Snapshot, tab: TabKey) => s[tab] as unknown as AnyRow[];

/** True when every writable field has the same value in both rows. */
function sameValues(tab: TabDef, a: AnyRow, b: AnyRow): boolean {
  return tab.fields.every((d) => a[d.key] === b[d.key]);
}

/** S5. True when the row in the Sheet is still what the browser loaded. */
function matchesLoaded(tab: TabDef, current: AnyRow, expected: unknown): boolean {
  if (typeof expected !== "object" || expected === null) return false;
  const loaded = expected as Record<string, unknown>;
  const keys = [...tab.fields.map((d) => d.key), ...(tab.hasLastUpdated ? ["lastUpdated"] : [])];
  return keys.every((k) => loaded[k] === current[k]);
}

function checkReferences(tab: TabDef, row: AnyRow, s: Snapshot): void {
  for (const def of tab.fields) {
    if (def.kind !== "ref" || !def.refTab) continue;
    if (!rowsOf(s, def.refTab).some((r) => r.id === row[def.key])) {
      throw new AppError(400, "invalid", "Check the marked fields.", {
        [def.key]: `This ${TABS[def.refTab].singular} no longer exists. Choose another.`,
      });
    }
  }
}

export function createAdapter(store: RowStore, options: AdapterOptions): SheetsAdapter {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  async function withRetry<T>(operation: (attempt: number) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await operation(attempt);
      } catch (error) {
        if (!(error instanceof RetryableError)) throw error;
        const delay = RETRY_DELAYS_MS[attempt];
        if (delay === undefined) {
          throw new AppError(503, "sheets_unreachable", "Google Sheets is not responding. Nothing you typed is lost. Wait a minute and try again.");
        }
        await sleep(delay);
      }
    }
  }

  function validated<K extends TabKey>(tab: TabDef, values: unknown): AnyRow {
    const result = validateRow(tab.key as K, values, options.today());
    if (!result.ok) throw new AppError(400, "invalid", "Check the marked fields.", result.errors);
    const row = result.value as unknown as AnyRow;
    return tab.hasLastUpdated ? { ...row, lastUpdated: options.today() } : row;
  }

  return {
    readAll: () => withRetry(() => store.readAll()),

    async create(tabSlug, values) {
      const tab = resolveTab(tabSlug);
      const row = validated(tab, values);
      return withRetry(async () => {
        const before = await store.readAll();
        const existing = rowsOf(before, tab.key).find((r) => r.id === row.id);
        if (existing) {
          // A retried create must not make a duplicate: the same values mean it already worked.
          if (sameValues(tab, existing, row)) return before;
          throw new AppError(409, "id_taken", "This row ID is already used. Reload and try again.");
        }
        checkReferences(tab, row, before);
        await store.insertRow(tab.key, row as never);
        return store.readAll();
      });
    },

    async update(tabSlug, id, expected, values) {
      const tab = resolveTab(tabSlug);
      if (typeof values === "object" && values !== null && (values as AnyRow).id !== id) {
        throw new AppError(400, "invalid", "The row ID in the address and in the body do not match.");
      }
      const row = validated(tab, values);
      return withRetry(async () => {
        const before = await store.readAll();
        const current = rowsOf(before, tab.key).find((r) => r.id === id);
        if (!current) throw new AppError(404, "gone", "This row is no longer in the Sheet. Reload to see the latest data.");
        // Already holds these values: a retry after a lost reply, or nothing was changed.
        if (sameValues(tab, current, row)) return before;
        if (!matchesLoaded(tab, current, expected)) throw new AppError(409, "conflict", CONFLICT_MESSAGE);
        checkReferences(tab, row, before);
        await store.writeRow(tab.key, row as never);
        return store.readAll();
      });
    },

    async remove(tabSlug, id, expected, cascade) {
      const tab = resolveTab(tabSlug);
      return withRetry(async (attempt) => {
        const before = await store.readAll();
        const current = rowsOf(before, tab.key).find((r) => r.id === id);
        if (!current) {
          if (attempt > 0) return before; // the first try deleted it before the error
          throw new AppError(404, "gone", "This row is no longer in the Sheet. Reload to see the latest data.");
        }
        if (!matchesLoaded(tab, current, expected)) throw new AppError(409, "conflict", CONFLICT_MESSAGE);
        const targets: { tab: TabKey; id: string }[] = [{ tab: tab.key, id }];
        if (tab.key === "accounts") {
          const count = before.holdings.filter((h) => h.accountId === id).length;
          if (count > 0) {
            throw new AppError(409, "account_in_use", `This account still has ${count} holding${count === 1 ? "" : "s"}. Move or delete them first.`);
          }
        }
        if (tab.key === "realEstate") {
          const history = before.propertyHistory.filter((p) => p.propertyId === id);
          if (history.length > 0 && !cascade) {
            throw new AppError(409, "confirm_cascade", `This property has ${history.length} value history row${history.length === 1 ? "" : "s"}. Deleting it deletes them too.`);
          }
          targets.push(...history.map((p) => ({ tab: "propertyHistory" as const, id: p.id })));
        }
        await store.deleteRows(targets);
        return store.readAll();
      });
    },

    async setRate(key, expected, rate) {
      if (!(RATE_KEYS as readonly string[]).includes(key)) throw new AppError(404, "unknown_rate", "There is no such rate.");
      if (!(EDITABLE_RATE_KEYS as readonly string[]).includes(key)) {
        throw new AppError(403, "read_only", "USDINR is a formula in the Sheet. It cannot be changed from the app.");
      }
      const error = checkRate(rate);
      if (error) throw new AppError(400, "invalid", "Check the marked fields.", { rate: error });
      const rateKey = key as Exclude<RateKey, "USDINR">;
      return withRetry(async () => {
        const before = await store.readAll();
        const current = before.rates[rateKey];
        if (current === rate) return before;
        if (current !== expected) throw new AppError(409, "conflict", CONFLICT_MESSAGE);
        await store.writeRate(rateKey, rate as number);
        return store.readAll();
      });
    },
  };
}
