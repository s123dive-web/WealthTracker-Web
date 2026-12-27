import type { IncomingMessage, ServerResponse } from "node:http";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { createApp, demoStore, resetDemo, SECURITY_HEADERS } from "./src/api/app";
import type { SummaryLine, TabKey } from "./src/money";

/**
 * Demo mode (R7): the Vite dev and preview servers answer /api with the same Worker code,
 * running on the made-up sample data. No login, no Google. The real app runs on Cloudflare.
 */
function demoApi(): Plugin {
  const app = createApp({ log: () => {} });
  let failNext = 0;
  let failStatus = 503;

  const readBody = async (req: IncomingMessage): Promise<Buffer> => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks);
  };

  /**
   * Test hooks of the local demo server. They are not part of the app or the Worker.
   * They let the browser tests put the sample data back, act as "someone else" editing the Sheet,
   * doctor the Summary tab, and make Google Sheets look unreachable.
   */
  const hook = async (name: string, req: IncomingMessage): Promise<void> => {
    const body = (await readBody(req)).toString("utf8");
    const input = (body ? JSON.parse(body) : {}) as Record<string, unknown>;
    if (name === "reset") {
      resetDemo();
      failNext = 0;
    } else if (name === "fail") {
      failNext = Number(input.count ?? 1);
      failStatus = Number(input.status ?? 503);
    } else if (name === "edit") {
      const rows = demoStore().data[input.tab as TabKey] as unknown as Record<string, unknown>[];
      const row = rows.find((r) => r.id === input.id);
      if (row) Object.assign(row, input.values);
    } else if (name === "summary") {
      const store = demoStore();
      if (input.remove === true) store.summaryOverride = () => null;
      else {
        store.summaryOverride = (lines: SummaryLine[]) =>
          lines.map((line) => (line.label === input.label ? { ...line, amount: Number(input.amount) } : line));
      }
    }
  };

  const handle = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = req.url ?? "/";
    if (url.startsWith("/__demo/") && req.method === "POST") {
      await hook(url.slice("/__demo/".length), req);
      res.statusCode = 204;
      res.end();
      return;
    }
    if (!url.startsWith("/api")) return next();
    const body = await readBody(req);
    if (failNext > 0) {
      failNext--;
      res.statusCode = failStatus;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      const error =
        failStatus === 401
          ? { code: "no_token", message: "You are not signed in. Reload the page to sign in." }
          : failStatus === 403
            ? { code: "not_allowed", message: "This account is not allowed to use this app." }
            : { code: "sheets_unreachable", message: "Google Sheets is not responding. Nothing you typed is lost. Wait a minute and try again." };
      res.end(JSON.stringify({ error }));
      return;
    }
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) if (typeof value === "string") headers.set(name, value);
    const request = new Request(`http://${req.headers.host ?? "localhost"}${url}`, {
      method: req.method, headers, body: body.length > 0 ? new Uint8Array(body) : undefined,
    });
    const response = await app(request, { DEMO_MODE: "1" });
    res.statusCode = response.status;
    response.headers.forEach((value, name) => res.setHeader(name, value));
    res.end(Buffer.from(await response.arrayBuffer()));
  };
  const middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void handle(req, res, next);
  return {
    name: "wealthtracker-demo-api",
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  };
}

export default defineConfig({
  plugins: [react(), demoApi()],
  build: { outDir: "dist", sourcemap: false },
  // The preview server sends the same security headers as the Worker, so browser tests run under the real CSP.
  preview: { port: 4173, strictPort: true, headers: SECURITY_HEADERS },
  server: { port: 5173 },
});
