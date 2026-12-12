import { z } from "zod";
import { asService, asUser, j, type Tx } from "../db";
import { decideNextOffer, offerExpiry, scheduledDispatchDue, type Candidate } from "../dispatch";
import { AppError, env, liveBlockers } from "../env";
import { calculateFare, haversineM, priceMatch, splitCommission, type FareAddon, type FareBreakdown, type LatLng } from "../fare";
import { maps } from "../maps";
import { notify, type Recipient } from "../notifications";
import { bookingConfirmation, londonTime, receipt, simple, type ConfirmationDetails } from "../notifications/templates";
import { payments } from "../payments";
import { canCancelBooking, canCreateBooking, canDriverAct, canRateBooking, isDriver, nextStatus, type Actor, type BookingAccess, type TripAction } from "../permissions";
import { getAddons, getPricing, getSettings, type Settings } from "./core";

// ---------------------------------------------------------------- input shapes
const PlaceInput = z.object({
  address: z.string().trim().min(3, "Enter an address.").max(300),
  lat: z.number().min(49).max(61),
  lng: z.number().min(-8).max(2),
});

export const QuoteInput = z.object({
  pickup: PlaceInput,
  dropoff: PlaceInput,
  extraStop: PlaceInput.nullish(),
  /** ISO time for a scheduled ride. Leave out for "ride now". */
  scheduledFor: z.string().datetime({ offset: true }).nullish(),
  addons: z.array(z.string().max(40)).max(10).default([]),
  /** A price from another app that we should try to beat (see /api/price-match). */
  priceMatchId: z.string().uuid().nullish(),
});

export const BookingInput = QuoteInput.extend({
  passengers: z.number().int().min(1).max(8).default(1),
  luggage: z.number().int().min(0).max(12).default(0),
  notes: z.string().trim().max(500).default(""),
  passengerName: z.string().trim().min(2, "Enter the passenger's name.").max(120),
  passengerPhone: z.string().trim().max(30).default(""),
  passengerEmail: z.union([z.literal(""), z.string().trim().email("Enter a valid email.")]).default(""),
  paymentMethod: z.enum(["card", "account"]).default("card"),
  cardId: z.string().max(100).nullish(),
});

export type Quote = {
  distanceM: number;
  durationS: number;
  geometry: [number, number][];
  fare: FareBreakdown;
  totalPence: number;
  pickupTime: string;
  scheduled: boolean;
  addons: FareAddon[];
  /** Nearest available driver right now. null when nobody is available. */
  driver: { etaSeconds: number; distanceM: number } | null;
  approximate: boolean;
  /** Set when the customer showed us a price from another app. */
  priceMatch: { id: string; status: "beaten" | "already_cheaper" | "cannot_beat" | "expired"; competitorPence: number; provider: string; discountPence: number; normalPence: number } | null;
};

// ---------------------------------------------------------------- availability + quote
type DriverRow = { id: string; status: Candidate["status"]; eligible: boolean; lat: number | null; lng: number | null };

/** Drivers who may be considered. Single-driver mode: only the primary driver. */
async function loadDrivers(tx: Tx, s: Settings): Promise<DriverRow[]> {
  const rows = (await tx`
    select d.id, d.status, driver_is_dispatchable(d.id) as eligible, l.lat, l.lng
    from drivers d left join driver_locations l on l.driver_id = d.id
    where d.approval = 'approved' order by d.created_at`) as unknown as DriverRow[];
  if (s.dispatch_mode === "multi") return rows;
  const primary = rows.find((r) => r.id === s.primary_driver_id) ?? rows[0];
  return primary ? [primary] : [];
}

/** Road ETA from each driver to the pickup. Only the few nearest by straight line are routed. */
async function withEtas(drivers: DriverRow[], pickup: LatLng): Promise<(Candidate & { distanceM: number | null })[]> {
  const located = drivers
    .filter((d) => d.lat !== null && d.lng !== null)
    .map((d) => ({ d, straight: haversineM({ lat: d.lat!, lng: d.lng! }, pickup) }))
    .sort((a, b) => a.straight - b.straight);
  const routed = new Map<string, { eta: number; dist: number }>();
  await Promise.all(
    located.slice(0, 5).map(async ({ d }) => {
      try {
        const r = await maps().route([{ lat: d.lat!, lng: d.lng! }, pickup]);
        routed.set(d.id, { eta: r.durationS, dist: r.distanceM });
      } catch {
        /* leave unknown */
      }
    }),
  );
  return drivers.map((d) => ({
    driverId: d.id,
    status: d.status,
    eligible: d.eligible,
    etaSeconds: routed.get(d.id)?.eta ?? null,
    distanceM: routed.get(d.id)?.dist ?? null,
  }));
}

export async function publicStatus() {
  return asService(async (tx) => {
    const s = await getSettings(tx);
    const drivers = (await loadDrivers(tx, s)).filter((d) => d.eligible);
    const available = drivers.filter((d) => d.status === "available");
    const status: "available" | "busy" | "offline" = available.length > 0 ? "available" : drivers.some((d) => d.status === "busy") ? "busy" : "offline";
    // Location is only shared while a driver has chosen to be available or is on a trip.
    const visible = drivers.filter((d) => d.status !== "offline" && d.lat !== null).map((d) => ({ lat: d.lat!, lng: d.lng!, status: d.status }));
    return { status, drivers: visible, live: env.liveBookings, mode: s.dispatch_mode };
  });
}

export async function quote(raw: unknown, tx?: Tx): Promise<Quote> {
  const input = QuoteInput.parse(raw);
  const run = async (t: Tx): Promise<Quote> => {
    const settings = await getSettings(t);
    const [pricing, addons, drivers] = [await getPricing(t), await getAddons(t), await loadDrivers(t, settings)];
    const picked: FareAddon[] = addons.filter((a) => input.addons.includes(a.code)).map((a) => ({ code: a.code, name: a.name, price_pence: a.price_pence }));
    const viaStop = input.extraStop && picked.some((a) => a.code === "extra_stop") ? [input.extraStop] : [];
    const route = await maps().route([input.pickup, ...viaStop, input.dropoff]);
    if (route.distanceM < 150) throw new AppError("too_short", "Pickup and drop-off are too close together.");

    const etas = (await withEtas(drivers, input.pickup))
      .filter((c) => c.eligible && c.status === "available" && c.etaSeconds !== null)
      .sort((a, b) => a.etaSeconds! - b.etaSeconds!);
    const nearest = etas[0] ? { etaSeconds: etas[0].etaSeconds!, distanceM: etas[0].distanceM! } : null;

    const scheduled = !!input.scheduledFor;
    const pickupTime = scheduled ? new Date(input.scheduledFor!) : new Date(Date.now() + (nearest?.etaSeconds ?? 600) * 1000);
    const fare = calculateFare({ distanceM: route.distanceM, durationS: route.durationS, pickupTime, pickup: input.pickup, dropoff: input.dropoff, addons: picked }, pricing);
    // Price beat: only the ride itself is matched. Add-ons are charged on top as normal.
    let match: Quote["priceMatch"] = null;
    if (input.priceMatchId && settings.price_beat_enabled) {
      const [m] = await t`select id, provider, competitor_pence, (expires_at < now() or booking_id is not null) as stale from price_matches where id = ${input.priceMatchId}`;
      if (m) {
        const addonPence = fare.addon_lines.reduce((n, l) => n + l.pence, 0);
        const normal = fare.total_pence - addonPence;
        const r = m.stale ? { status: "expired" as const, discountPence: 0 } : priceMatch(normal, m.competitor_pence, settings.price_beat_pct, settings.price_beat_floor_pct);
        match = { id: m.id, status: r.status, competitorPence: m.competitor_pence, provider: m.provider, discountPence: r.discountPence, normalPence: fare.total_pence };
      }
    }
    return {
      priceMatch: match,
      distanceM: route.distanceM,
      durationS: route.durationS,
      geometry: route.geometry,
      fare,
      totalPence: fare.total_pence - (match?.discountPence ?? 0),
      pickupTime: pickupTime.toISOString(),
      scheduled,
      addons: picked,
      driver: nearest,
      approximate: route.provider === "fallback",
    };
  };
  return tx ? run(tx) : asService(run);
}

// ---------------------------------------------------------------- create
type BookingRow = BookingAccess & {
  id: string;
  reference: string;
  passenger_name: string;
  passenger_phone: string;
  passenger_email: string;
  pickup_address: string;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_address: string;
  dropoff_lat: number;
  dropoff_lng: number;
  is_scheduled: boolean;
  pickup_time: Date;
  addons: FareAddon[];
  distance_m: number;
  duration_s: number;
  fare_quote_pence: number;
  final_fare_pence: number | null;
  payment_method: "card" | "account";
  is_demo: boolean;
  vehicle_id: string | null;
  arrived_at: Date | null;
  on_board_at: Date | null;
  created_at: Date;
};

async function lockBooking(tx: Tx, id: string): Promise<BookingRow> {
  const [b] = await tx`select * from bookings where id = ${id} for update`;
  if (!b) throw new AppError("not_found", "Booking not found.", 404);
  return b as unknown as BookingRow;
}

async function recipientFor(tx: Tx, b: BookingRow): Promise<Recipient> {
  const owner = b.customer_id ?? null;
  const [p] = owner ? await tx`select email, phone from profiles where id = ${owner}` : [];
  return { userId: owner, email: b.passenger_email || p?.email || null, phone: b.passenger_phone || p?.phone || null };
}

export async function createBooking(actor: Actor, raw: unknown) {
  const input = BookingInput.parse(raw);
  const forBusiness = actor.role === "hotel_account";
  const onAccount = input.paymentMethod === "account";
  if (!canCreateBooking(actor, { forBusiness, onAccount })) throw new AppError("forbidden", "You cannot make this booking.", 403);

  return asService(async (tx) => {
    const settings = await getSettings(tx);
    // The live switch: real bookings only once every legal detail is in place.
    if (env.liveBookings) {
      const blockers = liveBlockers(settings);
      if (blockers.length) throw new AppError("not_live", "Bookings are not open yet. " + blockers[0], 503);
    }
    const q = await quote(input, tx);
    const now = new Date();
    if (q.scheduled) {
      const t = new Date(q.pickupTime).getTime();
      if (t < now.getTime() + 20 * 60_000) throw new AppError("too_soon", "Scheduled rides must be at least 20 minutes ahead. Use ride now instead.");
      if (t > now.getTime() + 90 * 86_400_000) throw new AppError("too_far", "You can book up to 90 days ahead.");
    } else if (!q.driver) {
      throw new AppError("no_driver", "No driver is available right now. Please book ahead for a later time.", 409);
    }

    let businessId: string | null = null;
    if (forBusiness) {
      businessId = actor.businessAccountId ?? null;
      const [biz] = await tx`select * from business_accounts where id = ${businessId} and active`;
      if (!biz) throw new AppError("forbidden", "Your business account is not active.", 403);
      if (onAccount) {
        if (!biz.on_account_enabled) throw new AppError("forbidden", "Paying on account is not enabled for your business.", 403);
        const [{ owed }] = await tx`
          select coalesce(sum(coalesce(b.final_fare_pence, b.fare_quote_pence)), 0)::int as owed
          from bookings b left join payments p on p.booking_id = b.id
          where b.business_account_id = ${businessId} and b.payment_method = 'account'
            and b.status not in ('cancelled','unfulfilled')
            and not exists (select 1 from invoices i where i.business_account_id = b.business_account_id and i.status = 'paid'
              and b.completed_at::date between i.period_start and i.period_end)`;
        if (biz.credit_limit_pence > 0 && owed + q.totalPence > biz.credit_limit_pence) {
          throw new AppError("credit_limit", "This booking would go over your account credit limit. Pay by card or contact us.", 409);
        }
      }
    } else if (onAccount) {
      throw new AppError("forbidden", "Only business accounts can pay on account.", 403);
    }

    const [b] = await tx`
      insert into bookings (customer_id, booked_by, business_account_id, passenger_name, passenger_phone, passenger_email,
        pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng, extra_stop_address,
        is_scheduled, pickup_time, passengers, luggage, notes, addons, distance_m, duration_s, fare_quote_pence, fare_breakdown,
        status, booking_source, payment_method, is_demo)
      values (${forBusiness ? null : actor.userId}, ${actor.userId}, ${businessId}, ${input.passengerName}, ${input.passengerPhone}, ${input.passengerEmail},
        ${input.pickup.address}, ${input.pickup.lat}, ${input.pickup.lng}, ${input.dropoff.address}, ${input.dropoff.lat}, ${input.dropoff.lng},
        ${input.extraStop?.address ?? null}, ${q.scheduled}, ${q.pickupTime}, ${input.passengers}, ${input.luggage}, ${input.notes},
        ${j(q.addons)}::text::jsonb, ${q.distanceM}, ${q.durationS}, ${q.totalPence}, ${j(q.fare)}::text::jsonb,
        ${onAccount ? "requested" : "pending_payment"}, ${forBusiness ? "hotel_portal" : actor.role === "admin" ? "admin" : "app"},
        ${input.paymentMethod}, ${!env.liveBookings})
      returning id, reference`;

    if (q.priceMatch?.status === "beaten") {
      // A shown price can be used once, and only by the person who sent it.
      const used = await tx`update price_matches set booking_id = ${b.id} where id = ${q.priceMatch.id} and user_id = ${actor.userId} and booking_id is null returning id`;
      if (!used.length) throw new AppError("price_match", "That price check can no longer be used. Please check the price again.", 409);
      await tx`update bookings set price_match_id = ${q.priceMatch.id}, price_match_discount_pence = ${q.priceMatch.discountPence} where id = ${b.id}`;
    }

    if (onAccount) {
      await tx`insert into payments (booking_id, provider, status) values (${b.id}, 'account', 'pending')`;
      await activate(tx, b.id, settings);
      return { id: b.id as string, reference: b.reference as string, clientSecret: null as string | null };
    }

    const provider = payments();
    const [profile] = await tx`select email, full_name, stripe_customer_id from profiles where id = ${actor.userId}`;
    const customerId = await provider.ensureCustomer({ existingId: profile.stripe_customer_id, email: profile.email, name: profile.full_name, userId: actor.userId });
    if (customerId !== profile.stripe_customer_id) await tx`update profiles set stripe_customer_id = ${customerId} where id = ${actor.userId}`;
    // Hold a little more than the quote so waiting time or an extra stop can be covered.
    const hold = Math.round(q.totalPence * (1 + settings.auth_buffer_pct / 100));
    const auth = await provider.authorise({ amountPence: hold, currency: settings.currency, customerId, reference: b.reference, bookingId: b.id, cardId: input.cardId ?? undefined });
    await tx`insert into payments (booking_id, provider, provider_ref, status, amount_authorised_pence)
      values (${b.id}, ${provider.name}, ${auth.ref}, ${auth.status === "authorised" ? "authorised" : "pending"}, ${hold})`;
    if (auth.status === "authorised") await activate(tx, b.id, settings);
    return { id: b.id as string, reference: b.reference as string, clientSecret: auth.clientSecret ?? null };
  }, actor.userId);
}

/** Called after the card step in the browser (and by the Stripe webhook as a backup). */
export async function confirmPayment(bookingId: string, actorId?: string) {
  return asService(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    if (b.status !== "pending_payment") return { status: b.status };
    const [p] = await tx`select * from payments where booking_id = ${bookingId} for update`;
    if (!p?.provider_ref) throw new AppError("no_payment", "No payment found for this booking.");
    const state = await payments().state(p.provider_ref);
    if (state === "authorised") {
      await tx`update payments set status = 'authorised', updated_at = now() where id = ${p.id}`;
      await activate(tx, bookingId, await getSettings(tx));
    } else if (state === "failed" || state === "cancelled") {
      await tx`update payments set status = 'failed', updated_at = now() where id = ${p.id}`;
      throw new AppError("payment_failed", "Your card was not authorised. Please try another card.", 402);
    }
    const [after] = await tx`select status from bookings where id = ${bookingId}`;
    return { status: after.status as string };
  }, actorId);
}

/** Payment is in place (or on account): put the booking out to drivers, or park it until nearer the time. */
async function activate(tx: Tx, bookingId: string, settings: Settings) {
  const b = await lockBooking(tx, bookingId);
  const park = b.is_scheduled && settings.scheduled_assignment === "auto_dispatch" && !scheduledDispatchDue(new Date(b.pickup_time), settings.scheduled_dispatch_lead_minutes, new Date());
  if (park) {
    await tx`update bookings set status = 'scheduled' where id = ${bookingId}`;
    return;
  }
  if (b.status !== "requested") await tx`update bookings set status = 'requested' where id = ${bookingId}`;
  await dispatchNext(tx, bookingId, settings);
}

// ---------------------------------------------------------------- dispatch
export async function dispatchNext(tx: Tx, bookingId: string, settings: Settings) {
  const b = await lockBooking(tx, bookingId);
  if (b.status !== "requested") return;
  const offered = (await tx`select driver_id from booking_offers where booking_id = ${bookingId}`).map((r) => r.driver_id as string);
  // A scheduled ride put out early (assign on creation) can go to a driver who is not online yet.
  const early = b.is_scheduled && !scheduledDispatchDue(new Date(b.pickup_time), settings.scheduled_dispatch_lead_minutes, new Date());
  const candidates = await withEtas(await loadDrivers(tx, settings), { lat: b.pickup_lat, lng: b.pickup_lng });
  const decision = decideNextOffer({ mode: settings.dispatch_mode, scheduled: early, candidates, alreadyOffered: offered });

  if (decision.action === "offer") {
    const expires = offerExpiry(new Date(), early ? Math.max(settings.offer_timeout_seconds, 30 * 60) : settings.offer_timeout_seconds);
    await tx`insert into booking_offers (booking_id, driver_id, expires_at) values (${bookingId}, ${decision.driverId}, ${expires})`;
    await tx`insert into booking_events (booking_id, event_type, actor_role, data) values (${bookingId}, 'offer_sent', 'system', ${j({ driver_id: decision.driverId, expires_at: expires })}::text::jsonb)`;
    const [d] = await tx`select p.id, p.email, p.phone from drivers d join profiles p on p.id = d.user_id where d.id = ${decision.driverId}`;
    await notify(tx, { userId: d.id, email: d.email, phone: d.phone }, "driver_offer",
      simple("driver_offer", { reference: b.reference, demo: b.is_demo, pickup: b.pickup_address, dropoff: b.dropoff_address, when: londonTime(b.pickup_time) }), bookingId);
    return;
  }
  if (decision.action === "admin_fallback") {
    const already = await tx`select 1 from booking_events where booking_id = ${bookingId} and event_type = 'admin_fallback'`;
    if (already.length === 0) {
      await tx`insert into booking_events (booking_id, event_type, actor_role, data) values (${bookingId}, 'admin_fallback', 'system', '{}'::jsonb)`;
      const admins = await tx`select id, email, phone from profiles where role = 'admin' and deleted_at is null`;
      for (const a of admins) await notify(tx, { userId: a.id, email: a.email, phone: a.phone }, "admin_fallback", simple("admin_fallback", { reference: b.reference, demo: b.is_demo }), bookingId);
    }
    return;
  }
  await markUnfulfilled(tx, b);
}

async function releasePayment(tx: Tx, bookingId: string) {
  const [p] = await tx`select * from payments where booking_id = ${bookingId} for update`;
  if (!p || !["pending", "authorised"].includes(p.status)) return;
  if (p.provider !== "account" && p.provider_ref) await payments().cancel(p.provider_ref);
  await tx`update payments set status = 'cancelled', updated_at = now() where id = ${p.id}`;
}

async function markUnfulfilled(tx: Tx, b: BookingRow) {
  await tx`update bookings set status = 'unfulfilled' where id = ${b.id}`;
  await releasePayment(tx, b.id);
  await notify(tx, await recipientFor(tx, b), "unfulfilled", simple("unfulfilled", { reference: b.reference, demo: b.is_demo }), b.id);
}

async function confirmationFor(tx: Tx, b: BookingRow, driverId: string, vehicleId: string, s: Settings): Promise<ConfirmationDetails> {
  const [d] = await tx`select display_name, phv_licence_number from drivers where id = ${driverId}`;
  const [v] = await tx`select make, model, colour, registration from vehicles where id = ${vehicleId}`;
  return {
    operator_name: s.operator_name,
    tfl_operator_licence: s.tfl_operator_licence,
    driver_name: d.display_name,
    driver_phv_licence: d.phv_licence_number,
    vehicle_make: v.make,
    vehicle_model: v.model,
    vehicle_colour: v.colour,
    vehicle_registration: v.registration,
    pickup_time: new Date(b.pickup_time).toISOString(),
    pickup_address: b.pickup_address,
    dropoff_address: b.dropoff_address,
    fare_pence: b.fare_quote_pence,
    reference: b.reference,
    support_phone: s.support_phone,
    support_email: s.support_email,
  };
}

/** Records driver + vehicle on the booking and sends the TfL confirmation. Used by accept and by admin assign. */
async function assignDriver(tx: Tx, b: BookingRow, driverId: string, settings: Settings) {
  const [v] = await tx`select id from vehicles where driver_id = ${driverId} and active order by created_at limit 1`;
  if (!v) throw new AppError("no_vehicle", "This driver has no active vehicle.", 409);
  const conf = await confirmationFor(tx, b, driverId, v.id, settings);
  await tx`update bookings set status = 'accepted', driver_id = ${driverId}, vehicle_id = ${v.id}, accepted_at = now(), confirmation = ${j(conf)}::text::jsonb where id = ${b.id}`;
  if (!b.is_scheduled) await tx`update drivers set status = 'busy' where id = ${driverId} and status = 'available'`;
  await notify(tx, await recipientFor(tx, b), "booking_confirmation", bookingConfirmation(conf, b.is_demo), b.id);
}

export async function respondToOffer(actor: Actor, offerId: string, accept: boolean) {
  if (!isDriver(actor)) throw new AppError("forbidden", "Drivers only.", 403);
  return asService(async (tx) => {
    const [o] = await tx`select * from booking_offers where id = ${offerId} and driver_id = ${actor.driverId!} for update`;
    if (!o) throw new AppError("not_found", "Offer not found.", 404);
    if (o.status !== "pending") throw new AppError("offer_closed", "This offer is no longer open.", 409);
    const settings = await getSettings(tx);
    const b = await lockBooking(tx, o.booking_id);
    if (new Date(o.expires_at).getTime() < Date.now()) {
      await tx`update booking_offers set status = 'expired', responded_at = now() where id = ${offerId}`;
      await dispatchNext(tx, b.id, settings);
      return { ok: false, message: "Too late - this offer timed out." };
    }
    if (!accept) {
      await tx`update booking_offers set status = 'declined', responded_at = now() where id = ${offerId}`;
      await tx`insert into booking_events (booking_id, event_type, actor_id, actor_role, data) values (${b.id}, 'offer_declined', ${actor.userId}, 'driver', ${j({ driver_id: actor.driverId })}::text::jsonb)`;
      await dispatchNext(tx, b.id, settings);
      return { ok: true, message: "Declined." };
    }
    if (b.status !== "requested") throw new AppError("offer_closed", "This booking is no longer open.", 409);
    await tx`update booking_offers set status = 'accepted', responded_at = now() where id = ${offerId}`;
    await assignDriver(tx, b, actor.driverId!, settings);
    return { ok: true, message: "Accepted.", bookingId: b.id };
  }, actor.userId);
}

/** Admin fallback: the operator hands a booking to a driver directly. */
export async function adminAssign(actor: Actor, bookingId: string, driverId: string) {
  if (actor.role !== "admin") throw new AppError("forbidden", "Admins only.", 403);
  return asService(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    if (!["requested", "scheduled"].includes(b.status)) throw new AppError("bad_state", "Only open bookings can be assigned.", 409);
    await tx`update booking_offers set status = 'withdrawn', responded_at = now() where booking_id = ${bookingId} and status = 'pending'`;
    await tx`insert into booking_events (booking_id, event_type, actor_id, actor_role, data) values (${bookingId}, 'admin_assigned', ${actor.userId}, 'admin', ${j({ driver_id: driverId })}::text::jsonb)`;
    await assignDriver(tx, b, driverId, await getSettings(tx));
  }, actor.userId);
}

/** Housekeeping. Runs from the cron endpoint and, cheaply, whenever someone polls for status. */
export async function tick() {
  return asService(async (tx) => {
    const settings = await getSettings(tx);
    const expired = await tx`
      update booking_offers set status = 'expired', responded_at = now()
      where id in (select id from booking_offers where status = 'pending' and expires_at < now() for update skip locked)
      returning booking_id`;
    for (const o of expired) await dispatchNext(tx, o.booking_id, settings);

    const due = await tx`
      select id from bookings where status = 'scheduled'
        and pickup_time <= now() + make_interval(mins => ${settings.scheduled_dispatch_lead_minutes}) for update skip locked`;
    for (const d of due) {
      await tx`update bookings set status = 'requested' where id = ${d.id}`;
      await dispatchNext(tx, d.id, settings);
    }

    // Nobody picked it up (multi-driver fallback): stop waiting once the pickup time has clearly passed.
    const stale = await tx`
      select b.* from bookings b where b.status = 'requested'
        and greatest(b.created_at, b.pickup_time) < now() - interval '15 minutes'
        and not exists (select 1 from booking_offers o where o.booking_id = b.id and o.status = 'pending')
      for update of b skip locked`;
    for (const b of stale) await markUnfulfilled(tx, b as unknown as BookingRow);

    const abandoned = await tx`
      select id from bookings where status = 'pending_payment' and created_at < now() - interval '30 minutes' for update skip locked`;
    for (const a of abandoned) {
      await tx`update bookings set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Payment not completed' where id = ${a.id}`;
      await releasePayment(tx, a.id);
    }
    return { expired: expired.length, dispatched: due.length, stale: stale.length, abandoned: abandoned.length };
  });
}

// ---------------------------------------------------------------- trip flow
export async function advanceTrip(actor: Actor, bookingId: string, action: TripAction, opts: { extraStops?: number } = {}) {
  return asService(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    if (!canDriverAct(actor, b, action)) throw new AppError("forbidden", "You cannot do that on this trip right now.", 403);
    const to = nextStatus(action);
    const [d] = await tx`select display_name from drivers where id = ${b.driver_id}`;
    const [v] = await tx`select make, model, colour, registration from vehicles where id = ${b.vehicle_id}`;
    const info = { reference: b.reference, demo: b.is_demo, driver: d.display_name, vehicle: `${v.colour} ${v.make} ${v.model}`, registration: v.registration };

    if (action === "en_route") {
      await tx`update drivers set status = 'busy' where id = ${b.driver_id} and status = 'available'`;
      await tx`update bookings set status = ${to}, en_route_at = now() where id = ${b.id}`;
      await notify(tx, await recipientFor(tx, b), "driver_on_way", simple("driver_on_way", info), b.id);
    } else if (action === "arrived") {
      await tx`update bookings set status = ${to}, arrived_at = now() where id = ${b.id}`;
      await notify(tx, await recipientFor(tx, b), "driver_here", simple("driver_here", info), b.id);
    } else if (action === "on_board") {
      await tx`update bookings set status = ${to}, on_board_at = now(),
        waiting_seconds = greatest(0, extract(epoch from (now() - arrived_at)))::int where id = ${b.id}`;
    } else {
      await completeTrip(tx, b, Math.min(5, Math.max(0, Math.floor(opts.extraStops ?? 0))));
    }
    return { status: to };
  }, actor.userId);
}

async function completeTrip(tx: Tx, b: BookingRow, extraStops: number) {
  const settings = await getSettings(tx);
  const pricing = await getPricing(tx);
  const [fresh] = await tx`select waiting_seconds from bookings where id = ${b.id}`;
  const extraStopPence = (await getAddons(tx, false)).find((a) => a.code === "extra_stop")?.price_pence ?? 0;
  // The quoted fare stands. Only waiting time and extra stops are added on top.
  const final = calculateFare(
    {
      distanceM: b.distance_m,
      durationS: b.duration_s,
      pickupTime: new Date(b.pickup_time),
      pickup: { lat: b.pickup_lat, lng: b.pickup_lng },
      dropoff: { lat: b.dropoff_lat, lng: b.dropoff_lng },
      addons: b.addons,
      waitingSeconds: fresh.waiting_seconds,
      extraStops,
      extraStopPence,
    },
    pricing,
  );
  const extras = final.waiting_pence + final.extra_stops_pence;
  let total = b.fare_quote_pence + extras;

  const [p] = await tx`select * from payments where booking_id = ${b.id} for update`;
  const [d] = await tx`select commission_pct, stripe_connect_account_id, payouts_enabled from drivers where id = ${b.driver_id}`;
  const pct = d.commission_pct === null ? settings.default_commission_pct : Number(d.commission_pct);
  const receiptNo = `R-${b.reference.replace(/^BG-/, "")}`;

  if (b.payment_method === "card") {
    if (!p?.provider_ref || p.status !== "authorised") throw new AppError("no_payment", "This trip has no authorised payment.", 409);
    if (total > p.amount_authorised_pence) {
      // Never take more than the customer agreed to hold. The shortfall is logged for the operator.
      await tx`insert into booking_events (booking_id, event_type, actor_role, data) values (${b.id}, 'capture_capped', 'system', ${j({ wanted: total, held: p.amount_authorised_pence })}::text::jsonb)`;
      total = p.amount_authorised_pence;
    }
    const captured = await payments().capture(p.provider_ref, total);
    const split = splitCommission(captured, pct);
    let transferRef: string | null = null;
    if (settings.dispatch_mode === "multi" && d.stripe_connect_account_id && d.payouts_enabled && split.driver_pence > 0) {
      try {
        transferRef = await payments().transfer({ accountId: d.stripe_connect_account_id, amountPence: split.driver_pence, currency: settings.currency, reference: b.reference, paymentRef: p.provider_ref });
      } catch (e) {
        await tx`insert into booking_events (booking_id, event_type, actor_role, data) values (${b.id}, 'payout_failed', 'system', ${j({ error: String(e) })}::text::jsonb)`;
      }
    }
    await tx`update payments set status = 'captured', amount_captured_pence = ${captured}, commission_pence = ${split.commission_pence},
      driver_payout_pence = ${split.driver_pence}, transfer_ref = ${transferRef}, receipt_number = ${receiptNo}, receipt_sent_at = now(), updated_at = now()
      where id = ${p.id}`;
  } else {
    const split = splitCommission(total, pct);
    await tx`update payments set amount_captured_pence = 0, amount_authorised_pence = ${total}, commission_pence = ${split.commission_pence},
      driver_payout_pence = ${split.driver_pence}, receipt_number = ${receiptNo}, updated_at = now() where booking_id = ${b.id}`;
  }

  await tx`update bookings set status = 'completed', completed_at = now(), extra_stops = ${extraStops}, final_fare_pence = ${total},
    final_breakdown = ${j({ ...final, total_pence: total })}::text::jsonb where id = ${b.id}`;
  await tx`update drivers set status = 'available' where id = ${b.driver_id} and status = 'busy'`;

  const lines = [
    { label: "Fare", pence: b.fare_quote_pence },
    ...(final.waiting_pence ? [{ label: `Waiting time (${final.waiting_billable_minutes} min)`, pence: final.waiting_pence }] : []),
    ...(final.extra_stops_pence ? [{ label: `Extra stops (${extraStops})`, pence: final.extra_stops_pence }] : []),
  ];
  const m = receipt({ reference: b.reference, receipt_number: receiptNo, demo: b.is_demo, operator_name: settings.operator_name, lines, total_pence: total,
    pickup_address: b.pickup_address, dropoff_address: b.dropoff_address, completed_at: new Date().toISOString() });
  await notify(tx, await recipientFor(tx, b), "receipt", m, b.id);
}

export async function cancelBooking(actor: Actor, bookingId: string, reason: string) {
  return asService(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    if (!canCancelBooking(actor, b)) throw new AppError("forbidden", "This booking cannot be cancelled now.", 403);
    await tx`update booking_offers set status = 'withdrawn', responded_at = now() where booking_id = ${bookingId} and status = 'pending'`;
    await tx`update bookings set status = 'cancelled', cancelled_at = now(), cancel_reason = ${reason.slice(0, 300)} where id = ${bookingId}`;
    await releasePayment(tx, bookingId);
    if (b.driver_id) {
      const busyElsewhere = await tx`select 1 from bookings where driver_id = ${b.driver_id} and id <> ${bookingId} and status in ('en_route','arrived','on_board')`;
      if (busyElsewhere.length === 0) await tx`update drivers set status = 'available' where id = ${b.driver_id} and status = 'busy'`;
      const [d] = await tx`select p.id, p.email, p.phone from drivers d join profiles p on p.id = d.user_id where d.id = ${b.driver_id}`;
      await notify(tx, { userId: d.id, email: d.email, phone: d.phone }, "cancelled", simple("cancelled", { reference: b.reference, demo: b.is_demo }), bookingId);
    }
    await notify(tx, await recipientFor(tx, b), "cancelled", simple("cancelled", { reference: b.reference, demo: b.is_demo }), bookingId);
    return { status: "cancelled" };
  }, actor.userId);
}

// ---------------------------------------------------------------- after the trip
export async function rateBooking(actor: Actor, bookingId: string, stars: number, comment: string) {
  const s = z.number().int().min(1).max(5).parse(stars);
  return asService(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    if (!canRateBooking(actor, b)) throw new AppError("forbidden", "You can rate a trip once it is complete.", 403);
    await tx`insert into ratings (booking_id, customer_id, driver_id, stars, comment) values (${bookingId}, ${actor.userId}, ${b.driver_id}, ${s}, ${comment.slice(0, 1000)})
      on conflict (booking_id) do update set stars = excluded.stars, comment = excluded.comment`;
  }, actor.userId);
}

export const ComplaintInput = z.object({
  kind: z.enum(["complaint", "lost_property"]).default("complaint"),
  bookingId: z.string().uuid().nullish(),
  contactName: z.string().trim().max(120).default(""),
  contactDetails: z.string().trim().max(200).default(""),
  description: z.string().trim().min(10, "Please tell us a bit more (10 characters or more).").max(4000),
});

export async function createComplaint(actor: Actor | null, raw: unknown) {
  const input = ComplaintInput.parse(raw);
  // A signed-in user may only attach a booking they can see (RLS decides).
  let bookingId: string | null = null;
  if (input.bookingId && actor) {
    const rows = await asUser(actor.userId, (tx) => tx`select id from bookings where id = ${input.bookingId!}`);
    bookingId = rows[0]?.id ?? null;
  }
  return asService(async (tx) => {
    const [p] = actor ? await tx`select full_name, email, phone from profiles where id = ${actor.userId}` : [];
    const [c] = await tx`
      insert into complaints (kind, booking_id, user_id, contact_name, contact_details, description)
      values (${input.kind}, ${bookingId}, ${actor?.userId ?? null}, ${input.contactName || p?.full_name || ""},
        ${input.contactDetails || p?.email || p?.phone || ""}, ${input.description})
      returning id, reference`;
    const email = input.contactDetails.includes("@") ? input.contactDetails : (p?.email ?? null);
    if (email) await notify(tx, { userId: actor?.userId, email }, "complaint_received", simple("complaint_received", { reference: c.reference, demo: !env.liveBookings }), bookingId);
    return { reference: c.reference as string };
  }, actor?.userId);
}

// ---------------------------------------------------------------- reads
/** What the customer, hotel, driver or admin sees for one booking. The first read runs under RLS. */
export async function getBookingView(actor: Actor, bookingId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(bookingId)) return null;
  await tick().catch(() => {});
  const view = await asUser(actor.userId, async (tx) => {
    const [b] = await tx`select * from bookings where id = ${bookingId}`;
    if (!b) return null;
    const [driver] = b.driver_id ? await tx`select id, display_name, phv_licence_number from drivers where id = ${b.driver_id}` : [];
    const [vehicle] = b.vehicle_id ? await tx`select make, model, colour, registration from vehicles where id = ${b.vehicle_id}` : [];
    const [location] = b.driver_id ? await tx`select lat, lng, heading, updated_at from driver_locations where driver_id = ${b.driver_id}` : [];
    const [payment] = await tx`select provider, status, amount_authorised_pence, amount_captured_pence, receipt_number from payments where booking_id = ${bookingId}`;
    const [rating] = await tx`select stars, comment from ratings where booking_id = ${bookingId}`;
    return { booking: b, driver: driver ?? null, vehicle: vehicle ?? null, location: location ?? null, payment: payment ?? null, rating: rating ?? null };
  });
  if (!view) return null;
  const extra = await asService(async (tx) => {
    const [o] = await tx`select expires_at from booking_offers where booking_id = ${bookingId} and status = 'pending'`;
    const fallback = await tx`select 1 from booking_events where booking_id = ${bookingId} and event_type = 'admin_fallback'`;
    return { offerExpiresAt: (o?.expires_at as Date | undefined) ?? null, adminFallback: fallback.length > 0 };
  });
  let etaSeconds: number | null = null;
  const b = view.booking;
  if (view.location && ["accepted", "en_route"].includes(b.status)) {
    etaSeconds = await maps().route([{ lat: view.location.lat, lng: view.location.lng }, { lat: b.pickup_lat, lng: b.pickup_lng }]).then((r) => r.durationS).catch(() => null);
  } else if (view.location && b.status === "on_board") {
    etaSeconds = await maps().route([{ lat: view.location.lat, lng: view.location.lng }, { lat: b.dropoff_lat, lng: b.dropoff_lng }]).then((r) => r.durationS).catch(() => null);
  }
  return { ...view, ...extra, etaSeconds };
}

export type BookingView = NonNullable<Awaited<ReturnType<typeof getBookingView>>>;
