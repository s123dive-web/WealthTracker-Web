import type { IncomingMessage, ServerResponse } from "node:http";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { createApp, resetDemo, SECURITY_HEADERS } from "./src/api/app";

/**
 * Demo mode (R7): the Vite dev and preview servers answer /api with the same Worker code,
 * running on the made-up sample data. No login, no Google. The real app runs on Cloudflare.
 */
function demoApi(): Plugin {
  const app = createApp({ log: () => {} });
  const handle = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = req.url ?? "/";
    if (url === "/__demo/reset" && req.method === "POST") {
      resetDemo(); // puts the sample data back; used by the browser tests
      res.statusCode = 204;
      res.end();
      return;
    }
    if (!url.startsWith("/api")) return next();
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) if (typeof value === "string") headers.set(name, value);
    const body = Buffer.concat(chunks);
    const request = new Request(`http://${req.headers.host ?? "localhost"}${url}`, {
      method: req.method, headers, body: body.length > 0 ? body : undefined,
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
