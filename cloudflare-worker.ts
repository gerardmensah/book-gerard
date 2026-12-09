// Cloudflare entry point: the OpenNext app plus a cron handler.
// The import below only exists after `npm run cf:build`.
// @ts-expect-error generated file
import handler from "./.open-next/worker.js";

type KV = { getWithMetadata(key: string, type: "arrayBuffer"): Promise<{ value: ArrayBuffer | null; metadata: { type?: string } | null }> };
type Env = { CRON_SECRET?: string; NEXT_PUBLIC_APP_URL?: string; ASSETS?: unknown; STATIC?: KV };
type Ctx = { waitUntil(p: Promise<unknown>): void };

// Static files normally come from Workers Assets (wrangler.jsonc).
// wrangler.kv.jsonc is a fallback that serves them from a KV store instead (see DECISIONS.md).
async function fromKv(req: Request, env: Env): Promise<Response | null> {
  if (!env.STATIC || env.ASSETS || (req.method !== "GET" && req.method !== "HEAD")) return null;
  const path = new URL(req.url).pathname;
  if (!path.includes(".") && path !== "/BUILD_ID") return null;
  const hit = await env.STATIC.getWithMetadata(path, "arrayBuffer");
  if (!hit.value) return null;
  const immutable = path.startsWith("/_next/static/");
  return new Response(req.method === "HEAD" ? null : hit.value, {
    headers: {
      "content-type": hit.metadata?.type || "application/octet-stream",
      "cache-control": immutable ? "public, max-age=31536000, immutable" : "public, max-age=300",
    },
  });
}

const worker = {
  async fetch(req: Request, env: Env, ctx: Ctx) {
    return (await fromKv(req, env)) ?? handler.fetch(req, env, ctx);
  },
  async scheduled(_event: unknown, env: Env, ctx: Ctx) {
    const url = `${env.NEXT_PUBLIC_APP_URL || "https://book-gerard.internal"}/api/cron/tick`;
    const req = new Request(url, { headers: { authorization: `Bearer ${env.CRON_SECRET ?? ""}` } });
    ctx.waitUntil(handler.fetch(req, env, ctx));
  },
};

export default worker;
