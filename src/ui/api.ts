// The browser's only way to data: the app's own /api. Nothing is stored in the browser (N2).

import type { FieldErrors, Snapshot } from "../money";

export interface ApiData {
  data: Snapshot;
  today: string;
  demo: boolean;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: FieldErrors,
  ) {
    super(message);
  }
  /** The login is missing, expired or not allowed. */
  get isSignIn(): boolean {
    return this.status === 401 || (this.status === 403 && ["not_allowed", "not_configured", "no_token", "bad_token"].includes(this.code));
  }
  /** The server or Google Sheets could not be reached. Nothing was saved. */
  get isUnreachable(): boolean {
    return this.status === 0 || this.status === 502 || this.status === 503 || this.status === 504;
  }
}

async function request(method: string, path: string, body?: unknown): Promise<ApiData> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      cache: "no-store",
      credentials: "same-origin",
      headers: body === undefined ? {} : { "Content-Type": "application/json", "X-Requested-With": "wealthtracker" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "network", "Could not reach the app. Check your internet connection, then try again.");
  }
  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }
  const reply = (parsed ?? {}) as Partial<ApiData> & { error?: { code?: string; message?: string; fields?: FieldErrors } };
  if (!response.ok || !reply.data) {
    if (response.ok || !reply.error?.message) {
      // Not the app's own reply, for example a sign-in page from Cloudflare Access.
      const signIn = response.status === 401 || response.status === 403 || response.redirected;
      throw new ApiError(
        signIn ? 401 : response.status || 502,
        signIn ? "no_token" : "bad_reply",
        signIn ? "You are not signed in. Reload the page to sign in." : "The app's server gave an answer that could not be read. Try again.",
      );
    }
    throw new ApiError(response.status, reply.error.code ?? "error", reply.error.message, reply.error.fields);
  }
  return { data: reply.data, today: reply.today ?? "", demo: reply.demo === true };
}

export const api = {
  load: () => request("GET", "/api/data"),
  create: (slug: string, values: unknown) => request("POST", `/api/${slug}`, { values }),
  update: (slug: string, id: string, expected: unknown, values: unknown) =>
    request("PUT", `/api/${slug}/${encodeURIComponent(id)}`, { expected, values }),
  remove: (slug: string, id: string, expected: unknown, cascade: boolean) =>
    request("DELETE", `/api/${slug}/${encodeURIComponent(id)}`, { expected, cascade }),
  setRate: (key: string, expected: number | null, rate: number) =>
    request("PUT", `/api/rates/${encodeURIComponent(key)}`, { expected, rate }),
};
