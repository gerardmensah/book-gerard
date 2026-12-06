import postgres from "postgres";
import { DEMO } from "../../scripts/seed";
import type { Actor } from "@/lib/permissions";

export const URL = `postgres://postgres@127.0.0.1:${process.env.LOCAL_DB_PORT || "54329"}/bookgerard_test`;
process.env.DATABASE_URL = URL;

export const raw = postgres(URL, { max: 2, onnotice: () => {} });

export const SHARD = { address: "The Shard, 32 London Bridge St, London SE1 9SG", lat: 51.5045, lng: -0.0865 };
export const CANARY = { address: "Canada Square, London E14 5AB", lat: 51.5054, lng: -0.0235 };

export async function actors() {
  const [g] = await raw`select id from drivers where user_id = ${DEMO.admin.id}`;
  const [k] = await raw`select id from drivers where user_id = ${DEMO.driver2.id}`;
  const [t] = await raw`select business_account_id as id from business_users where user_id = ${DEMO.hotel.id}`;
  const [kw] = await raw`select business_account_id as id from business_users where user_id = ${DEMO.hotel2.id}`;
  return {
    gerard: { userId: DEMO.admin.id, role: "admin", driverId: g.id } as Actor,
    kwame: { userId: DEMO.driver2.id, role: "driver", driverId: k.id } as Actor,
    amara: { userId: DEMO.customer.id, role: "customer" } as Actor,
    tom: { userId: DEMO.customer2.id, role: "customer" } as Actor,
    thameside: { userId: DEMO.hotel.id, role: "hotel_account", businessAccountId: t.id } as Actor,
    kingsway: { userId: DEMO.hotel2.id, role: "hotel_account", businessAccountId: kw.id } as Actor,
  };
}

/** Puts drivers and settings back to a known state between tests. */
export async function resetState(a: Awaited<ReturnType<typeof actors>>) {
  await raw`update booking_offers set status = 'withdrawn' where status = 'pending'`;
  await raw`update bookings set status = 'cancelled' where status not in ('completed','cancelled','unfulfilled')`;
  await raw`update settings set dispatch_mode = 'single', offer_timeout_seconds = 60, scheduled_assignment = 'on_creation', tfl_operator_licence = ''`;
  await raw`update drivers set status = 'offline' where id = ${a.kwame.driverId!}`;
  await raw`delete from driver_locations where driver_id = ${a.kwame.driverId!}`;
  await raw`update drivers set status = 'available', approval = 'approved' where id = ${a.gerard.driverId!}`;
  await raw`insert into driver_locations (driver_id, lat, lng) values (${a.gerard.driverId!}, 51.5079, -0.0877)
    on conflict (driver_id) do update set lat = 51.5079, lng = -0.0877, updated_at = now()`;
}

export const bookingInput = (over: Record<string, unknown> = {}) => ({
  pickup: SHARD,
  dropoff: CANARY,
  addons: [],
  passengers: 2,
  luggage: 1,
  notes: "",
  passengerName: "Amara Okafor",
  passengerPhone: "+447700900003",
  passengerEmail: "",
  paymentMethod: "card",
  ...over,
});
