import { asService, j, type Tx } from "../db";
import { AppError, env } from "../env";
import { notify } from "../notifications";
import { simple } from "../notifications/templates";
import { formatPence } from "../fare";

// Admin (operator) queries and actions. Callers must have checked the admin role first.

export type BookingFilters = { status?: string; from?: string; to?: string; q?: string; source?: string; driver?: string; limit?: number };

const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function listBookings(f: BookingFilters, tx?: Tx) {
  const run = (t: Tx) => t`
    select b.id, b.reference, b.created_at, b.pickup_time, b.status, b.passenger_name, b.passenger_phone, b.pickup_address, b.dropoff_address,
      b.fare_quote_pence, b.final_fare_pence, b.booking_source, b.payment_method, b.is_demo, b.is_scheduled, b.driver_id,
      d.display_name as driver_name, v.registration as vehicle_registration, v.make || ' ' || v.model as vehicle,
      ba.name as business_name, p.status as payment_status,
      exists (select 1 from booking_offers o where o.booking_id = b.id and o.status = 'pending') as has_offer
    from bookings b
    left join drivers d on d.id = b.driver_id
    left join vehicles v on v.id = b.vehicle_id
    left join business_accounts ba on ba.id = b.business_account_id
    left join payments p on p.booking_id = b.id
    where (${f.status || null}::text is null or b.status = ${f.status || null})
      and (${f.source || null}::text is null or b.booking_source = ${f.source || null})
      and (${f.driver || null}::uuid is null or b.driver_id = ${f.driver || null}::uuid)
      and (${isDate(f.from) ? f.from! : null}::date is null or b.pickup_time >= ${isDate(f.from) ? f.from! : null}::date)
      and (${isDate(f.to) ? f.to! : null}::date is null or b.pickup_time < ${isDate(f.to) ? f.to! : null}::date + 1)
      and (${f.q || null}::text is null or b.reference ilike ${"%" + (f.q ?? "") + "%"} or b.passenger_name ilike ${"%" + (f.q ?? "") + "%"}
        or b.pickup_address ilike ${"%" + (f.q ?? "") + "%"} or b.dropoff_address ilike ${"%" + (f.q ?? "") + "%"})
    order by b.created_at desc
    limit ${Math.min(f.limit ?? 200, 20000)}`;
  return tx ? run(tx) : asService(run);
}

/** The statutory booking record, one row per booking, for export. */
export async function bookingRecordsExport(f: BookingFilters) {
  return asService((tx) => tx`
    select b.reference, b.created_at as booking_made_at, b.booking_source as how_booked, b.passenger_name, b.passenger_phone,
      b.pickup_time, b.pickup_address, b.dropoff_address as destination, b.extra_stop_address,
      d.display_name as driver_name, d.phv_licence_number as driver_phv_licence,
      v.make as vehicle_make, v.model as vehicle_model, v.colour as vehicle_colour, v.registration as vehicle_registration, v.vehicle_licence_number,
      round(b.fare_quote_pence / 100.0, 2) as fare_quoted_gbp, round(b.final_fare_pence / 100.0, 2) as fare_charged_gbp,
      b.payment_method, b.status, b.accepted_at, b.on_board_at as trip_started_at, b.completed_at, b.cancelled_at, b.cancel_reason,
      ba.name as business_account, b.is_demo
    from bookings b
    left join drivers d on d.id = b.driver_id
    left join vehicles v on v.id = b.vehicle_id
    left join business_accounts ba on ba.id = b.business_account_id
    where (${isDate(f.from) ? f.from! : null}::date is null or b.created_at >= ${isDate(f.from) ? f.from! : null}::date)
      and (${isDate(f.to) ? f.to! : null}::date is null or b.created_at < ${isDate(f.to) ? f.to! : null}::date + 1)
      and (${f.status || null}::text is null or b.status = ${f.status || null})
    order by b.created_at`);
}

export async function auditExport(f: BookingFilters) {
  return asService((tx) => tx`
    select e.id, e.created_at, b.reference, e.event_type, e.actor_role, e.actor_id, e.data
    from booking_events e join bookings b on b.id = e.booking_id
    where (${isDate(f.from) ? f.from! : null}::date is null or e.created_at >= ${isDate(f.from) ? f.from! : null}::date)
      and (${isDate(f.to) ? f.to! : null}::date is null or e.created_at < ${isDate(f.to) ? f.to! : null}::date + 1)
    order by e.id`);
}

export async function complaintsExport(kind: "complaint" | "lost_property") {
  return asService((tx) => tx`
    select c.reference, c.created_at, c.kind, c.status, c.contact_name, c.contact_details, b.reference as booking_reference, c.description, c.resolved_at,
      (select string_agg(to_char(n.created_at, 'YYYY-MM-DD HH24:MI') || ': ' || n.note, ' | ' order by n.id) from complaint_notes n where n.complaint_id = c.id) as notes
    from complaints c left join bookings b on b.id = c.booking_id where c.kind = ${kind} order by c.created_at`);
}

export async function getBookingDetail(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return asService(async (tx) => {
    const [b] = await tx`
      select b.*, d.display_name as driver_name, d.phv_licence_number, v.make, v.model, v.colour, v.registration, ba.name as business_name
      from bookings b left join drivers d on d.id = b.driver_id left join vehicles v on v.id = b.vehicle_id
      left join business_accounts ba on ba.id = b.business_account_id where b.id = ${id}`;
    if (!b) return null;
    const events = await tx`select e.id, e.created_at, e.event_type, e.actor_role, e.data, p.full_name as actor_name from booking_events e left join profiles p on p.id = e.actor_id where e.booking_id = ${id} order by e.id`;
    const [payment] = await tx`select * from payments where booking_id = ${id}`;
    const notifications = await tx`select created_at, channel, recipient, template, status from notifications where booking_id = ${id} order by id`;
    const drivers = await tx`select id, display_name, status, driver_is_dispatchable(id) as eligible from drivers where approval = 'approved' order by display_name`;
    return { booking: b, events, payment: payment ?? null, notifications, drivers };
  });
}

export async function liveOverview() {
  return asService(async (tx) => {
    const drivers = await tx`
      select d.id, d.display_name, d.status, l.lat, l.lng, l.updated_at
      from drivers d left join driver_locations l on l.driver_id = d.id where d.approval = 'approved' order by d.display_name`;
    const trips = await tx`
      select b.id, b.reference, b.status, b.passenger_name, b.pickup_address, b.dropoff_address, b.pickup_lat, b.pickup_lng, b.dropoff_lat, b.dropoff_lng,
        b.pickup_time, d.display_name as driver_name,
        exists (select 1 from booking_offers o where o.booking_id = b.id and o.status = 'pending') as has_offer
      from bookings b left join drivers d on d.id = b.driver_id
      where b.status in ('requested','accepted','en_route','arrived','on_board') and (b.status <> 'accepted' or b.pickup_time < now() + interval '2 hours')
      order by b.pickup_time`;
    return { drivers, trips };
  });
}

export async function dashboardAlerts() {
  return asService(async (tx) => {
    const [c] = await tx`
      select
        (select count(*) from bookings b where b.status = 'requested' and not exists (select 1 from booking_offers o where o.booking_id = b.id and o.status = 'pending'))::int as need_driver,
        (select count(*) from complaints where status <> 'resolved')::int as open_complaints,
        (select count(*) from driver_documents where status = 'pending')::int as docs_to_verify,
        (select count(*) from drivers where approval = 'pending')::int as drivers_to_approve,
        (select count(*) from bookings where created_at >= date_trunc('day', now()))::int as bookings_today,
        (select coalesce(sum(amount_captured_pence), 0) from payments where status = 'captured' and updated_at >= date_trunc('day', now()))::int as taken_today`;
    const expiring = await tx`
      select d.display_name, dd.doc_type, dd.expires_on::text as expires_on, (dd.expires_on - current_date) as days_left
      from driver_documents dd join drivers d on d.id = dd.driver_id
      where dd.status = 'verified' and dd.expires_on <= current_date + 30
        and not exists (select 1 from driver_documents n where n.driver_id = dd.driver_id and n.doc_type = dd.doc_type and n.status = 'verified' and n.expires_on > dd.expires_on)
      order by dd.expires_on`;
    return { counts: c, expiring };
  });
}

// ---------------------------------------------------------------- users
/** Finds a user by email, or creates one (Supabase Auth admin API; direct insert on the local shim). */
export async function ensureUserByEmail(tx: Tx, email: string, name: string): Promise<string> {
  const clean = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) throw new AppError("invalid", "Enter a valid email address.");
  const [p] = await tx`select id from profiles where lower(email) = ${clean}`;
  if (p) return p.id;
  if (env.supabaseUrl && env.supabaseServiceKey) {
    const r = await fetch(`${env.supabaseUrl}/auth/v1/admin/users`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.supabaseServiceKey}`, apikey: env.supabaseServiceKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email: clean, email_confirm: true, user_metadata: { full_name: name } }),
    });
    const data = (await r.json().catch(() => ({}))) as { id?: string; msg?: string };
    if (!r.ok || !data.id) throw new AppError("invite_failed", `Could not create that user: ${data.msg ?? r.status}`, 502);
    await tx`insert into profiles (id, email, full_name) values (${data.id}, ${clean}, ${name}) on conflict (id) do update set full_name = excluded.full_name`;
    return data.id;
  }
  const [u] = await tx`insert into auth.users (email, raw_user_meta_data) values (${clean}, ${j({ full_name: name })}::text::jsonb) returning id`;
  return u.id;
}

// ---------------------------------------------------------------- invoices
export function monthRange(month: string): { start: string; end: string } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new AppError("invalid", "Choose a month.");
  const [y, m] = month.split("-").map(Number);
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { start: `${month}-01`, end };
}

/** Monthly statement lines: completed on-account rides in the month (London time). */
export async function statementLines(tx: Tx, businessId: string, month: string) {
  const { start, end } = monthRange(month);
  return tx`
    select b.id, b.reference, b.completed_at, b.passenger_name, b.pickup_address, b.dropoff_address, coalesce(b.final_fare_pence, b.fare_quote_pence) as pence,
      p.full_name as booked_by_name
    from bookings b left join profiles p on p.id = b.booked_by
    where b.business_account_id = ${businessId} and b.payment_method = 'account' and b.status = 'completed'
      and (b.completed_at at time zone 'Europe/London')::date between ${start}::date and ${end}::date
    order by b.completed_at`;
}

export async function generateInvoice(businessId: string, month: string, actorId: string) {
  const { start, end } = monthRange(month);
  if (end >= new Date().toISOString().slice(0, 10) && month === new Date().toISOString().slice(0, 7)) {
    throw new AppError("too_early", "This month is not finished yet. Invoice it once the month has ended.");
  }
  return asService(async (tx) => {
    const [biz] = await tx`select * from business_accounts where id = ${businessId}`;
    if (!biz) throw new AppError("not_found", "Business not found.", 404);
    const existing = await tx`select id from invoices where business_account_id = ${businessId} and period_start = ${start} and period_end = ${end} and status <> 'void'`;
    if (existing[0]) throw new AppError("exists", "An invoice already exists for that month.", 409);
    const lines = await statementLines(tx, businessId, month);
    if (lines.length === 0) throw new AppError("empty", "No completed on-account rides in that month.", 409);
    const total = lines.reduce((n, l) => n + l.pence, 0);
    const [{ n }] = await tx`select count(*)::int + 1 as n from invoices`;
    const number = `INV-${month.replace("-", "")}-${String(n).padStart(4, "0")}`;
    const due = new Date(Date.now() + biz.credit_terms_days * 86_400_000).toISOString().slice(0, 10);
    await tx`delete from invoices where business_account_id = ${businessId} and period_start = ${start} and period_end = ${end} and status = 'void'`;
    const [inv] = await tx`
      insert into invoices (business_account_id, number, period_start, period_end, lines, total_pence, due_on)
      values (${businessId}, ${number}, ${start}, ${end}, ${j(lines)}::text::jsonb, ${total}, ${due}) returning id`;
    await tx`update payments set status = 'invoiced', updated_at = now() where provider = 'account' and booking_id in ${tx(lines.map((l) => l.id))}`;
    if (biz.billing_email) {
      await notify(tx, { email: biz.billing_email }, "invoice_issued", simple("invoice_issued", { reference: number, demo: !env.liveBookings, total: formatPence(total), due }));
    }
    return { id: inv.id as string, number };
  }, actorId);
}

export async function payoutReport(from: string, to: string) {
  if (!isDate(from) || !isDate(to)) throw new AppError("invalid", "Choose a date range.");
  return asService((tx) => tx`
    select d.id, d.display_name, coalesce(d.commission_pct, (select default_commission_pct from settings)) as commission_pct,
      count(b.id)::int as trips,
      coalesce(sum(coalesce(b.final_fare_pence, 0)), 0)::int as gross_pence,
      coalesce(sum(p.commission_pence), 0)::int as commission_pence,
      coalesce(sum(p.driver_payout_pence), 0)::int as driver_pence,
      coalesce(sum(p.driver_payout_pence) filter (where p.transfer_ref is not null), 0)::int as paid_by_stripe_pence,
      d.stripe_connect_account_id is not null as connected, d.payouts_enabled
    from drivers d
    left join bookings b on b.driver_id = d.id and b.status = 'completed'
      and (b.completed_at at time zone 'Europe/London')::date between ${from}::date and ${to}::date
    left join payments p on p.booking_id = b.id
    group by d.id order by d.display_name`);
}
