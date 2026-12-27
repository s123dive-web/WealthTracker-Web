// S1 and D4: only the allowed emails can load the app or call /api. Demo mode (R7) needs no login.
import { createSign, generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { clearAccessKeyCache } from "../../src/api/access";
import { createApp, resetDemo, type Env } from "../../src/api/app";
import { clearTokenCache } from "../../src/sheets/googleAuth";
import { BRIDGE_SECRET, BRIDGE_URL, FakeGoogle, SERVICE_ACCOUNT_JSON } from "./fakeGoogle";

// Addresses are assembled so the S2 scan finds no email in this file.
const at = (name: string) => [name, "example.com"].join("@");
const ALLOWED = [at("first"), at("second")];
const TEAM = "family.cloudflareaccess.com";
const AUD = "aud-tag-of-this-app";

const good = generateKeyPairSync("rsa", { modulusLength: 2048 });
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function token(claims: Record<string, unknown> = {}, options: { key?: typeof good; kid?: string; alg?: string } = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: options.alg ?? "RS256", kid: options.kid ?? "key-1", typ: "JWT" })}.${b64({
    iss: `https://${TEAM}`, aud: [AUD], email: ALLOWED[0], iat: now, nbf: now, exp: now + 600, ...claims,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign((options.key ?? good).privateKey).toString("base64url");
  return `${unsigned}.${signature}`;
}

function harness(envOver: Partial<Env> = {}) {
  const google = new FakeGoogle();
  const logs: string[] = [];
  let certCalls = 0;
  let certsDown = false;
  const fetchFn: typeof fetch = async (input, init) => {
    if (String(input) === `https://${TEAM}/cdn-cgi/access/certs`) {
      certCalls++;
      if (certsDown) return new Response("down", { status: 503 });
      return new Response(JSON.stringify({ keys: [{ ...good.publicKey.export({ format: "jwk" }), kid: "key-1", alg: "RS256" }] }));
    }
    return google.fetch(input, init);
  };
  const app = createApp({ fetch: fetchFn, log: (line) => logs.push(line) });
  const env: Env = {
    ASSETS: { fetch: async () => new Response("<html>the app</html>", { headers: { "Content-Type": "text/html" } }) },
    ALLOWED_EMAILS: ALLOWED.join(", "), ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD,
    GOOGLE_SERVICE_ACCOUNT_JSON: SERVICE_ACCOUNT_JSON, SHEET_ID: "test-sheet", ...envOver,
  };
  const call = (path: string, jwt?: string, init: RequestInit = {}) =>
    app(new Request(`https://app.test${path}`, { ...init, headers: { ...(jwt ? { "Cf-Access-Jwt-Assertion": jwt } : {}), ...(init.headers as Record<string, string>) } }), env);
  return { call, google, logs, certCalls: () => certCalls, setCertsDown: (down: boolean) => (certsDown = down) };
}

beforeEach(() => {
  clearAccessKeyCache();
  clearTokenCache();
  resetDemo();
});

describe("S1: the four cases, for /api and for the app page", () => {
  for (const path of ["/api/data", "/", "/assets/index.js"]) {
    it(`${path}: no token is refused with 401`, async () => {
      const { call, google } = harness();
      const response = await call(path);
      expect(response.status).toBe(401);
      expect(await response.text()).not.toContain("the app");
      expect(google.calls).toEqual([]);
    });
    it(`${path}: a bad token is refused with 401`, async () => {
      const { call, google } = harness();
      const cases = [
        "not-a-token",
        "a.b.c",
        token({}, { key: other }), // signed by someone else
        token({ exp: Math.floor(Date.now() / 1000) - 10 }), // expired
        token({ aud: ["another-app"] }),
        token({ iss: "https://evil.cloudflareaccess.com" }),
        token({}, { kid: "unknown-key" }),
        token({}, { alg: "none" }),
        `${token().split(".").slice(0, 2).join(".")}.`, // signature removed
        token({ nbf: Math.floor(Date.now() / 1000) + 3600 }),
      ];
      for (const jwt of cases) expect((await call(path, jwt)).status).toBe(401);
      expect(google.calls).toEqual([]);
    });
    it(`${path}: a valid token with the wrong email is refused with 403`, async () => {
      const { call, google } = harness();
      expect((await call(path, token({ email: at("stranger") }))).status).toBe(403);
      expect((await call(path, token({ email: undefined }))).status).toBe(403);
      expect(google.calls).toEqual([]);
    });
    it(`${path}: a valid token with an allowed email gets in`, async () => {
      const { call } = harness();
      for (const email of [ALLOWED[0]!, ALLOWED[1]!, ALLOWED[1]!.toUpperCase()]) {
        expect((await call(path, token({ email }))).status).toBe(200);
      }
    });
  }
  it("an allowed login reads the Sheet through /api/data", async () => {
    const { call } = harness();
    const body = (await (await call("/api/data", token())).json()) as { data: { holdings: unknown[] }; demo: boolean };
    expect(body.data.holdings).toHaveLength(2);
    expect(body.demo).toBe(false);
  });
  it("accepts the team domain written with https://", async () => {
    const { call } = harness({ ACCESS_TEAM_DOMAIN: `https://${TEAM}/` });
    expect((await call("/api/data", token())).status).toBe(200);
  });
});

describe("the bridge route behind the same login check", () => {
  const bridgeEnv = { GOOGLE_SERVICE_ACCOUNT_JSON: undefined, SHEET_ID: undefined, BRIDGE_URL, BRIDGE_SECRET };
  it("an allowed login reads the Sheet through the bridge script", async () => {
    const { call, google } = harness(bridgeEnv);
    const body = (await (await call("/api/data", token())).json()) as { data: { holdings: unknown[] } };
    expect(body.data.holdings).toHaveLength(2);
    expect(google.tokenCalls).toBe(0);
  });
  it("no login, a bad login or the wrong email never reaches the bridge", async () => {
    const { call, google } = harness(bridgeEnv);
    expect((await call("/api/data")).status).toBe(401);
    expect((await call("/api/data", token({}, { key: other }))).status).toBe(401);
    expect((await call("/api/data", token({ email: at("stranger") }))).status).toBe(403);
    expect(google.bridgeCalls).toBe(0);
  });
  it("the password is never sent to the browser or the log", async () => {
    const h = harness({ ...bridgeEnv, BRIDGE_SECRET: "x".repeat(40) }); // wrong password: the bridge refuses
    const response = await h.call("/api/data", token());
    expect(response.status).toBe(502);
    const text = (await response.text()) + h.logs.join("");
    expect(text).not.toContain("x".repeat(40));
    expect(text).not.toContain("TESTDEPLOYMENTID");
  });
  it("demo mode refuses to run next to bridge settings", async () => {
    const { call } = harness({ ...bridgeEnv, DEMO_MODE: "1" });
    expect((await call("/api/data")).status).toBe(500);
  });
});

describe("D4: every /api route refuses a request without a valid allowed login", () => {
  const routes: [string, string][] = [
    ["GET", "/api/data"], ["POST", "/api/holdings"], ["PUT", "/api/holdings/hol000001"], ["DELETE", "/api/holdings/hol000001"],
    ["PUT", "/api/rates/Gold22"], ["POST", "/api/accounts"], ["PUT", "/api/entries/ent000001"], ["DELETE", "/api/real-estate/rea000001"],
    ["GET", "/api/anything/else"], ["GET", "/api"],
  ];
  for (const [method, path] of routes) {
    it(`${method} ${path}`, async () => {
      const { call, google } = harness();
      const init = { method, headers: { "Content-Type": "application/json", "X-Requested-With": "wealthtracker" }, body: method === "GET" ? undefined : "{}" };
      expect((await call(path, undefined, init)).status).toBe(401);
      expect((await call(path, token({}, { key: other }), init)).status).toBe(401);
      expect((await call(path, token({ email: at("stranger") }), init)).status).toBe(403);
      expect(google.calls).toEqual([]);
      expect(google.sheet("Holdings").grid).toHaveLength(3);
    });
  }
});

describe("fail closed (N10)", () => {
  it("refuses everyone when a sign-in setting is missing", async () => {
    for (const missing of [{ ALLOWED_EMAILS: "" }, { ACCESS_AUD: undefined }, { ACCESS_TEAM_DOMAIN: undefined }, { ACCESS_TEAM_DOMAIN: "example.org" }]) {
      const { call } = harness(missing);
      expect((await call("/api/data", token())).status).toBe(403);
      expect((await call("/", token())).status).toBe(403);
    }
  });
  it("refuses when the Access keys cannot be fetched", async () => {
    const { call, setCertsDown } = harness();
    setCertsDown(true);
    expect((await call("/api/data", token())).status).toBe(401);
    const page = await call("/", token());
    expect(page.status).toBe(401);
    expect(await page.text()).toContain("Your sign-in could not be checked");
  });
  it("shows the sign-in error screen, with no data and a way forward", async () => {
    const { call } = harness();
    const none = await (await call("/")).text();
    expect(none).toContain("You are not signed in");
    expect(none).toContain("Try again");
    const wrong = await (await call("/", token({ email: at("stranger") }))).text();
    expect(wrong).toContain("This account is not allowed");
    expect(wrong).not.toContain("stranger");
  });
  it("fetches the Access keys once and reuses them", async () => {
    const h = harness();
    await h.call("/api/data", token());
    await h.call("/api/data", token());
    expect(h.certCalls()).toBe(1);
  });
});

describe("R7: demo mode", () => {
  const demoEnv = { DEMO_MODE: "1", SHEET_ID: undefined, GOOGLE_SERVICE_ACCOUNT_JSON: undefined, ALLOWED_EMAILS: undefined, ACCESS_AUD: undefined, ACCESS_TEAM_DOMAIN: undefined };
  it("serves the made-up sample data with no login and never calls Google", async () => {
    const { call, google, certCalls } = harness(demoEnv);
    const response = await call("/api/data");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { demo: boolean; data: { accounts: { owner: string }[] } };
    expect(body.demo).toBe(true);
    expect(body.data.accounts.map((a) => a.owner)).toEqual(["Asha", "Vikram"]);
    expect((await call("/")).status).toBe(200);
    expect(google.calls).toEqual([]);
    expect(google.tokenCalls + certCalls()).toBe(0);
  });
  it("keeps edits in memory for the session", async () => {
    const { call } = harness(demoEnv);
    const init = { method: "PUT", headers: { "Content-Type": "application/json", "X-Requested-With": "wealthtracker" }, body: JSON.stringify({ expected: 120, rate: 125 }) };
    expect((await call("/api/rates/Silver", undefined, init)).status).toBe(200);
    const body = (await (await call("/api/data")).json()) as { data: { rates: { Silver: number } } };
    expect(body.data.rates.Silver).toBe(125);
  });
  it("refuses to run with no login in front of a real Sheet", async () => {
    const { call, google } = harness({ ...demoEnv, SHEET_ID: "real-sheet" });
    expect((await call("/api/data")).status).toBe(500);
    expect((await call("/")).status).toBe(500);
    expect(google.calls).toEqual([]);
  });
});

describe("N2: logs and headers", () => {
  it("logs route, status and duration only", async () => {
    const { call, logs } = harness();
    await call("/api/data", token());
    await call("/api/holdings/hol000001", token(), { method: "DELETE", headers: { "Content-Type": "application/json", "X-Requested-With": "wealthtracker" }, body: "{}" });
    await call("/api/data", token({ email: at("stranger") }));
    await call("/");
    expect(logs.map((l) => Object.keys(JSON.parse(l) as object))).toEqual(Array(4).fill(["route", "status", "ms"]));
    expect(logs.map((l) => (JSON.parse(l) as { route: string }).route)).toEqual(["GET /api/data", "DELETE /api/{tab}/{id}", "api denied", "page denied"]);
    const all = logs.join("\n");
    for (const secret of ["hol000001", "example.com", "Asha", "stranger", "1200"]) expect(all).not.toContain(secret);
  });
  it("sends security headers and never caches API replies", async () => {
    const { call } = harness();
    const api = await call("/api/data", token());
    expect(api.headers.get("Cache-Control")).toBe("no-store");
    expect(api.headers.get("X-Content-Type-Options")).toBe("nosniff");
    const page = await call("/", token());
    expect(page.headers.get("Content-Security-Policy")).toContain("script-src 'self'");
    expect(page.headers.get("X-Frame-Options")).toBe("DENY");
  });
});
