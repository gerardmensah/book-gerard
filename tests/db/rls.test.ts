import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actors, raw, resetState } from "./helpers";
import { asUser, closeDb } from "@/lib/db";

let a: Awaited<ReturnType<typeof actors>>;
let kwameTrip: string;
let offeredTrip: string;

beforeAll(async () => {
  a = await actors();
  await resetState(a);
  const [veh] = await raw`select id from vehicles where driver_id = ${a.kwame.driverId!}`;
  // One accepted trip for Kwame (booked by Tom) and one booking only *offered* to Kwame (booked by Amara).
  [{ id: kwameTrip }] = await raw`
    insert into bookings (customer_id, booked_by, passenger_name, pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng,
      pickup_time, distance_m, duration_s, fare_quote_pence, status, driver_id, vehicle_id, booking_source, accepted_at)
    values (${a.tom.userId}, ${a.tom.userId}, 'Tom Hughes', 'A', 51.5, -0.1, 'B', 51.52, -0.09, now(), 3000, 600, 1500, 'accepted', ${a.kwame.driverId!}, ${veh.id}, 'app', now())
    returning id`;
  [{ id: offeredTrip }] = await raw`
    insert into bookings (customer_id, booked_by, passenger_name, pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng,
      pickup_time, distance_m, duration_s, fare_quote_pence, status, booking_source)
    values (${a.amara.userId}, ${a.amara.userId}, 'Amara Okafor', 'C', 51.5, -0.1, 'D', 51.52, -0.09, now(), 3000, 600, 1500, 'requested', 'app')
    returning id`;
  await raw`insert into booking_offers (booking_id, driver_id, expires_at) values (${offeredTrip}, ${a.kwame.driverId!}, now() + interval '1 minute')`;
  await raw`insert into payments (booking_id, provider, status, amount_authorised_pence) values (${kwameTrip}, 'mock', 'authorised', 1875)`;
  await raw`insert into driver_locations (driver_id, lat, lng) values (${a.kwame.driverId!}, 51.5, -0.1) on conflict (driver_id) do nothing`;
});

afterAll(async () => {
  await resetState(a);
  await closeDb();
  await raw.end();
});

const ids = (rows: readonly { id?: string }[]) => rows.map((r) => r.id);

describe("RLS: bookings", () => {
  it("customers see only their own bookings", async () => {
    const mine = await asUser(a.amara.userId, (tx) => tx`select id, customer_id from bookings`);
    expect(mine.length).toBeGreaterThanOrEqual(3);
    expect(mine.every((b) => b.customer_id === a.amara.userId)).toBe(true);
    expect(ids(mine)).not.toContain(kwameTrip);
    const toms = await asUser(a.tom.userId, (tx) => tx`select id, customer_id from bookings`);
    expect(toms.every((b) => b.customer_id === a.tom.userId)).toBe(true);
    expect(ids(toms)).toContain(kwameTrip);
  });

  it("hotels see only their own account's bookings", async () => {
    const t = await asUser(a.thameside.userId, (tx) => tx`select business_account_id from bookings`);
    const [{ n }] = await raw`select count(*)::int as n from bookings where business_account_id = ${a.thameside.businessAccountId!}`;
    expect(n).toBeGreaterThanOrEqual(2);
    expect(t.length).toBe(n);
    expect(t.every((b) => b.business_account_id === a.thameside.businessAccountId)).toBe(true);
    const k = await asUser(a.kingsway.userId, (tx) => tx`select business_account_id from bookings`);
    expect(k.every((b) => b.business_account_id === a.kingsway.businessAccountId)).toBe(true);
  });

  it("drivers see only trips assigned to them, plus a job currently offered to them", async () => {
    const rows = await asUser(a.kwame.userId, (tx) => tx`select id, driver_id from bookings`);
    expect(ids(rows)).toContain(kwameTrip);
    expect(ids(rows)).toContain(offeredTrip);
    expect(rows.filter((r) => r.id !== offeredTrip).every((r) => r.driver_id === a.kwame.driverId)).toBe(true);
    const [{ n: total }] = await raw`select count(*)::int as n from bookings`;
    expect(rows.length).toBeLessThan(total);
    await raw`update booking_offers set status = 'expired' where booking_id = ${offeredTrip}`;
    const after = await asUser(a.kwame.userId, (tx) => tx`select id, driver_id from bookings`);
    expect(ids(after)).not.toContain(offeredTrip);
    expect(after.every((r) => r.driver_id === a.kwame.driverId)).toBe(true);
  });

  it("admin sees everything; signed-out visitors see nothing", async () => {
    const [{ n: total }] = await raw`select count(*)::int as n from bookings`;
    const all = await asUser(a.gerard.userId, (tx) => tx`select id from bookings`);
    expect(all.length).toBe(total);
    await expect(raw.begin(async (tx) => { await tx`set local role anon`; return tx`select id from bookings`; })).rejects.toThrow(/permission denied/);
  });
});

describe("RLS: everything else", () => {
  it("customers cannot read other people's data", async () => {
    await asUser(a.amara.userId, async (tx) => {
      expect((await tx`select id from profiles`).length).toBe(1);
      expect((await tx`select id from booking_events`).length).toBe(0);
      expect((await tx`select id from driver_documents`).length).toBe(0);
      expect((await tx`select id from business_accounts`).length).toBe(0);
      expect((await tx`select id from invoices`).length).toBe(0);
      expect((await tx`select id from complaint_notes`).length).toBe(0);
      expect((await tx`select booking_id from payments where booking_id = ${kwameTrip}`).length).toBe(0);
      expect((await tx`select user_id from saved_places`).every((r) => r.user_id === a.amara.userId)).toBe(true);
      expect((await tx`select user_id from complaints`).every((r) => r.user_id === a.amara.userId)).toBe(true);
    });
  });

  it("a customer sees their driver and live location only while their trip is active", async () => {
    const during = await asUser(a.tom.userId, (tx) => tx`select driver_id from driver_locations`);
    expect(during.map((r) => r.driver_id)).toEqual([a.kwame.driverId]);
    expect((await asUser(a.tom.userId, (tx) => tx`select id from drivers`)).length).toBeGreaterThanOrEqual(1);
    // Amara has no active trip with anyone:
    expect((await asUser(a.amara.userId, (tx) => tx`select driver_id from driver_locations`)).length).toBe(0);
    // Drivers see only their own row:
    expect((await asUser(a.kwame.userId, (tx) => tx`select id from drivers`)).map((r) => r.id)).toEqual([a.kwame.driverId]);
  });

  it("signed-in users cannot write bookings, payments or the audit log directly", async () => {
    const denied = /permission denied/;
    await expect(asUser(a.amara.userId, (tx) => tx`update bookings set fare_quote_pence = 1 where customer_id = ${a.amara.userId}`)).rejects.toThrow(denied);
    await expect(asUser(a.amara.userId, (tx) => tx`delete from bookings`)).rejects.toThrow(denied);
    await expect(asUser(a.amara.userId, (tx) => tx`update payments set status = 'captured'`)).rejects.toThrow(denied);
    await expect(asUser(a.amara.userId, (tx) => tx`insert into booking_events (booking_id, event_type) values (${kwameTrip}, 'x')`)).rejects.toThrow(denied);
    await expect(asUser(a.kwame.userId, (tx) => tx`update drivers set approval = 'approved', commission_pct = 0`)).rejects.toThrow(denied);
    await expect(asUser(a.kwame.userId, (tx) => tx`update driver_documents set status = 'verified'`)).rejects.toThrow(denied);
  });

  it("nobody can make themselves admin", async () => {
    await expect(asUser(a.amara.userId, (tx) => tx`update profiles set role = 'admin' where id = ${a.amara.userId}`)).rejects.toThrow(/permission denied/);
    await asUser(a.amara.userId, (tx) => tx`update profiles set full_name = 'Amara Okafor' where id = ${a.amara.userId}`);
    const other = await asUser(a.amara.userId, (tx) => tx`update profiles set full_name = 'hacked' where id = ${a.tom.userId} returning id`);
    expect(other.length).toBe(0);
  });

  it("saved places: own rows only", async () => {
    await expect(asUser(a.tom.userId, (tx) => tx`insert into saved_places (user_id, label, address, lat, lng) values (${a.amara.userId}, 'x', 'y', 51.5, -0.1)`)).rejects.toThrow(/row-level security/);
    const del = await asUser(a.tom.userId, (tx) => tx`delete from saved_places where user_id = ${a.amara.userId} returning id`);
    expect(del.length).toBe(0);
  });

  it("every public table has RLS switched on", async () => {
    const off = await raw`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`;
    expect(off.map((r) => r.relname)).toEqual([]);
  });
});

describe("compliance guards in the database", () => {
  it("the audit log is append-only", async () => {
    await expect(raw`update booking_events set event_type = 'x'`).rejects.toThrow(/AUDIT_LOG_IS_APPEND_ONLY/);
    await expect(raw`delete from booking_events`).rejects.toThrow(/AUDIT_LOG_IS_APPEND_ONLY/);
    await expect(raw`truncate booking_events`).rejects.toThrow(/AUDIT_LOG_IS_APPEND_ONLY|cannot truncate/);
  });

  it("bookings cannot be deleted or have their original record rewritten", async () => {
    await expect(raw`delete from bookings where id = ${kwameTrip}`).rejects.toThrow(/BOOKING_RECORDS_ARE_PERMANENT/);
    await expect(raw`update bookings set fare_quote_pence = 1 where id = ${kwameTrip}`).rejects.toThrow(/BOOKING_RECORD_IMMUTABLE/);
    await expect(raw`update bookings set pickup_address = 'elsewhere' where id = ${kwameTrip}`).rejects.toThrow(/BOOKING_RECORD_IMMUTABLE/);
    await expect(raw`update bookings set created_at = now() where id = ${kwameTrip}`).rejects.toThrow(/BOOKING_RECORD_IMMUTABLE/);
  });

  it("every booking is logged the moment it is made, with the full record", async () => {
    const [e] = await raw`select data from booking_events where booking_id = ${kwameTrip} and event_type = 'booking_recorded'`;
    for (const k of ["created_at", "passenger_name", "pickup_time", "pickup_address", "dropoff_address", "driver_id", "vehicle_id", "fare_quote_pence", "booking_source"]) {
      expect(e.data.record[k], k).toBeTruthy();
    }
  });

  it("a trip cannot start without a driver and vehicle on record", async () => {
    await expect(raw`update bookings set status = 'en_route' where id = ${offeredTrip}`).rejects.toThrow(/BOOKING_INCOMPLETE/);
  });

  it("a driver with an expired or unverified document cannot go available or be assigned", async () => {
    const d = a.kwame.driverId!;
    await raw`update driver_documents set expires_on = current_date - 1 where driver_id = ${d} and doc_type = 'insurance'`;
    await expect(raw`update drivers set status = 'available' where id = ${d}`).rejects.toThrow(/DRIVER_NOT_ELIGIBLE/);
    const [veh] = await raw`select id from vehicles where driver_id = ${d}`;
    await expect(raw`update bookings set status = 'accepted', driver_id = ${d}, vehicle_id = ${veh.id} where id = ${offeredTrip}`).rejects.toThrow(/DRIVER_NOT_ELIGIBLE/);
    await raw`update driver_documents set expires_on = current_date + 200, status = 'pending' where driver_id = ${d} and doc_type = 'insurance'`;
    await expect(raw`update drivers set status = 'available' where id = ${d}`).rejects.toThrow(/DRIVER_NOT_ELIGIBLE/);
    await raw`update driver_documents set status = 'verified' where driver_id = ${d} and doc_type = 'insurance'`;
    await raw`update drivers set status = 'available' where id = ${d}`;
    await raw`update drivers set approval = 'suspended' where id = ${d}`;
    expect((await raw`select status from drivers where id = ${d}`)[0].status).toBe("offline"); // suspension forces offline
    await raw`update drivers set approval = 'approved' where id = ${d}`;
  });
});
