import { z } from "zod";
import { asService, asUser, type Tx } from "../db";
import { AppError, env } from "../env";
import { haversineM } from "../fare";
import { notify } from "../notifications";
import { simple } from "../notifications/templates";
import { checkDriverEligibility, DOC_LABELS, DOC_TYPES, expiryAlertDue, isDriver, type Actor, type DocType, type DriverDoc } from "../permissions";
import { tick } from "./bookings";

function needDriver(actor: Actor): string {
  if (!isDriver(actor) || !actor.driverId) throw new AppError("forbidden", "Drivers only.", 403);
  return actor.driverId;
}

async function eligibility(tx: Tx, driverId: string) {
  const [d] = await tx`select approval from drivers where id = ${driverId}`;
  const docs = (await tx`select doc_type, status, expires_on::text as expires_on from driver_documents where driver_id = ${driverId}`) as unknown as DriverDoc[];
  const v = await tx`select 1 from vehicles where driver_id = ${driverId} and active`;
  return checkDriverEligibility({ approval: d.approval, hasActiveVehicle: v.length > 0, docs }, new Date());
}

/** Everything the driver app needs in one poll. Reads run under RLS as the driver. */
export async function getDriverState(actor: Actor) {
  const driverId = needDriver(actor);
  await tick().catch(() => {});
  return asUser(actor.userId, async (tx) => {
    const [driver] = await tx`select id, display_name, status, approval, phv_licence_number from drivers where id = ${driverId}`;
    const [vehicle] = await tx`select make, model, colour, registration from vehicles where driver_id = ${driverId} and active order by created_at limit 1`;
    const [offer] = await tx`
      select o.id, o.expires_at, b.id as booking_id, b.reference, b.pickup_address, b.dropoff_address, b.pickup_lat, b.pickup_lng,
        b.fare_quote_pence, b.pickup_time, b.is_scheduled, b.passengers, b.luggage, b.notes, b.distance_m, b.duration_s
      from booking_offers o join bookings b on b.id = o.booking_id
      where o.driver_id = ${driverId} and o.status = 'pending' and o.expires_at > now()
      order by o.offered_at limit 1`;
    const trips = await tx`
      select id, reference, status, passenger_name, passenger_phone, pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng,
        pickup_time, is_scheduled, fare_quote_pence, passengers, luggage, notes, addons, arrived_at, payment_method
      from bookings where driver_id = ${driverId} and status in ('accepted','en_route','arrived','on_board')
      order by case when status = 'accepted' then 1 else 0 end, pickup_time`;
    const elig = await eligibility(tx, driverId);
    return { driver, vehicle: vehicle ?? null, offer: offer ?? null, active: trips[0] ?? null, upcoming: trips.slice(1), eligibility: elig, now: new Date().toISOString() };
  });
}

export async function setDriverStatus(actor: Actor, available: boolean) {
  const driverId = needDriver(actor);
  return asService(async (tx) => {
    const [d] = await tx`select status from drivers where id = ${driverId} for update`;
    if (!available) {
      const live = await tx`select 1 from bookings where driver_id = ${driverId} and status in ('en_route','arrived','on_board')`;
      if (live.length) throw new AppError("on_trip", "Finish your current trip before going offline.", 409);
      await tx`update drivers set status = 'offline' where id = ${driverId}`;
      // Location is only kept while the driver is available or on a trip.
      await tx`delete from driver_locations where driver_id = ${driverId}`;
      return { status: "offline" };
    }
    if (d.status === "busy") return { status: "busy" };
    const elig = await eligibility(tx, driverId);
    if (!elig.ok) throw new AppError("driver_not_eligible", elig.problems[0], 409);
    await tx`update drivers set status = 'available' where id = ${driverId}`; // the database trigger re-checks documents
    return { status: "available" };
  }, actor.userId);
}

export const LocationInput = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  heading: z.number().nullish(),
  speed: z.number().nullish(),
  accuracy: z.number().nullish(),
});

export async function updateLocation(actor: Actor, raw: unknown) {
  const driverId = needDriver(actor);
  const p = LocationInput.parse(raw);
  return asService(async (tx) => {
    const [d] = await tx`select status, display_name from drivers where id = ${driverId}`;
    if (d.status === "offline") return { stored: false }; // never track an offline driver
    await tx`
      insert into driver_locations (driver_id, lat, lng, heading, speed, accuracy, updated_at)
      values (${driverId}, ${p.lat}, ${p.lng}, ${p.heading ?? null}, ${p.speed ?? null}, ${p.accuracy ?? null}, now())
      on conflict (driver_id) do update set lat = excluded.lat, lng = excluded.lng, heading = excluded.heading,
        speed = excluded.speed, accuracy = excluded.accuracy, updated_at = now()`;
    const [trip] = await tx`
      select b.id, b.reference, b.status, b.pickup_lat, b.pickup_lng, b.is_demo, b.customer_id, b.passenger_email, b.passenger_phone
      from bookings b where b.driver_id = ${driverId} and b.status in ('en_route','arrived','on_board') limit 1`;
    if (trip) {
      // Route history is only kept for trips (for complaints and lost property), not for idle time.
      await tx`insert into driver_location_history (driver_id, booking_id, lat, lng) values (${driverId}, ${trip.id}, ${p.lat}, ${p.lng})`;
      if (trip.status === "en_route" && haversineM(p, { lat: trip.pickup_lat, lng: trip.pickup_lng }) < 500) {
        const sent = await tx`select 1 from booking_events where booking_id = ${trip.id} and event_type = 'driver_arriving'`;
        if (sent.length === 0) {
          await tx`insert into booking_events (booking_id, event_type, actor_role) values (${trip.id}, 'driver_arriving', 'system')`;
          const [v] = await tx`select make, model, colour, registration from vehicles v join bookings b on b.vehicle_id = v.id where b.id = ${trip.id}`;
          const [prof] = trip.customer_id ? await tx`select email, phone from profiles where id = ${trip.customer_id}` : [];
          await notify(tx, { userId: trip.customer_id, email: trip.passenger_email || prof?.email, phone: trip.passenger_phone || prof?.phone }, "driver_arriving",
            simple("driver_arriving", { reference: trip.reference, demo: trip.is_demo, driver: d.display_name, vehicle: `${v.colour} ${v.make} ${v.model}`, registration: v.registration }), trip.id);
        }
      }
    }
    return { stored: true };
  }, actor.userId);
}

export async function getEarnings(actor: Actor) {
  const driverId = needDriver(actor);
  return asService(async (tx) => {
    const sums = await tx`
      select
        coalesce(sum(p.driver_payout_pence) filter (where b.completed_at >= date_trunc('day', now() at time zone 'Europe/London') at time zone 'Europe/London'), 0)::int as today,
        coalesce(sum(p.driver_payout_pence) filter (where b.completed_at >= date_trunc('week', now() at time zone 'Europe/London') at time zone 'Europe/London'), 0)::int as week,
        coalesce(sum(p.driver_payout_pence) filter (where b.completed_at >= date_trunc('month', now() at time zone 'Europe/London') at time zone 'Europe/London'), 0)::int as month,
        count(*) filter (where b.completed_at >= date_trunc('month', now() at time zone 'Europe/London') at time zone 'Europe/London')::int as month_trips
      from bookings b join payments p on p.booking_id = b.id
      where b.driver_id = ${driverId} and b.status = 'completed'`;
    const trips = await tx`
      select b.id, b.reference, b.pickup_address, b.dropoff_address, b.completed_at, b.final_fare_pence, p.driver_payout_pence, p.commission_pence, b.payment_method
      from bookings b join payments p on p.booking_id = b.id
      where b.driver_id = ${driverId} and b.status = 'completed' order by b.completed_at desc limit 60`;
    const [rating] = await tx`select round(avg(stars)::numeric, 2) as avg, count(*)::int as n from ratings where driver_id = ${driverId}`;
    return { sums: sums[0], trips, rating };
  });
}

// ---------------------------------------------------------------- documents
export async function listDocuments(actor: Actor) {
  const driverId = needDriver(actor);
  return asUser(actor.userId, async (tx) => {
    const docs = await tx`select id, doc_type, file_name, expires_on::text as expires_on, status, notes, created_at from driver_documents where driver_id = ${driverId} order by created_at desc`;
    return { docs, eligibility: await eligibility(tx, driverId) };
  });
}

const MAX_FILE = 8 * 1024 * 1024;
const OK_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];

/** Stores the file in Supabase Storage (private bucket). With no Supabase keys (local demo) only the record is kept. */
async function storeFile(path: string, file: File): Promise<void> {
  if (!env.supabaseUrl || !env.supabaseServiceKey) return;
  const r = await fetch(`${env.supabaseUrl}/storage/v1/object/driver-documents/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.supabaseServiceKey}`, apikey: env.supabaseServiceKey, "Content-Type": file.type, "x-upsert": "true" },
    body: await file.arrayBuffer(),
  });
  if (!r.ok) throw new AppError("upload_failed", "The file could not be stored. Please try again.", 502);
}

/** A short-lived link so the operator can open a document. null when storage is not configured. */
export async function signedDocumentUrl(path: string): Promise<string | null> {
  if (!env.supabaseUrl || !env.supabaseServiceKey) return null;
  const r = await fetch(`${env.supabaseUrl}/storage/v1/object/sign/driver-documents/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.supabaseServiceKey}`, apikey: env.supabaseServiceKey, "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 300 }),
  });
  if (!r.ok) return null;
  const data = (await r.json()) as { signedURL?: string };
  return data.signedURL ? `${env.supabaseUrl}/storage/v1${data.signedURL}` : null;
}

export async function uploadDocument(actor: Actor, docType: string, expiresOn: string, file: File) {
  const driverId = needDriver(actor);
  if (!DOC_TYPES.includes(docType as DocType)) throw new AppError("invalid", "Unknown document type.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn) || expiresOn < new Date().toISOString().slice(0, 10)) throw new AppError("invalid", "Enter an expiry date in the future.");
  if (!file || file.size === 0) throw new AppError("invalid", "Choose a file to upload.");
  if (file.size > MAX_FILE) throw new AppError("invalid", "File is too big (8 MB max).");
  if (!OK_TYPES.includes(file.type)) throw new AppError("invalid", "Upload a PDF or a photo (JPG, PNG, WEBP, HEIC).");
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "") : "bin";
  const path = `${driverId}/${docType}-${Date.now()}.${ext}`;
  await storeFile(path, file);
  await asService(
    (tx) => tx`insert into driver_documents (driver_id, doc_type, file_path, file_name, expires_on) values (${driverId}, ${docType}, ${path}, ${file.name.slice(0, 200)}, ${expiresOn})`,
    actor.userId,
  );
}

/** Daily: warn 30, 7 and 1 days before a document runs out. Also takes drivers offline when one has expired. */
export async function runExpiryAlerts(now = new Date()) {
  return asService(async (tx) => {
    const docs = await tx`
      select dd.id, dd.doc_type, dd.expires_on::text as expires_on, dd.alerts_sent, d.display_name, p.id as user_id, p.email, p.phone
      from driver_documents dd join drivers d on d.id = dd.driver_id join profiles p on p.id = d.user_id
      where dd.status = 'verified' and dd.expires_on >= current_date and dd.expires_on <= current_date + 30
        and not exists (select 1 from driver_documents newer where newer.driver_id = dd.driver_id and newer.doc_type = dd.doc_type
          and newer.status = 'verified' and newer.expires_on > dd.expires_on)`;
    const admins = await tx`select id, email from profiles where role = 'admin' and deleted_at is null`;
    let sent = 0;
    for (const doc of docs) {
      const due = expiryAlertDue(doc.expires_on, now, doc.alerts_sent ?? []);
      if (due === null) continue;
      const days = Math.max(0, Math.round((Date.parse(doc.expires_on) - Date.parse(now.toISOString().slice(0, 10))) / 86_400_000));
      const m = simple("doc_expiry", { reference: "", demo: !env.liveBookings, driver: doc.display_name, doc: DOC_LABELS[doc.doc_type as DocType], days, expires: doc.expires_on });
      await notify(tx, { userId: doc.user_id, email: doc.email, phone: doc.phone }, "doc_expiry", m);
      for (const a of admins) if (a.id !== doc.user_id) await notify(tx, { userId: a.id, email: a.email }, "doc_expiry", m);
      // Mark this alert and any larger window as done so each fires once.
      const done = [30, 7, 1].filter((d) => d >= due);
      await tx`update driver_documents set alerts_sent = ${done} where id = ${doc.id}`;
      sent++;
    }
    const offlined = await tx`update drivers set status = 'offline' where status = 'available' and not driver_is_dispatchable(id) returning id`;
    return { alerts: sent, takenOffline: offlined.length };
  });
}
