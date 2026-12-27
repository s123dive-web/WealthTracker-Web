import { handleApi } from "../../src/api/handler";
import { createAdapter, createFixtureStore, type FixtureStore, type RowStore, type SheetsAdapter } from "../../src/sheets";
import type { Snapshot } from "../../src/money";

export const TODAY = "2026-12-27";
export const noSleep = async () => {};

export function fixtureApp(): { store: FixtureStore; adapter: SheetsAdapter; api: Api } {
  const store = createFixtureStore();
  const adapter = adapterFor(store);
  return { store, adapter, api: apiFor(adapter) };
}

export const adapterFor = (store: RowStore): SheetsAdapter => createAdapter(store, { today: () => TODAY, sleep: noSleep });

export interface ApiReply {
  status: number;
  body: { data?: Snapshot; today?: string; error?: { code: string; message: string; fields?: Record<string, string> } };
}
export type Api = (method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<ApiReply>;

export function apiFor(adapter: SheetsAdapter): Api {
  return async (method, path, body, headers) => {
    const request = new Request(`https://app.test${path}`, {
      method,
      headers: { "Content-Type": "application/json", "X-Requested-With": "wealthtracker", ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const { response } = await handleApi(request, adapter);
    return { status: response.status, body: (await response.json()) as ApiReply["body"] };
  };
}

/** The writable fields of a row, as the browser sends them. */
export function valuesOf<T extends object>(row: T): Record<string, unknown> {
  const values = { ...(row as Record<string, unknown>) };
  delete values.lastUpdated;
  delete values.liveQuote;
  return values;
}
