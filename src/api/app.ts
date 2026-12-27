// The Worker's request handler: login check (S1), then /api or the built app.

import { todayIST } from "../money";
import { createAdapter, createFixtureStore, createGoogleStore, type FixtureStore, type SheetsAdapter } from "../sheets";
import { checkAccess } from "./access";
import { errorResponse, handleApi } from "./handler";
import { signInErrorPage } from "./pages";

export interface Env {
  ASSETS?: { fetch(request: Request): Promise<Response> };
  /** "1" runs the whole app on made-up sample data with no login and no Google. */
  DEMO_MODE?: string;
  /** Route B (default in docs/setup.md): the bridge script inside the Sheet. */
  BRIDGE_URL?: string;
  BRIDGE_SECRET?: string;
  /** Route A: a Google Cloud service account. */
  GOOGLE_SERVICE_ACCOUNT_JSON?: string;
  SHEET_ID?: string;
  ALLOWED_EMAILS?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
}

export interface AppDeps {
  /** Injected in tests. */
  fetch?: typeof fetch;
  log?: (line: string) => void;
}

export const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
};

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) if (!headers.has(name)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// Demo data lives for the life of the Worker instance (or the dev server) and is never saved anywhere.
let demo: { store: FixtureStore; adapter: SheetsAdapter } | undefined;
export function resetDemo(): void {
  demo = undefined;
}
function getDemo(): { store: FixtureStore; adapter: SheetsAdapter } {
  if (!demo) {
    const store = createFixtureStore();
    demo = { store, adapter: createAdapter(store, { today: todayIST }) };
  }
  return demo;
}
/** The demo data itself. Used only by the local demo server's test hooks, never by the Worker. */
export function demoStore(): FixtureStore {
  return getDemo().store;
}

export function createApp(deps: AppDeps = {}) {
  const log = deps.log ?? ((line: string) => console.log(line));

  async function respond(request: Request, env: Env): Promise<{ response: Response; route: string }> {
    const url = new URL(request.url);
    const isApi = url.pathname === "/api" || url.pathname.startsWith("/api/");
    const demo = env.DEMO_MODE === "1";

    if (demo && (env.SHEET_ID || env.GOOGLE_SERVICE_ACCOUNT_JSON || env.BRIDGE_URL || env.BRIDGE_SECRET)) {
      // Demo mode has no login. It must never sit in front of real data.
      const route = isApi ? "api misconfigured" : "page misconfigured";
      return { route, response: isApi ? errorResponse(null) : signInErrorPage(500, "not_configured") };
    }

    if (!demo) {
      const access = await checkAccess(request, {
        teamDomain: env.ACCESS_TEAM_DOMAIN, aud: env.ACCESS_AUD, allowedEmails: env.ALLOWED_EMAILS, fetch: deps.fetch,
      });
      if (!access.ok) {
        if (!isApi) return { route: "page denied", response: signInErrorPage(access.status, access.reason) };
        const message = access.status === 401 ? "You are not signed in. Reload the page to sign in." : "This account is not allowed to use this app.";
        return {
          route: "api denied",
          response: new Response(JSON.stringify({ error: { code: access.reason, message } }), {
            status: access.status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
          }),
        };
      }
    }

    if (isApi) {
      try {
        const adapter = demo
          ? getDemo().adapter
          : createAdapter(
              createGoogleStore({
                bridge: env.BRIDGE_URL || env.BRIDGE_SECRET ? { url: (env.BRIDGE_URL ?? "").trim(), secret: (env.BRIDGE_SECRET ?? "").trim() } : undefined,
                serviceAccountJson: env.GOOGLE_SERVICE_ACCOUNT_JSON, sheetId: env.SHEET_ID, fetch: deps.fetch,
              }),
              { today: todayIST },
            );
        return handleApi(request, adapter, { demo });
      } catch (error) {
        return { route: "api error", response: errorResponse(error) };
      }
    }

    if (!env.ASSETS) return { route: "page", response: new Response("Not found", { status: 404 }) };
    return { route: "page", response: await env.ASSETS.fetch(request) };
  }

  return async function fetchHandler(request: Request, env: Env): Promise<Response> {
    const started = Date.now();
    let result: { response: Response; route: string };
    try {
      result = await respond(request, env);
    } catch {
      result = { route: "error", response: errorResponse(null) };
    }
    // N2: logs hold route, status and duration only. No amounts, names, emails or IDs.
    log(JSON.stringify({ route: result.route, status: result.response.status, ms: Date.now() - started }));
    return withSecurityHeaders(result.response);
  };
}
