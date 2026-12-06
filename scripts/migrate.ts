// Applies supabase/migrations/*.sql in order. Works on local Postgres and on Supabase.
//   npm run db:migrate
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

export async function migrate(url: string, log = true) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql`create table if not exists public._migrations (name text primary key, applied_at timestamptz not null default now())`;
    await sql`alter table public._migrations enable row level security`;
    const dir = path.join(process.cwd(), "supabase", "migrations");
    const done = new Set((await sql`select name from public._migrations`).map((r) => r.name));
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(file)) continue;
      await sql.begin(async (tx) => {
        await tx.unsafe(fs.readFileSync(path.join(dir, file), "utf8"));
        await tx`insert into public._migrations (name) values (${file})`;
      });
      if (log) console.log("applied", file);
    }
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  migrate(url).then(() => console.log("migrations up to date"));
}
