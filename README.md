# Book Gerard – by Mensah Labs

A private hire booking app for a London PCO driver. One driver at launch. Built to grow to a small fleet and to be re-branded for other drivers.

**Status: demo mode.** The app will not take real bookings until `LIVE_BOOKINGS_ENABLED=true` **and** the TfL operator licence number is entered. See [GO_LIVE_CHECKLIST.md](GO_LIVE_CHECKLIST.md).

## What is in the box

| Area | Where | What it does |
|---|---|---|
| Customer app | `/` | Live driver on a map, fare estimate, ride now or book ahead, card payment, live tracking, rating, receipts |
| Driver app (installable PWA) | `/driver` | Go available / offline, GPS every 5s, accept or decline jobs, trip buttons, waiting timer, earnings, documents |
| Hotel portal | `/business` | Book for a guest, pay now or on account, monthly statement, PDF invoice |
| Admin | `/admin` | Live map, bookings + CSV, pricing, drivers and documents, hotels and invoices, complaints, payouts, settings, compliance exports |

## Tech

- Next.js (App Router, TypeScript, Tailwind), deployed to Cloudflare Workers with OpenNext.
- Supabase: Postgres, Auth (email magic link + phone code), Realtime, Storage. Row Level Security on every table.
- Mapbox (behind a small adapter in `src/lib/maps`).
- Stripe (authorise at booking, capture at trip end). Stripe Connect Express ready for extra drivers.
- Resend (email) + Twilio (SMS) behind one service in `src/lib/notifications`.

Why some choices were made: see [DECISIONS.md](DECISIONS.md).

---

## 1. Run it on your own computer (no accounts needed)

You need Node.js 22+ and PostgreSQL 16 installed.

```bash
npm install
cp .env.example .env        # then edit .env as below
npm run db:local            # starts a local database, prints its URL
npm run db:migrate          # creates the tables
npm run db:seed -- --demo   # demo driver, customers, hotels, bookings
npm run dev                 # open http://localhost:3000
```

For local use, set these in `.env` and leave the Supabase, Mapbox, Stripe, Resend and Twilio lines **empty**:

```
DATABASE_URL=postgres://postgres@127.0.0.1:54329/bookgerard
DEMO_AUTH_ENABLED=true
DEMO_AUTH_SECRET=any-long-random-text-here
```

With the keys empty the app uses:

- a rough built-in map (straight-line distances – **not good enough for real fares**),
- mock payments (no card is touched),
- messages written to the `notifications` table instead of being sent,
- one-tap demo sign-in at `/login`.

Demo sign-ins: Gerard (operator + driver), Kwame (driver), Amara and Tom (customers), two hotel staff.

## 2. Tests

```bash
npm run check      # lint + type-check + unit tests + database/RLS tests (needs local Postgres)
npm run test:e2e   # Playwright: full booking flow in a real browser
git config core.hooksPath .githooks   # once: run the checks before every commit
```

- `tests/unit` – fare engine, dispatch, permissions, document rules, TfL confirmation text.
- `tests/db` – RLS (customers see only their bookings, hotels only theirs, drivers only assigned trips), audit log rules, and the whole booking flow through the service layer.
- `tests/e2e` – customer books → driver accepts → trip completes → payment captured → receipt sent. Plus hotel and admin flows.

## 3. Set up the real services

Do these in order. Use **test** keys everywhere first.

### 3.1 Supabase (database, sign-in, files)

1. Create a project at supabase.com. Pick the **London (eu-west-2)** region.
2. Project Settings → Database → Connection string → **Transaction pooler**. Copy it into `DATABASE_URL`.
3. Project Settings → API. Copy the URL into `NEXT_PUBLIC_SUPABASE_URL`, the anon key into `NEXT_PUBLIC_SUPABASE_ANON_KEY`, the service role key into `SUPABASE_SERVICE_ROLE_KEY`.
4. Create the tables: `npm run db:migrate`. (Do **not** run `supabase/local/auth_shim.sql` on Supabase. It is for local use only.)
5. Create your operator account: set `SEED_ADMIN_EMAIL` to your real email, then `npm run db:seed` (no `--demo`).
6. Authentication → URL Configuration: set Site URL to your app URL, and add `https://YOUR-APP/auth/callback` to Redirect URLs.
7. Authentication → Providers → **Phone**: turn on and enter your Twilio details (for text-message sign-in codes).
8. Authentication → Emails → SMTP: add Resend's SMTP details so magic links come from your domain.
9. Database → Replication: check `driver_locations`, `bookings`, `booking_offers`, `drivers` are in the `supabase_realtime` publication (the migration adds them).

### 3.2 Mapbox

1. Create an account at mapbox.com. Copy the default public token into `NEXT_PUBLIC_MAPBOX_TOKEN`.
2. In the token settings, restrict it to your app's URL.

### 3.3 Stripe

1. Dashboard → Developers → API keys. Copy the **test** keys into `STRIPE_SECRET_KEY` and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
2. Developers → Webhooks → add endpoint `https://YOUR-APP/api/stripe/webhook` with events `payment_intent.amount_capturable_updated`, `payment_intent.payment_failed`, `account.updated`. Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.
3. For extra drivers later: turn on **Connect** (Express accounts).
4. Test card: `4242 4242 4242 4242`, any future date, any CVC.

While `LIVE_BOOKINGS_ENABLED=false` the app **refuses live Stripe keys**. That is on purpose.

### 3.4 Resend (email)

1. Create an account at resend.com and verify your domain.
2. Create an API key → `RESEND_API_KEY`. Set `EMAIL_FROM`, e.g. `Book Gerard <bookings@yourdomain.co.uk>`.

### 3.5 Twilio (SMS)

1. Create an account at twilio.com and buy a UK number (or register an alphanumeric sender ID).
2. Copy the Account SID, Auth Token and number into `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`.

## 4. Deploy to Cloudflare

```bash
npx wrangler login
npm run cf:build            # checks the build works
# Set each secret (repeat for every name in .env.example that is a key or password):
npx wrangler secret put DATABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put STRIPE_SECRET_KEY
npx wrangler secret put STRIPE_WEBHOOK_SECRET
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put TWILIO_AUTH_TOKEN
npx wrangler secret put CRON_SECRET
npx wrangler secret put DEMO_AUTH_SECRET
npm run cf:deploy
```

Non-secret values (`NEXT_PUBLIC_*`, `EMAIL_FROM`, `TWILIO_ACCOUNT_SID`, `TWILIO_FROM_NUMBER`, `LIVE_BOOKINGS_ENABLED`) go in the `vars` block of `wrangler.jsonc`.

**Important:** `NEXT_PUBLIC_*` values are baked in at build time. They must also be in `.env` (or your CI environment) when you run `npm run cf:build` / `cf:deploy`.

Notes:

- The cron trigger in `wrangler.jsonc` calls `/api/cron/tick` every minute. It handles offer timeouts, scheduled-ride dispatch and document expiry alerts.
- The worker is about 2.8 MB compressed. The Cloudflare free plan limit is 3 MB. It fits today, but only just. Plan for the Workers Paid plan (about $5 a month).
- Recommended: create a Hyperdrive config for the database (see the comment in `wrangler.jsonc`).
- Add a Cloudflare rate-limiting rule for `/api/geocode`, `/api/quote` and `/api/complaints` (they are public).

## 5. Re-brand for another driver (white-label)

1. Deploy the same code to a new Cloudflare worker with a new Supabase project.
2. Admin → Settings: brand name, tagline, accent colour, operator details, licence number.
3. Admin → Pricing: their prices.
4. Optional: change the base colours in `src/theme.ts` and re-make the icons with `node scripts/make-icons.mjs`.

One deployment = one operator. Each operator's data is in its own database.

## Project map

```
supabase/migrations/   database schema, RLS, compliance triggers
supabase/local/        local-only stand-in for Supabase's auth schema
scripts/               local-db, migrate, seed, make-icons
src/theme.ts           the single theme file
src/lib/fare.ts        fare engine (pure)
src/lib/dispatch.ts    dispatch rules (pure)
src/lib/permissions.ts permission + document rules (pure)
src/lib/services/      bookings, driver, admin, account logic
src/lib/maps|payments|notifications/   provider adapters
src/app/               pages and API routes
tests/                 unit, db (RLS + flow), e2e (Playwright)
```
