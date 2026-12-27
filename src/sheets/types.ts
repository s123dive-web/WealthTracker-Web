// The adapter contract. Two stores implement RowStore: google and fixture.

import type { FieldErrors, RateKey, RowTypes, Snapshot, TabKey } from "../money";

/** An error with a message that is safe and useful to show to the user. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: FieldErrors,
  ) {
    super(message);
  }
}

/** Google answered 429 or 5xx, or the network failed. The whole operation may be tried again. */
export class RetryableError extends Error {}

export const CONFLICT_MESSAGE = "Changed by someone else. Reload and try again.";

/** Low-level storage. It holds no business rules; the adapter in adapter.ts adds them. */
export interface RowStore {
  /** A fresh read of every tab in one batch. Writes use the row positions found by the latest read. */
  readAll(): Promise<Snapshot>;
  insertRow<K extends TabKey>(tab: K, row: RowTypes[K]): Promise<void>;
  writeRow<K extends TabKey>(tab: K, row: RowTypes[K]): Promise<void>;
  deleteRows(targets: { tab: TabKey; id: string }[]): Promise<void>;
  writeRate(key: Exclude<RateKey, "USDINR">, rate: number): Promise<void>;
}

/** What the Worker routes call. Inputs are untrusted; every method validates. Each returns fresh data. */
export interface SheetsAdapter {
  readAll(): Promise<Snapshot>;
  create(tabSlug: string, values: unknown): Promise<Snapshot>;
  update(tabSlug: string, id: string, expected: unknown, values: unknown): Promise<Snapshot>;
  remove(tabSlug: string, id: string, expected: unknown, cascade: boolean): Promise<Snapshot>;
  setRate(key: string, expected: unknown, rate: unknown): Promise<Snapshot>;
}
