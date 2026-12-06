// Builds a clean test database (bookgerard_test) on the local Postgres before the test run.
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { migrate } from "../../scripts/migrate";
import { seed } from "../../scripts/seed";

const PORT = process.env.LOCAL_DB_PORT || "54329";
const ADMIN = `postgres://postgres@127.0.0.1:${PORT}/postgres`;
export const TEST_URL = `postgres://postgres@127.0.0.1:${PORT}/bookgerard_test`;

export async function resetTestDb(name = "bookgerard_test") {
  execSync("bash scripts/local-db.sh", { stdio: "ignore" });
  const admin = postgres(ADMIN, { max: 1, onnotice: () => {} });
  await admin.unsafe(`drop database if exists ${name} with (force)`);
  await admin.unsafe(`create database ${name}`);
  await admin.end();
  const url = `postgres://postgres@127.0.0.1:${PORT}/${name}`;
  const db = postgres(url, { max: 1, onnotice: () => {} });
  await db.unsafe(fs.readFileSync(path.join(process.cwd(), "supabase/local/auth_shim.sql"), "utf8"));
  await db.end();
  for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SEED_ADMIN_EMAIL"]) delete process.env[k];
  await migrate(url, false);
  await seed(url, { demo: true, log: false });
  return url;
}

export default async function setup() {
  process.env.DATABASE_URL = await resetTestDb();
  for (const k of ["LIVE_BOOKINGS_ENABLED", "STRIPE_SECRET_KEY", "NEXT_PUBLIC_MAPBOX_TOKEN", "MAPBOX_SERVER_TOKEN", "RESEND_API_KEY", "TWILIO_ACCOUNT_SID"]) delete process.env[k];
}
