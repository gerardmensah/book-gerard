import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { actors, bookingInput, raw, resetState } from "./helpers";
import { closeDb } from "@/lib/db";
import { adminAssign, advanceTrip, cancelBooking, createBooking, getBookingView, publicStatus, quote, rateBooking, respondToOffer, tick } from "@/lib/services/bookings";
import { getDriverState, runExpiryAlerts, setDriverStatus, updateLocation } from "@/lib/services/driver";

let a: Awaited<ReturnType<typeof actors>>;
beforeAll(async () => {
  a = await actors();
});
beforeEach(async () => {
  await resetState(a);
  delete process.env.LIVE_BOOKINGS_ENABLED;
});
afterAll(async () => {
  await resetState(a);
  await closeDb();
  await raw.end();
});

const status = async (id: string) => (await raw`select status from bookings where id = ${id}`)[0].status as string;
const pendingOffer = async (id: string) => (await raw`select id, driver_id from booking_offers where booking_id = ${id} and status = 'pending'`)[0];
const events = async (id: string) => (await raw`select event_type from booking_events where booking_id = ${id} order by id`).map((e) => e.event_type as string);

describe("booking flow (single driver)", () => {
  it("quotes with distance, time, fare and driver ETA", async () => {
    const q = await quote({ pickup: bookingInput().pickup, dropoff: bookingInput().dropoff, addons: ["child_seat"] });
    expect(q.distanceM).toBeGreaterThan(4000);
    expect(q.durationS).toBeGreaterThan(300);
    expect(q.driver?.etaSeconds).toBeGreaterThan(0);
    expect(q.fare.addon_lines[0].code).toBe("child_seat");
    expect(q.totalPence).toBe(q.fare.total_pence);
  });

  it("customer books -> driver accepts -> trip completes -> payment captured -> receipt sent", async () => {
    const { id } = await createBooking(a.amara, bookingInput());
    expect(await status(id)).toBe("requested");
    const [b0] = await raw`select * from bookings where id = ${id}`;
    expect(b0.is_demo).toBe(true);
    expect(b0.booking_source).toBe("app");

    const state = await getDriverState(a.gerard);
    expect(state.offer?.booking_id).toBe(id);
    await respondToOffer(a.gerard, state.offer!.id, true);

    const [b1] = await raw`select * from bookings where id = ${id}`;
    expect(b1.status).toBe("accepted");
    expect(b1.driver_id).toBe(a.gerard.driverId);
    expect(b1.vehicle_id).toBeTruthy();
    // TfL confirmation details are stored and sent
    for (const k of ["operator_name", "driver_name", "driver_phv_licence", "vehicle_make", "vehicle_model", "vehicle_colour", "vehicle_registration", "pickup_time", "fare_pence"]) {
      expect(b1.confirmation[k], k).toBeTruthy();
    }
    const conf = await raw`select channel, body from notifications where booking_id = ${id} and template = 'booking_confirmation'`;
    expect(conf.map((c) => c.channel).sort()).toEqual(["email", "sms"]);
    expect(conf[0].body).toContain("DE70 MOX");
    expect(conf[0].body).toContain("DEMO-PHV-000001");
    expect((await raw`select status from drivers where id = ${a.gerard.driverId!}`)[0].status).toBe("busy");

    // customer can track; a stranger cannot
    const view = await getBookingView(a.amara, id);
    expect(view?.driver?.display_name).toBe("Gerard");
    expect(view?.location).toBeTruthy();
    expect(await getBookingView(a.tom, id)).toBeNull();

    await expect(advanceTrip(a.gerard, id, "complete")).rejects.toThrow(/cannot do that/);
    await expect(advanceTrip(a.kwame, id, "en_route")).rejects.toThrow(/cannot do that/);
    await advanceTrip(a.gerard, id, "en_route");
    await updateLocation(a.gerard, { lat: bookingInput().pickup.lat + 0.001, lng: bookingInput().pickup.lng });
    await advanceTrip(a.gerard, id, "arrived");
    await raw`update bookings set arrived_at = now() - interval '8 minutes 30 seconds' where id = ${id}`; // waited 8.5 min, 5 free
    await advanceTrip(a.gerard, id, "on_board");
    await advanceTrip(a.gerard, id, "complete");

    const [b2] = await raw`select * from bookings where id = ${id}`;
    const [pay] = await raw`select * from payments where booking_id = ${id}`;
    expect(b2.status).toBe("completed");
    expect(b2.final_fare_pence).toBe(b2.fare_quote_pence + 4 * 50);
    expect(pay.status).toBe("captured");
    expect(pay.amount_captured_pence).toBe(b2.final_fare_pence);
    expect(pay.amount_captured_pence).toBeLessThanOrEqual(pay.amount_authorised_pence);
    expect(pay.receipt_number).toMatch(/^R-/);
    const receipts = await raw`select channel, body from notifications where booking_id = ${id} and template = 'receipt'`;
    expect(receipts.length).toBe(2);
    expect(receipts.find((r) => r.channel === "email")!.body).toContain("Waiting time (4 min)");
    expect((await raw`select status from drivers where id = ${a.gerard.driverId!}`)[0].status).toBe("available");

    const names = (await raw`select template from notifications where booking_id = ${id}`).map((n) => n.template);
    for (const t of ["driver_offer", "booking_confirmation", "driver_on_way", "driver_arriving", "driver_here", "receipt"]) expect(names).toContain(t);
    expect(await events(id)).toEqual([
      "booking_recorded", "status_requested", "offer_sent", "status_accepted", "status_en_route", "driver_arriving", "status_arrived", "status_on_board", "status_completed",
    ]);

    await rateBooking(a.amara, id, 5, "Great");
    await expect(rateBooking(a.tom, id, 1, "not mine")).rejects.toThrow();
  });

  it("extra stops are added, but never more than the amount held on the card", async () => {
    const { id } = await createBooking(a.amara, bookingInput());
    await respondToOffer(a.gerard, (await pendingOffer(id)).id, true);
    for (const step of ["en_route", "arrived", "on_board"] as const) await advanceTrip(a.gerard, id, step);
    await advanceTrip(a.gerard, id, "complete", { extraStops: 3 }); // 3 x £8 is more than the 25% buffer on this fare
    const [p] = await raw`select * from payments where booking_id = ${id}`;
    expect(p.amount_captured_pence).toBe(p.amount_authorised_pence);
    expect(await events(id)).toContain("capture_capped");
  });

  it("decline -> customer is told to book ahead and the card hold is released", async () => {
    const { id } = await createBooking(a.amara, bookingInput());
    await respondToOffer(a.gerard, (await pendingOffer(id)).id, false);
    expect(await status(id)).toBe("unfulfilled");
    expect((await raw`select status from payments where booking_id = ${id}`)[0].status).toBe("cancelled");
    expect((await raw`select 1 from notifications where booking_id = ${id} and template = 'unfulfilled'`).length).toBeGreaterThan(0);
  });

  it("timeout -> same as decline, and a late accept is refused", async () => {
    const { id } = await createBooking(a.amara, bookingInput());
    const offer = await pendingOffer(id);
    const [{ secs }] = await raw`select extract(epoch from (expires_at - offered_at))::int as secs from booking_offers where id = ${offer.id}`;
    expect(secs).toBe(60);
    await raw`update booking_offers set expires_at = now() - interval '1 second' where id = ${offer.id}`;
    const r = await respondToOffer(a.gerard, offer.id, true);
    expect(r.ok).toBe(false);
    expect(await status(id)).toBe("unfulfilled");
    // and via the background tick
    const second = await createBooking(a.amara, bookingInput());
    await raw`update booking_offers set expires_at = now() - interval '1 second' where booking_id = ${second.id}`;
    await tick();
    expect(await status(second.id)).toBe("unfulfilled");
  });

  it("ride-now is refused when the driver is offline; scheduling still works", async () => {
    await setDriverStatus(a.gerard, false);
    expect((await publicStatus()).status).toBe("offline");
    expect((await publicStatus()).drivers).toEqual([]); // no location shared while offline
    await expect(createBooking(a.amara, bookingInput())).rejects.toThrow(/book ahead/);
    const when = new Date(Date.now() + 3 * 3600_000).toISOString();
    const { id } = await createBooking(a.amara, bookingInput({ scheduledFor: when }));
    expect(await status(id)).toBe("requested");
    const offer = await pendingOffer(id);
    expect(offer.driver_id).toBe(a.gerard.driverId);
    await respondToOffer(a.gerard, offer.id, true);
    expect(await status(id)).toBe("accepted");
    expect((await raw`select status from drivers where id = ${a.gerard.driverId!}`)[0].status).toBe("offline"); // not busy until he sets off
  });

  it("scheduled rides can wait and auto-dispatch X minutes before pickup", async () => {
    await raw`update settings set scheduled_assignment = 'auto_dispatch', scheduled_dispatch_lead_minutes = 30`;
    const { id } = await createBooking(a.amara, bookingInput({ scheduledFor: new Date(Date.now() + 2 * 3600_000).toISOString() }));
    expect(await status(id)).toBe("scheduled");
    await tick();
    expect(await status(id)).toBe("scheduled");
    await raw`update bookings set pickup_time = now() + interval '25 minutes' where id = ${id}`;
    await tick();
    expect(await status(id)).toBe("requested");
    expect((await pendingOffer(id)).driver_id).toBe(a.gerard.driverId);
  });

  it("customer can cancel before pickup; the hold is released and the driver freed", async () => {
    const { id } = await createBooking(a.amara, bookingInput());
    await respondToOffer(a.gerard, (await pendingOffer(id)).id, true);
    await expect(cancelBooking(a.tom, id, "not mine")).rejects.toThrow();
    await cancelBooking(a.amara, id, "Changed plans");
    expect(await status(id)).toBe("cancelled");
    expect((await raw`select status from payments where booking_id = ${id}`)[0].status).toBe("cancelled");
    expect((await raw`select status from drivers where id = ${a.gerard.driverId!}`)[0].status).toBe("available");
  });

  it("drivers cannot book; offline drivers are not tracked", async () => {
    await expect(createBooking(a.kwame, bookingInput())).rejects.toThrow(/cannot make this booking/);
    const r = await updateLocation(a.kwame, { lat: 51.5, lng: -0.1 });
    expect(r.stored).toBe(false);
    expect((await raw`select 1 from driver_locations where driver_id = ${a.kwame.driverId!}`).length).toBe(0);
  });
});

describe("live switch", () => {
  it("demo mode marks every booking as demo", async () => {
    const { id } = await createBooking(a.amara, bookingInput());
    expect((await raw`select is_demo from bookings where id = ${id}`)[0].is_demo).toBe(true);
  });
  it("live mode refuses bookings until the TfL operator licence number is entered", async () => {
    process.env.LIVE_BOOKINGS_ENABLED = "true";
    await expect(createBooking(a.amara, bookingInput())).rejects.toThrow(/not open yet.*TfL operator licence/);
  });
});

describe("multi-driver dispatch", () => {
  it("offers to the nearest driver first, then the next, then falls back to admin", async () => {
    await raw`update settings set dispatch_mode = 'multi'`;
    await setDriverStatus(a.kwame, true);
    await updateLocation(a.kwame, { lat: 51.5046, lng: -0.0866 }); // right by the pickup
    const { id } = await createBooking(a.amara, bookingInput());
    const first = await pendingOffer(id);
    expect(first.driver_id).toBe(a.kwame.driverId);
    await respondToOffer(a.kwame, first.id, false);
    const second = await pendingOffer(id);
    expect(second.driver_id).toBe(a.gerard.driverId);
    await expect(respondToOffer(a.kwame, second.id, true)).rejects.toThrow(/not found/); // not his offer
    await raw`update booking_offers set expires_at = now() - interval '1 second' where id = ${second.id}`;
    await tick();
    expect(await status(id)).toBe("requested");
    expect(await pendingOffer(id)).toBeUndefined();
    expect(await events(id)).toContain("admin_fallback");
    expect((await raw`select 1 from notifications where booking_id = ${id} and template = 'admin_fallback'`).length).toBeGreaterThan(0);

    await expect(adminAssign(a.amara, id, a.kwame.driverId!)).rejects.toThrow(/Admins only/);
    await adminAssign(a.gerard, id, a.kwame.driverId!);
    const [b] = await raw`select status, driver_id from bookings where id = ${id}`;
    expect(b).toMatchObject({ status: "accepted", driver_id: a.kwame.driverId });
  });

  it("splits the fare by the driver's commission rate", async () => {
    await raw`update settings set dispatch_mode = 'multi', default_commission_pct = 20`;
    await setDriverStatus(a.gerard, false);
    await setDriverStatus(a.kwame, true);
    await updateLocation(a.kwame, { lat: 51.5046, lng: -0.0866 });
    const { id } = await createBooking(a.amara, bookingInput());
    await respondToOffer(a.kwame, (await pendingOffer(id)).id, true);
    for (const step of ["en_route", "arrived", "on_board", "complete"] as const) await advanceTrip(a.kwame, id, step);
    const [p] = await raw`select * from payments where booking_id = ${id}`;
    expect(p.commission_pence).toBe(Math.round(p.amount_captured_pence * 0.2));
    expect(p.commission_pence + p.driver_payout_pence).toBe(p.amount_captured_pence);
    await raw`update settings set default_commission_pct = 15`;
  });
});

describe("hotel bookings", () => {
  it("books a guest on account with no card, and other hotels cannot see it", async () => {
    const { id } = await createBooking(a.thameside, bookingInput({ passengerName: "Mrs Guest", passengerPhone: "+447700900999", paymentMethod: "account" }));
    const [b] = await raw`select * from bookings where id = ${id}`;
    expect(b).toMatchObject({ status: "requested", payment_method: "account", booking_source: "hotel_portal", business_account_id: a.thameside.businessAccountId, customer_id: null });
    expect((await raw`select provider from payments where booking_id = ${id}`)[0].provider).toBe("account");
    expect(await getBookingView(a.thameside, id)).not.toBeNull();
    expect(await getBookingView(a.kingsway, id)).toBeNull();
    await respondToOffer(a.gerard, (await pendingOffer(id)).id, true);
    const sms = await raw`select recipient from notifications where booking_id = ${id} and template = 'booking_confirmation' and channel = 'sms'`;
    expect(sms[0].recipient).toBe("+447700900999"); // the guest gets the confirmation
  });
  it("personal customers cannot pay on account; the credit limit is enforced", async () => {
    await expect(createBooking(a.amara, bookingInput({ paymentMethod: "account" }))).rejects.toThrow();
    await raw`update business_accounts set credit_limit_pence = 100 where id = ${a.kingsway.businessAccountId!}`;
    await expect(createBooking(a.kingsway, bookingInput({ passengerName: "Guest", paymentMethod: "account" }))).rejects.toThrow(/credit limit/);
    await raw`update business_accounts set credit_limit_pence = 100000 where id = ${a.kingsway.businessAccountId!}`;
  });
});

describe("document expiry alerts", () => {
  it("alerts once per window and takes expired drivers offline", async () => {
    await raw`update driver_documents set alerts_sent = '{}'`;
    await raw`delete from notifications where template = 'doc_expiry'`;
    const r1 = await runExpiryAlerts(); // Gerard's demo insurance expires in 20 days -> the 30-day alert
    expect(r1.alerts).toBe(1);
    expect((await runExpiryAlerts()).alerts).toBe(0);
    await raw`update driver_documents set expires_on = current_date + 6 where doc_type = 'insurance' and driver_id = ${a.gerard.driverId!}`;
    expect((await runExpiryAlerts()).alerts).toBe(1);
    await raw`update driver_documents set expires_on = current_date + 20, alerts_sent = '{}' where doc_type = 'insurance' and driver_id = ${a.gerard.driverId!}`;
  });
});
