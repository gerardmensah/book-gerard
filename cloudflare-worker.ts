// Cloudflare entry point: the OpenNext app plus a cron handler.
// The import below only exists after `npm run cf:build`.
// @ts-expect-error generated file
import handler from "./.open-next/worker.js";

type Env = { CRON_SECRET?: string; NEXT_PUBLIC_APP_URL?: string };
type Ctx = { waitUntil(p: Promise<unknown>): void };

const worker = {
  fetch: handler.fetch,
  async scheduled(_event: unknown, env: Env, ctx: Ctx) {
    const url = `${env.NEXT_PUBLIC_APP_URL || "https://book-gerard.internal"}/api/cron/tick`;
    const req = new Request(url, { headers: { authorization: `Bearer ${env.CRON_SECRET ?? ""}` } });
    ctx.waitUntil(handler.fetch(req, env, ctx));
  },
};

export default worker;
