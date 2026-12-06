import postgres from "postgres";
import { env } from "./env";

// All database access goes through here, over a direct Postgres connection
// (Supabase pooler or Cloudflare Hyperdrive). Two contexts:
//   asUser(userId, fn)  -> runs as the `authenticated` role with the user's id, so RLS applies.
//   asService(fn, actor) -> runs as `service_role` (bypasses RLS). Only call after a permission check.

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;

const isWorker = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
const g = globalThis as unknown as { __bgSql?: Sql };

async function connectionString(): Promise<string> {
  if (isWorker) {
    try {
      const { getCloudflareContext } = await import("@opennextjs/cloudflare");
      const cf = getCloudflareContext().env as unknown as { HYPERDRIVE?: { connectionString: string } };
      if (cf.HYPERDRIVE?.connectionString) return cf.HYPERDRIVE.connectionString;
    } catch {
      /* no Hyperdrive binding: fall back to DATABASE_URL */
    }
  }
  if (!env.databaseUrl) throw new Error("DATABASE_URL is not set");
  return env.databaseUrl;
}

async function withClient<T>(fn: (sql: Sql) => Promise<T>): Promise<T> {
  const url = await connectionString();
  if (isWorker) {
    // Workers cannot share sockets between requests: open, use, close.
    const sql = postgres(url, { max: 1, prepare: false, fetch_types: false });
    try {
      return await fn(sql);
    } finally {
      await sql.end({ timeout: 2 }).catch(() => {});
    }
  }
  if (!g.__bgSql) g.__bgSql = postgres(url, { max: 8, idle_timeout: 20, prepare: false, onnotice: () => {} });
  return fn(g.__bgSql);
}

export async function asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return withClient((sql) =>
    sql.begin(async (tx) => {
      const claims = JSON.stringify({ sub: userId, role: "authenticated" });
      await tx`select set_config('role', 'authenticated', true), set_config('request.jwt.claims', ${claims}, true)`;
      return fn(tx);
    }),
  ) as Promise<T>;
}

export async function asService<T>(fn: (tx: Tx) => Promise<T>, actorId?: string | null): Promise<T> {
  return withClient((sql) =>
    sql.begin(async (tx) => {
      await tx`select set_config('role', 'service_role', true), set_config('app.actor_id', ${actorId ?? ""}, true)`;
      return fn(tx);
    }),
  ) as Promise<T>;
}

export async function closeDb() {
  if (g.__bgSql) {
    await g.__bgSql.end({ timeout: 2 });
    g.__bgSql = undefined;
  }
}

/** JSON for a jsonb column. Always write it as ${j(value)}::text::jsonb (a bare ::jsonb would store a JSON string). */
export const j = (v: unknown) => JSON.stringify(v ?? null);
