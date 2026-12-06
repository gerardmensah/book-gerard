-- Compliance guards (London PHV rules) and Row Level Security.

-- ---------------------------------------------------------------- helpers (security definer so policies do not recurse)
create function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and deleted_at is null)
$$;
create function my_driver_id() returns uuid language sql stable security definer set search_path = public as $$
  select id from drivers where user_id = auth.uid()
$$;
create function my_business_id() returns uuid language sql stable security definer set search_path = public as $$
  select business_account_id from business_users where user_id = auth.uid()
$$;
-- A customer may see a driver only while that driver is on one of their bookings.
create function shares_booking_with_driver(d uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from bookings b
    where b.driver_id = d
      and (b.customer_id = auth.uid() or b.booked_by = auth.uid() or b.business_account_id = my_business_id())
  )
$$;
-- Live location is visible only while a trip is active.
create function can_track_driver(d uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from bookings b
    where b.driver_id = d
      and b.status in ('accepted','en_route','arrived','on_board')
      and (b.customer_id = auth.uid() or b.booked_by = auth.uid() or b.business_account_id = my_business_id())
  )
$$;
create function has_pending_offer(b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from booking_offers o where o.booking_id = b and o.driver_id = my_driver_id() and o.status = 'pending')
$$;

-- ---------------------------------------------------------------- driver eligibility
-- Only an approved driver with a verified, in-date PHV driver licence, vehicle licence
-- and insurance, plus an active vehicle, may go available or be dispatched.
create function driver_is_dispatchable(d uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from drivers where id = d and approval = 'approved')
    and exists (select 1 from vehicles where driver_id = d and active)
    and (
      select count(distinct doc_type) from driver_documents
      where driver_id = d and status = 'verified' and expires_on >= current_date
    ) = 3
$$;

create function guard_driver_status() returns trigger language plpgsql as $$
begin
  if new.status in ('available','busy') and (tg_op = 'INSERT' or old.status = 'offline' or new.approval <> old.approval) then
    if not driver_is_dispatchable(new.id) then
      raise exception 'DRIVER_NOT_ELIGIBLE: documents must be verified and in date, and the driver approved'
        using errcode = 'P0001';
    end if;
  end if;
  if new.approval <> 'approved' then new.status := 'offline'; end if;
  return new;
end $$;
create trigger drivers_guard_status before insert or update on drivers
  for each row execute function guard_driver_status();

-- ---------------------------------------------------------------- booking record rules
create function guard_booking() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'BOOKING_RECORDS_ARE_PERMANENT: bookings cannot be deleted' using errcode = 'P0001';
  end if;
  -- The record made at booking time must not be rewritten afterwards.
  if new.created_at <> old.created_at or new.reference <> old.reference
     or new.booking_source <> old.booking_source or new.is_demo <> old.is_demo
     or new.fare_quote_pence <> old.fare_quote_pence
     or new.pickup_address <> old.pickup_address or new.dropoff_address <> old.dropoff_address then
    raise exception 'BOOKING_RECORD_IMMUTABLE: the original booking record cannot be changed' using errcode = 'P0001';
  end if;
  -- No trip may start without a complete record: driver, vehicle and fare known first.
  if new.status in ('accepted','en_route','arrived','on_board','completed') then
    if new.driver_id is null or new.vehicle_id is null then
      raise exception 'BOOKING_INCOMPLETE: driver and vehicle must be recorded before the trip' using errcode = 'P0001';
    end if;
    if old.status in ('requested','scheduled','pending_payment') and not driver_is_dispatchable(new.driver_id) then
      raise exception 'DRIVER_NOT_ELIGIBLE: driver cannot be dispatched' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger bookings_guard before update or delete on bookings
  for each row execute function guard_booking();

-- Every booking and every change is written to the audit log by the database itself.
create function log_booking_event() returns trigger language plpgsql security definer set search_path = public as $$
declare
  actor uuid := coalesce(auth.uid(), nullif(current_setting('app.actor_id', true), '')::uuid);
  actor_role text := (select role from profiles where id = actor);
begin
  if tg_op = 'INSERT' then
    insert into booking_events (booking_id, event_type, actor_id, actor_role, data)
    values (new.id, 'booking_recorded', actor, coalesce(actor_role, 'system'), jsonb_build_object('record', to_jsonb(new)));
  elsif new.status is distinct from old.status or new.driver_id is distinct from old.driver_id
        or new.vehicle_id is distinct from old.vehicle_id or new.final_fare_pence is distinct from old.final_fare_pence then
    insert into booking_events (booking_id, event_type, actor_id, actor_role, data)
    values (new.id, case when new.status is distinct from old.status then 'status_' || new.status else 'booking_updated' end,
      actor, coalesce(actor_role, 'system'),
      jsonb_build_object('from', old.status, 'to', new.status, 'driver_id', new.driver_id, 'vehicle_id', new.vehicle_id,
        'fare_quote_pence', new.fare_quote_pence, 'final_fare_pence', new.final_fare_pence));
  end if;
  return new;
end $$;
create trigger bookings_audit after insert or update on bookings
  for each row execute function log_booking_event();

create function forbid_change() returns trigger language plpgsql as $$
begin
  raise exception 'AUDIT_LOG_IS_APPEND_ONLY: % on % is not allowed', tg_op, tg_table_name using errcode = 'P0001';
end $$;
create trigger booking_events_append_only before update or delete on booking_events
  for each row execute function forbid_change();
create trigger booking_events_no_truncate before truncate on booking_events
  for each statement execute function forbid_change();
create trigger bookings_no_truncate before truncate on bookings
  for each statement execute function forbid_change();

-- ---------------------------------------------------------------- RLS
alter table settings enable row level security;
alter table profiles enable row level security;
alter table drivers enable row level security;
alter table vehicles enable row level security;
alter table driver_documents enable row level security;
alter table driver_locations enable row level security;
alter table driver_location_history enable row level security;
alter table business_accounts enable row level security;
alter table business_users enable row level security;
alter table pricing_rules enable row level security;
alter table addons enable row level security;
alter table bookings enable row level security;
alter table booking_offers enable row level security;
alter table booking_events enable row level security;
alter table payments enable row level security;
alter table invoices enable row level security;
alter table ratings enable row level security;
alter table complaints enable row level security;
alter table complaint_notes enable row level security;
alter table saved_places enable row level security;
alter table notifications enable row level security;

-- The app server does every write after its own permission checks, using the service role.
-- Signed-in users get read access to their own rows only, plus a few safe self-service writes.
revoke all on all tables in schema public from anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant select on settings, addons, pricing_rules to anon;
grant select on all tables in schema public to authenticated;
grant update (full_name, phone, marketing_opt_in) on profiles to authenticated;
grant insert, update, delete on saved_places to authenticated;

create policy settings_read on settings for select using (true);
create policy addons_read on addons for select using (true);
create policy pricing_read on pricing_rules for select using (true);

create policy profiles_read on profiles for select to authenticated using (id = auth.uid() or is_admin());
create policy profiles_update_own on profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy drivers_read on drivers for select to authenticated
  using (user_id = auth.uid() or is_admin() or shares_booking_with_driver(id));
create policy vehicles_read on vehicles for select to authenticated
  using (driver_id = my_driver_id() or is_admin() or shares_booking_with_driver(driver_id));
create policy driver_documents_read on driver_documents for select to authenticated
  using (driver_id = my_driver_id() or is_admin());
create policy driver_locations_read on driver_locations for select to authenticated
  using (driver_id = my_driver_id() or is_admin() or can_track_driver(driver_id));
create policy driver_location_history_read on driver_location_history for select to authenticated
  using (driver_id = my_driver_id() or is_admin());

create policy business_accounts_read on business_accounts for select to authenticated
  using (id = my_business_id() or is_admin());
create policy business_users_read on business_users for select to authenticated
  using (business_account_id = my_business_id() or is_admin());

create policy bookings_read on bookings for select to authenticated using (
  customer_id = auth.uid()
  or booked_by = auth.uid()
  or (business_account_id is not null and business_account_id = my_business_id())
  or (driver_id is not null and driver_id = my_driver_id())
  or has_pending_offer(id)
  or is_admin()
);
create policy booking_offers_read on booking_offers for select to authenticated
  using (driver_id = my_driver_id() or is_admin());
create policy booking_events_read on booking_events for select to authenticated using (is_admin());

create policy payments_read on payments for select to authenticated using (
  is_admin() or exists (
    select 1 from bookings b where b.id = payments.booking_id
      and (b.customer_id = auth.uid() or b.booked_by = auth.uid()
        or (b.business_account_id is not null and b.business_account_id = my_business_id()))
  )
);
create policy invoices_read on invoices for select to authenticated
  using (business_account_id = my_business_id() or is_admin());
create policy ratings_read on ratings for select to authenticated
  using (customer_id = auth.uid() or driver_id = my_driver_id() or is_admin());
create policy complaints_read on complaints for select to authenticated
  using (user_id = auth.uid() or is_admin());
create policy complaint_notes_read on complaint_notes for select to authenticated using (is_admin());
create policy notifications_read on notifications for select to authenticated
  using (user_id = auth.uid() or is_admin());

create policy saved_places_all on saved_places for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------- realtime
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table driver_locations, bookings, booking_offers, drivers;
  end if;
end $$;
