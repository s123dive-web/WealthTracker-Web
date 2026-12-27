// The /api routes (N5). The interface is fixed:
//   GET /api/data, POST /api/{tab}, PUT /api/{tab}/{id}, DELETE /api/{tab}/{id}, PUT /api/rates/{key}

import { LIMITS, todayIST, type Snapshot } from "../money";
import { AppError, type SheetsAdapter } from "../sheets";

export interface ApiResult {
  response: Response;
  /** Route pattern for the log, never the real ID. */
  route: string;
}

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    return json(error.status, { error: { code: error.code, message: error.message, fields: error.fields } });
  }
  return json(500, { error: { code: "server_error", message: "Something went wrong on the server. Nothing was saved. Try again." } });
}



/** Reads a JSON body of at most 10 KB. */
async function readBody(request: Request): Promise<Record<string, unknown>> {
  const tooLarge = new AppError(413, "too_large", "This is too much text to save in one go. Shorten it and try again.");
  if (Number(request.headers.get("Content-Length") ?? 0) > LIMITS.bodyBytes) throw tooLarge;
  const text = await request.text();
  if (new TextEncoder().encode(text).length > LIMITS.bodyBytes) throw tooLarge;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AppError(400, "bad_json", "The request could not be read. Reload and try again.");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new AppError(400, "bad_json", "The request could not be read. Reload and try again.");
  }
  return parsed as Record<string, unknown>;
}

/** Writes must come from the app itself: same origin, JSON, and a header a plain web form cannot send. */
function checkWriteRequest(request: Request): void {
  const origin = request.headers.get("Origin");
  if (origin !== null && origin !== new URL(request.url).origin) {
    throw new AppError(403, "bad_origin", "This request did not come from the app.");
  }
  if (request.headers.get("X-Requested-With") !== "wealthtracker") {
    throw new AppError(403, "bad_origin", "This request did not come from the app.");
  }
  if (!(request.headers.get("Content-Type") ?? "").toLowerCase().startsWith("application/json")) {
    throw new AppError(415, "bad_type", "The request could not be read. Reload and try again.");
  }
}

function routeOf(method: string, parts: string[]): string {
  if (parts.length === 1) return `${method} /api/${parts[0] === "data" ? "data" : "{tab}"}`;
  if (parts.length === 2) return `${method} /api/${parts[0] === "rates" ? "rates/{key}" : "{tab}/{id}"}`;
  return `${method} /api/?`;
}

export async function handleApi(request: Request, adapter: SheetsAdapter, options: { demo?: boolean } = {}): Promise<ApiResult> {
  const dataBody = (data: Snapshot) => ({ data, today: todayIST(), demo: options.demo === true });
  const url = new URL(request.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  const method = request.method.toUpperCase();
  const route = routeOf(method, parts);
  try {
    const [first, second] = parts;
    if (parts.length === 1 && first === "data") {
      if (method !== "GET") throw new AppError(405, "bad_method", "This action is not available.");
      return { route, response: json(200, dataBody(await adapter.readAll())) };
    }
    if (parts.length === 1 && first && method === "POST") {
      checkWriteRequest(request);
      const body = await readBody(request);
      return { route, response: json(201, dataBody(await adapter.create(first, body.values))) };
    }
    if (parts.length === 2 && first === "rates" && second) {
      if (method !== "PUT") throw new AppError(405, "bad_method", "Rates can be edited only.");
      checkWriteRequest(request);
      const body = await readBody(request);
      return { route, response: json(200, dataBody(await adapter.setRate(second, body.expected, body.rate))) };
    }
    if (parts.length === 2 && first && second && method === "PUT") {
      checkWriteRequest(request);
      const body = await readBody(request);
      return { route, response: json(200, dataBody(await adapter.update(first, second, body.expected, body.values))) };
    }
    if (parts.length === 2 && first && second && method === "DELETE") {
      checkWriteRequest(request);
      const body = await readBody(request);
      return { route, response: json(200, dataBody(await adapter.remove(first, second, body.expected, body.cascade === true))) };
    }
    throw new AppError(parts.length >= 1 && parts.length <= 2 ? 405 : 404, "not_found", "This action is not available.");
  } catch (error) {
    return { route, response: errorResponse(error) };
  }
}
