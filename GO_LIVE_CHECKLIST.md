# Go-live checklist

Do **not** set `LIVE_BOOKINGS_ENABLED=true` until every box is ticked.
Taking a private hire booking in London without an operator licence is a criminal offence.

## Legal

- [ ] TfL private hire **operator** licence granted
- [ ] Operator licence number entered in Admin → Settings
- [ ] Operating centre address entered (must match the licence)
- [ ] Hire and reward insurance confirmed, and uploaded in Driver → Documents
- [ ] PCO driver licence, vehicle (PHV) licence and MOT uploaded and marked verified
- [ ] ICO registration done (data protection fee paid)
- [ ] Privacy policy reviewed by a solicitor
- [ ] Terms reviewed by a solicitor
- [ ] Complaints and lost property process agreed, contact details in Settings

## Services

- [ ] Supabase: sign-in by email and phone tested with real people
- [ ] Mapbox token set. Check 5 real routes: are distance and price sensible?
- [ ] Stripe: full test ride with a test card (hold, capture, receipt, cancel)
- [ ] Stripe **live** keys set, live webhook added
- [ ] Resend: domain verified, confirmation email arrives
- [ ] Twilio: SMS arrives on a UK mobile
- [ ] `DEMO_AUTH_ENABLED=false` and demo users removed from the database
- [ ] `CRON_SECRET` set; cron is running (Cloudflare dashboard → Triggers)
- [ ] Cloudflare rate-limit rules added

## Checks

- [ ] Prices in Admin → Pricing are your real prices
- [ ] Driver app tested on your own phone for a full day (GPS, battery)
- [ ] One real end-to-end ride with a friend using a real card, then refunded
- [ ] Booking export opens and shows all TfL fields
- [ ] Database backups on (Supabase paid plan has daily backups)

## Switch on

- [ ] Set `LIVE_BOOKINGS_ENABLED=true` and deploy
- [ ] Demo banner is gone
- [ ] Make one live booking yourself and check the record
