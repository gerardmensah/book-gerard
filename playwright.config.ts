import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const DB = `postgres://postgres@127.0.0.1:${process.env.LOCAL_DB_PORT || "54329"}/bookgerard_e2e`;

// End-to-end tests run the real app against a throwaway local database, in demo mode
// (mock payments, built-in map, messages logged to the notifications table).
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 60_000,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, ...devices["Pixel 7"] },
  webServer: {
    command: `npx tsx tests/e2e/prepare.ts && npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/public/status`,
    timeout: 240_000,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: DB,
      LIVE_BOOKINGS_ENABLED: "false",
      DEMO_AUTH_ENABLED: "true",
      DEMO_AUTH_SECRET: "e2e-only-secret-0123456789",
      NEXT_PUBLIC_APP_URL: `http://localhost:${PORT}`,
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      NEXT_PUBLIC_MAPBOX_TOKEN: "",
      STRIPE_SECRET_KEY: "",
      CRON_SECRET: "e2e-cron",
    },
  },
});
