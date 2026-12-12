-- Price beat: a customer shows a price from another app (screenshot or typed) and we try to beat it.
alter table settings add column price_beat_enabled boolean not null default true;
alter table settings add column price_beat_pct int not null default 10 check (price_beat_pct between 0 and 50);
-- We never go below this share of our own normal fare, whatever price is shown to us.
alter table settings add column price_beat_floor_pct int not null default 75 check (price_beat_floor_pct between 30 and 100);

create table price_matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  source text not null check (source in ('screenshot','typed')),
  provider text not null default '',
  competitor_pence int not null check (competitor_pence between 300 and 50000),
  pickup_text text not null default '',
  dropoff_text text not null default '',
  booking_id uuid references bookings(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes'
);
create index price_matches_user_idx on price_matches(user_id, created_at desc);
-- Server only: no policies, so the browser (anon / signed-in keys) can never read or write this table.
alter table price_matches enable row level security;

alter table bookings add column price_match_id uuid references price_matches(id) on delete set null;
alter table bookings add column price_match_discount_pence int not null default 0 check (price_match_discount_pence >= 0);
grant all on price_matches to service_role;
