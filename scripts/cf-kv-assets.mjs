// Writes .open-next/kv-assets.json for `wrangler kv bulk put` (static files served from KV).
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
const ROOT = ".open-next/assets";
const TYPES = { ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain; charset=utf-8", ".map": "application/json", ".webmanifest": "application/manifest+json" };
const out = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else out.push({ key: p.slice(ROOT.length), value: readFileSync(p).toString("base64"), base64: true, metadata: { type: TYPES[extname(p)] || "application/octet-stream" } });
  }
})(ROOT);
writeFileSync(".open-next/kv-assets.json", JSON.stringify(out));
console.log(`${out.length} files ready for KV`);
