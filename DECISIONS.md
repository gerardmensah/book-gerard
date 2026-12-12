# Decisions

Choices made while building, and why. Newest concerns first.

## Not tested with real accounts

No keys were available during the build. These parts are written but have **not** been run against the real service:

- Supabase Auth (magic link, phone code), Realtime and Storage
- Mapbox (search, routes, live map)
- Stripe (real card hold and capture, webhook, Connect)
- Resend and Twilio

What was tested: the database, RLS, fare engine, dispatch, the full booking flow with mock payments, and the Cloudflare build running locally. Test each real service with test keys before go-live.

## Database access: direct Postgres, not the Supabase JS client

- The server talks to Postgres directly (`postgres.js`).
- Reads run as the signed-in user, so Row Level Security applies (`asUser`).
- Writes run as the service role after permission checks in TypeScript (`asService`). Browsers can never write to booking tables.
- Why: every multi-step action (book, dispatch, capture) needs one transaction. It also lets tests run real RLS on a plain local Postgres.
- Supabase is still used for Auth, Realtime and Storage.

## One operator per deployment

- Branding, operator details and dispatch settings live in one `settings` row.
- White-label = new deployment + new database. Simple, and each operator's data is fully separate.
- Not built: many operators in one database.

## Gerard is admin and driver in one account

- Role `admin` plus a row in `drivers`. One sign-in for everything.
- `settings.primary_driver_id` says who gets jobs in single-driver mode.

## Payments

- Card hold = estimate + 25% (`auth_buffer_pct`), to cover waiting time and extras.
- The final charge can never be more than the hold. If the fare goes over, it is capped and logged (`capture_capped`).
- Card holds expire after about 7 days. A ride booked further ahead needs a different flow (save card, charge later). **Not built.** Keep advance bookings under 6 days for now, or ask for this to be added.
- Live Stripe keys are refused while `LIVE_BOOKINGS_ENABLED=false`.
- Driver payouts: Stripe Connect accounts can be created. Payouts are a report, not automatic transfers. Pay drivers by hand at first.

## Live updates

- Screens poll every few seconds. They also refresh at once on a Supabase Realtime event when Supabase is set up.
- Polling always works. Realtime makes it faster.

## Driver GPS

- Sent every 5 seconds while available or on a trip. Stops when offline.
- It is a web app (PWA). On iPhone, GPS stops when the screen locks or the app is in the background. The app holds a screen wake lock to help. **A driver must keep the app open on screen.** A native app would fix this; that is a later project.

## Demo mode

- With no keys: built-in rough map, mock payments, messages saved but not sent, one-tap sign-in.
- One-tap sign-in only works when `DEMO_AUTH_ENABLED=true` **and** live bookings are off.
- The built-in map uses straight-line distance × 1.35. Not accurate. Never price real rides with it.

## Compliance

- A booking row is written, with all TfL fields, before a driver is offered the job.
- Bookings cannot be deleted. Original booking details cannot be changed. Enforced in the database.
- Every change is written to `booking_events`. That table cannot be edited or deleted.
- A trip cannot start without a driver and vehicle whose documents are verified and in date.
- Records are kept at least 12 months. Nothing auto-deletes them. Export from Admin → Compliance.
- No street-hail feature. Every ride starts as a booking.

## GDPR

- Account delete removes personal details from the profile. Booking records stay (the law needs them kept), with the name anonymised where allowed. **Ask your solicitor to confirm this.**
- Privacy and terms pages are placeholders marked for a solicitor.
- Customers see driver location only during their own active trip.

## Not built

- Rate limiting. Use Cloudflare rules (see README).
- Automatic refunds, tips, promo codes, multi-stop trips.
- Native iOS/Android apps.
- Automatic VAT handling on invoices. Check with your accountant.

## Git history

- The plan asked for one commit per phase. Phases 1–4 are one commit, phases 5–8 another. The code was checked (lint, types, tests) before each.

## Static files from KV (fallback deploy)

- `npm run cf:deploy:kv` deploys with static files in a Cloudflare KV store (`wrangler.kv.jsonc`).
- Why: the normal Workers Assets upload could not be used from the cloud session that did the first deploy.
- `npm run cf:deploy` (Workers Assets) still works from a normal computer and is the better choice there.

## Price beat (other-app price)

- Customers send a screenshot of another app's price, or type the price. We go a set % under it (default 10%).
- We never go below a floor (default 75% of our own fare). This is the guard against fake screenshots and typed prices: the most anyone can take off is a quarter.
- Only the ride is matched. Add-ons, waiting time and extra stops are charged as normal.
- A shown price works once, for 30 minutes, for the person who sent it. Max 8 checks an hour each.
- Screenshots are read by Claude (`ANTHROPIC_API_KEY`). The picture is not stored; only the price, app name and place names are kept.
- With no key set, the screenshot button is hidden and customers type the price.
- The app wording says "another app", not a brand name. Get legal advice before advertising against a named competitor.
- Not tested with a real key or a real screenshot yet.
