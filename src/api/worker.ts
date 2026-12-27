// Cloudflare Worker entry point.
import { createApp, type Env } from "./app";

const app = createApp();

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return app(request, env);
  },
};
