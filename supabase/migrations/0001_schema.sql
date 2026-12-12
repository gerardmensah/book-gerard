-- Core schema (first shipped as "Book Gerard").
-- Money is stored in pence (integer). Times are timestamptz (UTC).
-- Designed for many drivers from day one, even though one driver is live at launch.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- settings (one row per deployment = one tenant)
create table settings (
  id int primary key default 1 check (id = 1),
  brand_name text not null default 'Book Gerard',
  brand_tagline text not null default 'by Mensah Labs',
  accent_color text not null default '#e0a526',
  operator_name text not null default 'Mensah Labs',
  tfl_operator_licence text not null default '',
  operating_centre_address text not null default '',
  support_phone text not null default '',
  support_email text not null default '',
  currency text not null default 'gbp',
  dispatch_mode text not null default 'single' check (dispatch_mode in ('single','multi')),
  offer_timeout_seconds int not null default 60 check (offer_timeout_seconds between 10 and 600),
  scheduled_assignment text not null default 'on_creation' check (scheduled_assignment in ('on_creation','auto_dispatch')),
  scheduled_dispatch_lead_minutes int not null default 30 check (scheduled_dispatch_lead_minutes between 5 and 240),
  default_commission_pct numeric(5,2) not null default 15 check (default_commission_pct between 0 and 100),
  auth_buffer_pct int not null default 25 check (auth_buffer_pct between 0 and 100),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- people
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'customer' check (role in ('customer','driver','hotel_account','admin')),
  full_name text not null default '',
  email text,
  phone text,
  stripe_customer_id text,
  marketing_opt_in boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table drivers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references profiles(id) on delete restrict,
  display_name text not null,
  phv_licence_number text not null default '',
  approval text not null default 'pending' check (approval in ('pending','approved','suspended')),
  status text not null default 'offline' check (status in ('offline','available','busy')),
  commission_pct numeric(5,2) check (commission_pct between 0 and 100),
  stripe_connect_account_id text,
  payouts_enabled boolean not null default false,
  created_at timestamptz not null default now()
);

-- Single-driver mode sends every request to this driver (Gerard at launch).
alter table settings add column primary_driver_id uuid references drivers(id) on delete set null;

create table vehicles (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references drivers(id) on delete restrict,
  make text not null,
  model text not null,
  colour text not null,
  registration text not null,
  vehicle_licence_number text not null default '',
  seats int not null default 4 check (seats between 1 and 16),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index vehicles_driver_idx on vehicles(driver_id);

create table driver_documents (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references drivers(id) on delete restrict,
  doc_type text not null check (doc_type in ('phv_driver_licence','vehicle_licence','insurance')),
  file_path text not null,
  file_name text not null default '',
  expires_on date not null,
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  verified_by uuid references profiles(id),
  verified_at timestamptz,
  notes text not null default '',
  alerts_sent int[] not null default '{}',
  created_at timestamptz not null default now()
);
create index driver_documents_driver_idx on driver_documents(driver_id, doc_type);

create table driver_locations (
  driver_id uuid primary key references drivers(id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  heading real,
  speed real,
  accuracy real,
  updated_at timestamptz not null default now()
);

create table driver_location_history (
  id bigint generated always as identity primary key,
  driver_id uuid not null references drivers(id) on delete cascade,
  booking_id uuid,
  lat double precision not null,
  lng double precision not null,
  recorded_at timestamptz not null default now()
);
create index driver_location_history_idx on driver_location_history(driver_id, recorded_at desc);

-- ---------------------------------------------------------------- business (hotel) accounts
create table business_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  billing_email text not null default '',
  billing_address text not null default '',
  credit_terms_days int not null default 30 check (credit_terms_days between 0 and 120),
  credit_limit_pence int not null default 0 check (credit_limit_pence >= 0),
  on_account_enabled boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table business_users (
  id uuid primary key default gen_random_uuid(),
  business_account_id uuid not null references business_accounts(id) on delete cascade,
  user_id uuid not null unique references profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- pricing
create table pricing_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Standard',
  active boolean not null default true,
  base_fare_pence int not null default 400 check (base_fare_pence >= 0),
  per_mile_pence int not null default 220 check (per_mile_pence >= 0),
  per_minute_pence int not null default 30 check (per_minute_pence >= 0),
  minimum_fare_pence int not null default 900 check (minimum_fare_pence >= 0),
  waiting_free_minutes int not null default 5 check (waiting_free_minutes >= 0),
  waiting_per_minute_pence int not null default 50 check (waiting_per_minute_pence >= 0),
  night_multiplier numeric(4,2) not null default 1.25 check (night_multiplier >= 1),
  night_start time not null default '22:00',
  night_end time not null default '05:00',
  -- [{code,name,lat,lng,radius_m,pickup_pence,dropoff_pence}]
  airport_surcharges jsonb not null default '[]',
  updated_at timestamptz not null default now()
);
create unique index pricing_rules_one_active on pricing_rules(active) where active;

create table addons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text not null default '',
  price_pence int not null default 0 check (price_pence >= 0),
  active boolean not null default true
);

-- ---------------------------------------------------------------- bookings
create table bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('BG-' || upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 8))),
  -- who
  customer_id uuid references profiles(id) on delete set null,
  booked_by uuid references profiles(id) on delete set null,
  business_account_id uuid references business_accounts(id) on delete restrict,
  passenger_name text not null check (length(trim(passenger_name)) > 0),
  passenger_phone text not null default '',
  passenger_email text not null default '',
  -- where / when
  pickup_address text not null check (length(trim(pickup_address)) > 0),
  pickup_lat double precision not null,
  pickup_lng double precision not null,
  dropoff_address text not null check (length(trim(dropoff_address)) > 0),
  dropoff_lat double precision not null,
  dropoff_lng double precision not null,
  extra_stop_address text,
  is_scheduled boolean not null default false,
  pickup_time timestamptz not null,
  passengers int not null default 1 check (passengers between 1 and 16),
  luggage int not null default 0 check (luggage between 0 and 20),
  notes text not null default '',
  addons jsonb not null default '[]',
  -- quote
  distance_m int not null check (distance_m >= 0),
  duration_s int not null check (duration_s >= 0),
  fare_quote_pence int not null check (fare_quote_pence > 0),
  fare_breakdown jsonb not null default '{}',
  -- outcome
  waiting_seconds int not null default 0,
  extra_stops int not null default 0,
  final_fare_pence int,
  final_breakdown jsonb,
  -- assignment
  status text not null default 'requested' check (status in
    ('pending_payment','requested','scheduled','accepted','en_route','arrived','on_board','completed','cancelled','unfulfilled')),
  driver_id uuid references drivers(id) on delete restrict,
  vehicle_id uuid references vehicles(id) on delete restrict,
  -- compliance
  booking_source text not null check (booking_source in ('app','hotel_portal','admin')),
  payment_method text not null default 'card' check (payment_method in ('card','account')),
  is_demo boolean not null default true,
  confirmation jsonb,
  cancel_reason text,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  en_route_at timestamptz,
  arrived_at timestamptz,
  on_board_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz
);
create index bookings_customer_idx on bookings(customer_id, created_at desc);
create index bookings_driver_idx on bookings(driver_id, created_at desc);
create index bookings_business_idx on bookings(business_account_id, created_at desc);
create index bookings_status_idx on bookings(status, pickup_time);

create table booking_offers (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id) on delete restrict,
  driver_id uuid not null references drivers(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','accepted','declined','expired','withdrawn')),
  offered_at timestamptz not null default now(),
  expires_at timestamptz not null,
  responded_at timestamptz
);
create index booking_offers_driver_idx on booking_offers(driver_id, status);
create index booking_offers_booking_idx on booking_offers(booking_id);
create unique index booking_offers_one_pending on booking_offers(booking_id) where status = 'pending';

-- Append-only audit log. See 0002 for the triggers that fill and protect it.
create table booking_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references bookings(id) on delete restrict,
  event_type text not null,
  actor_id uuid,
  actor_role text,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index booking_events_booking_idx on booking_events(booking_id, id);

create table payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id) on delete restrict,
  provider text not null check (provider in ('stripe','mock','account')),
  provider_ref text,
  status text not null default 'pending' check (status in ('pending','authorised','captured','cancelled','failed','invoiced')),
  amount_authorised_pence int not null default 0,
  amount_captured_pence int not null default 0,
  commission_pence int not null default 0,
  driver_payout_pence int not null default 0,
  transfer_ref text,
  receipt_number text unique,
  receipt_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index payments_booking_idx on payments(booking_id);

create table invoices (
  id uuid primary key default gen_random_uuid(),
  business_account_id uuid not null references business_accounts(id) on delete restrict,
  number text not null unique,
  period_start date not null,
  period_end date not null,
  lines jsonb not null default '[]',
  total_pence int not null default 0,
  status text not null default 'issued' check (status in ('issued','paid','void')),
  issued_at timestamptz not null default now(),
  due_on date not null,
  paid_at timestamptz,
  unique (business_account_id, period_start, period_end)
);

create table ratings (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references bookings(id) on delete restrict,
  customer_id uuid references profiles(id) on delete set null,
  driver_id uuid references drivers(id) on delete set null,
  stars int not null check (stars between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now()
);

-- Complaints and lost property share one table (kind).
create table complaints (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('CP-' || upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 8))),
  kind text not null default 'complaint' check (kind in ('complaint','lost_property')),
  booking_id uuid references bookings(id) on delete set null,
  user_id uuid references profiles(id) on delete set null,
  contact_name text not null default '',
  contact_details text not null default '',
  description text not null check (length(trim(description)) > 0),
  status text not null default 'open' check (status in ('open','investigating','resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table complaint_notes (
  id bigint generated always as identity primary key,
  complaint_id uuid not null references complaints(id) on delete cascade,
  author_id uuid references profiles(id) on delete set null,
  note text not null,
  created_at timestamptz not null default now()
);

create table saved_places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  label text not null,
  address text not null,
  lat double precision not null,
  lng double precision not null,
  created_at timestamptz not null default now()
);

-- Outbox / log of every email and SMS.
create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid references profiles(id) on delete set null,
  booking_id uuid references bookings(id) on delete set null,
  channel text not null check (channel in ('email','sms')),
  recipient text not null,
  template text not null,
  subject text not null default '',
  body text not null,
  status text not null default 'logged' check (status in ('logged','sent','failed')),
  provider_ref text,
  error text,
  created_at timestamptz not null default now()
);
create index notifications_booking_idx on notifications(booking_id);

-- New auth user -> profile row. Role is always 'customer' here; only an admin can raise it.
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, phone, full_name)
  values (new.id, new.email, new.phone, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

insert into settings (id) values (1) on conflict do nothing;
