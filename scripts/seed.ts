// Seeds the database.
//   npm run db:seed            -> essentials only: settings, pricing, add-ons, the operator (admin + driver) account
//   npm run db:seed -- --demo  -> also demo customers, hotels and sample bookings
// On Supabase the users are created through the Auth admin API. On local Postgres they are inserted directly.
import "dotenv/config";
import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";

export const DEMO = {
  admin: { id: "00000000-0000-4000-8000-000000000001", email: process.env.SEED_ADMIN_EMAIL || "gerard@bookgerard.test", name: "Gerard Mensah", phone: "+447700900001" },
  driver2: { id: "00000000-0000-4000-8000-000000000002", email: "kwame.driver@bookgerard.test", name: "Kwame Boateng", phone: "+447700900002" },
  customer: { id: "00000000-0000-4000-8000-000000000003", email: "amara.customer@bookgerard.test", name: "Amara Okafor", phone: "+447700900003" },
  customer2: { id: "00000000-0000-4000-8000-000000000004", email: "tom.customer@bookgerard.test", name: "Tom Hughes", phone: "+447700900004" },
  hotel: { id: "00000000-0000-4000-8000-000000000005", email: "frontdesk@thameside-hotel.test", name: "Priya (Thameside Hotel)", phone: "+447700900005" },
  hotel2: { id: "00000000-0000-4000-8000-000000000006", email: "concierge@kingsway-suites.test", name: "Daniel (Kingsway Suites)", phone: "+447700900006" },
} as const;

type SeedUser = { id: string; email: string; name: string; phone: string };

export async function seed(url: string, opts: { demo: boolean; log?: boolean }) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  const log = (...a: unknown[]) => opts.log !== false && console.log(...a);
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supaKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const admin = supaUrl && supaKey ? createClient(supaUrl, supaKey, { auth: { persistSession: false } }) : null;

  async function ensureUser(u: SeedUser, role: string): Promise<string> {
    let id: string = u.id;
    const existing = await sql`select id from auth.users where email = ${u.email}`;
    if (existing[0]) id = existing[0].id;
    else if (admin) {
      const { data, error } = await admin.auth.admin.createUser({ email: u.email, email_confirm: true, user_metadata: { full_name: u.name } });
      if (error || !data.user) throw new Error(`Could not create ${u.email}: ${error?.message}`);
      id = data.user.id;
    } else {
      await sql`insert into auth.users (id, email, raw_user_meta_data) values (${u.id}, ${u.email}, ${JSON.stringify({ full_name: u.name })}::text::jsonb)`;
    }
    await sql`insert into profiles (id, email, full_name, phone, role) values (${id}, ${u.email}, ${u.name}, ${u.phone}, ${role})
      on conflict (id) do update set role = excluded.role, full_name = excluded.full_name, phone = coalesce(profiles.phone, excluded.phone)`;
    return id;
  }

  try {
    // ---- essentials
    await sql`
      update settings set
        support_email = case when support_email = '' then ${DEMO.admin.email} else support_email end,
        operating_centre_address = case when operating_centre_address = '' and ${opts.demo} then 'DEMO ADDRESS - replace in Admin > Settings' else operating_centre_address end
      where id = 1`;
    if ((await sql`select 1 from pricing_rules`).length === 0) {
      const airports = [
        { code: "LHR", name: "Heathrow", lat: 51.47, lng: -0.4543, radius_m: 3500, pickup_pence: 700, dropoff_pence: 600 },
        { code: "LGW", name: "Gatwick", lat: 51.1537, lng: -0.1821, radius_m: 3000, pickup_pence: 1000, dropoff_pence: 600 },
        { code: "LCY", name: "London City", lat: 51.5048, lng: 0.0495, radius_m: 1200, pickup_pence: 500, dropoff_pence: 0 },
        { code: "STN", name: "Stansted", lat: 51.886, lng: 0.2389, radius_m: 3000, pickup_pence: 1000, dropoff_pence: 700 },
        { code: "LTN", name: "Luton", lat: 51.8763, lng: -0.3717, radius_m: 2500, pickup_pence: 1000, dropoff_pence: 600 },
      ];
      await sql`insert into pricing_rules (name, airport_surcharges) values ('Standard', ${JSON.stringify(airports)}::text::jsonb)`;
    }
    for (const a of [
      ["meet_greet", "Airport meet & greet", "Driver meets you in arrivals with a name board.", 1200],
      ["extra_stop", "Extra stop", "One extra stop on the way.", 800],
      ["child_seat", "Child seat request", "Subject to availability. We will confirm.", 500],
    ] as const) {
      await sql`insert into addons (code, name, description, price_pence) values (${a[0]}, ${a[1]}, ${a[2]}, ${a[3]}) on conflict (code) do nothing`;
    }

    const gerardId = await ensureUser(DEMO.admin, "admin");
    const [gd] = await sql`
      insert into drivers (user_id, display_name, phv_licence_number, approval, commission_pct)
      values (${gerardId}, 'Gerard', ${opts.demo ? "DEMO-PHV-000001" : ""}, ${opts.demo ? "approved" : "pending"}, 0)
      on conflict (user_id) do update set display_name = excluded.display_name returning id`;
    await sql`update settings set primary_driver_id = ${gd.id} where primary_driver_id is null`;
    log("operator account:", DEMO.admin.email);

    if (!opts.demo) return;

    // ---- demo data (clearly fake licence numbers and plates)
    const in1y = new Date(Date.now() + 300 * 86_400_000).toISOString().slice(0, 10);
    const in20d = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
    async function setUpDriver(driverId: string, veh: [string, string, string, string, string], insuranceExpiry: string) {
      if ((await sql`select 1 from vehicles where driver_id = ${driverId}`).length === 0) {
        await sql`insert into vehicles (driver_id, make, model, colour, registration, vehicle_licence_number, seats) values (${driverId}, ${veh[0]}, ${veh[1]}, ${veh[2]}, ${veh[3]}, ${veh[4]}, 4)`;
      }
      if ((await sql`select 1 from driver_documents where driver_id = ${driverId}`).length === 0) {
        for (const [t, exp] of [["phv_driver_licence", in1y], ["vehicle_licence", in1y], ["insurance", insuranceExpiry]] as const) {
          await sql`insert into driver_documents (driver_id, doc_type, file_path, file_name, expires_on, status, verified_by, verified_at)
            values (${driverId}, ${t}, ${`demo/${t}.pdf`}, ${`${t}-demo.pdf`}, ${exp}, 'verified', ${gerardId}, now())`;
        }
      }
    }
    await setUpDriver(gd.id, ["Toyota", "Prius", "Black", "DE70 MOX", "DEMO-VEH-000001"], in20d);
    await sql`update drivers set approval = 'approved' where id = ${gd.id}`;
    await sql`update drivers set status = 'available' where id = ${gd.id} and status = 'offline'`;
    await sql`insert into driver_locations (driver_id, lat, lng) values (${gd.id}, 51.5079, -0.0877) on conflict (driver_id) do nothing`;

    const kwameUser = await ensureUser(DEMO.driver2, "driver");
    const [kd] = await sql`
      insert into drivers (user_id, display_name, phv_licence_number, approval) values (${kwameUser}, 'Kwame', 'DEMO-PHV-000002', 'approved')
      on conflict (user_id) do update set display_name = excluded.display_name returning id`;
    await setUpDriver(kd.id, ["Kia", "Niro", "Silver", "DE71 MOY", "DEMO-VEH-000002"], in1y);

    const customerId = await ensureUser(DEMO.customer, "customer");
    const customer2Id = await ensureUser(DEMO.customer2, "customer");
    const hotelUser = await ensureUser(DEMO.hotel, "hotel_account");
    const hotel2User = await ensureUser(DEMO.hotel2, "hotel_account");

    async function ensureBusiness(name: string, email: string, terms: number, limit: number, userId: string): Promise<string> {
      let [b] = await sql`select id from business_accounts where name = ${name}`;
      if (!b) [b] = await sql`insert into business_accounts (name, billing_email, billing_address, credit_terms_days, credit_limit_pence)
        values (${name}, ${email}, ${name + ", London (demo address)"}, ${terms}, ${limit}) returning id`;
      await sql`insert into business_users (business_account_id, user_id) values (${b.id}, ${userId}) on conflict (user_id) do nothing`;
      return b.id;
    }
    const thameside = await ensureBusiness("Thameside Hotel", "accounts@thameside-hotel.test", 30, 200000, hotelUser);
    await ensureBusiness("Kingsway Suites", "accounts@kingsway-suites.test", 14, 100000, hotel2User);

    if ((await sql`select 1 from saved_places where user_id = ${customerId}`).length === 0) {
      await sql`insert into saved_places (user_id, label, address, lat, lng) values
        (${customerId}, 'Home', '12 Camden Lock Pl, London NW1 8AF', 51.5414, -0.1456),
        (${customerId}, 'Work', 'Canada Square, London E14 5AB', 51.5054, -0.0235)`;
    }

    if ((await sql`select 1 from bookings`).length === 0) {
      const [veh] = await sql`select id, make, model, colour, registration from vehicles where driver_id = ${gd.id} limit 1`;
      const samples = [
        { who: customerId, biz: null, name: DEMO.customer.name, from: ["The Shard, 32 London Bridge St, London SE1 9SG", 51.5045, -0.0865], to: ["Heathrow Terminal 5, Hounslow TW6 2GA", 51.4723, -0.4885], m: 28500, s: 3300, fare: 7950, daysAgo: 12, pay: "card" },
        { who: customerId, biz: null, name: DEMO.customer.name, from: ["Camden Lock Pl, London NW1 8AF", 51.5414, -0.1456], to: ["Canada Square, London E14 5AB", 51.5054, -0.0235], m: 11800, s: 1900, fare: 2990, daysAgo: 5, pay: "card" },
        { who: customer2Id, biz: null, name: DEMO.customer2.name, from: ["Paddington Station, Praed St, London W2 1HQ", 51.5154, -0.1755], to: ["The O2, Peninsula Square, London SE10 0DX", 51.503, 0.0032], m: 16900, s: 2700, fare: 4150, daysAgo: 2, pay: "card" },
        { who: null, biz: thameside, name: "Mr J. Alvarez (guest)", from: ["Thameside Hotel, London SE1", 51.5062, -0.0912], to: ["London City Airport, Hartmann Rd, London E16 2PX", 51.5048, 0.0495], m: 13200, s: 1800, fare: 3320, daysAgo: 35, pay: "account" },
        { who: null, biz: thameside, name: "Ms L. Chen (guest)", from: ["Thameside Hotel, London SE1", 51.5062, -0.0912], to: ["St Pancras International, Euston Rd, London N1C 4QP", 51.5322, -0.126], m: 5600, s: 1200, fare: 1730, daysAgo: 33, pay: "account" },
      ] as const;
      for (const x of samples) {
        const when = new Date(Date.now() - x.daysAgo * 86_400_000);
        const done = new Date(when.getTime() + x.s * 1000);
        const conf = { operator_name: "Mensah Labs", tfl_operator_licence: "", driver_name: "Gerard", driver_phv_licence: "DEMO-PHV-000001", vehicle_make: veh.make, vehicle_model: veh.model, vehicle_colour: veh.colour, vehicle_registration: veh.registration, pickup_time: when.toISOString(), pickup_address: x.from[0], dropoff_address: x.to[0], fare_pence: x.fare };
        const [b] = await sql`
          insert into bookings (customer_id, booked_by, business_account_id, passenger_name, pickup_address, pickup_lat, pickup_lng,
            dropoff_address, dropoff_lat, dropoff_lng, pickup_time, distance_m, duration_s, fare_quote_pence, final_fare_pence, status,
            driver_id, vehicle_id, booking_source, payment_method, is_demo, confirmation, created_at, accepted_at, en_route_at, arrived_at, on_board_at, completed_at)
          values (${x.who}, ${x.who ?? hotelUser}, ${x.biz}, ${x.name}, ${x.from[0]}, ${x.from[1]}, ${x.from[2]}, ${x.to[0]}, ${x.to[1]}, ${x.to[2]},
            ${when}, ${x.m}, ${x.s}, ${x.fare}, ${x.fare}, 'completed', ${gd.id}, ${veh.id}, ${x.biz ? "hotel_portal" : "app"}, ${x.pay}, true,
            ${JSON.stringify(conf)}::text::jsonb, ${new Date(when.getTime() - 900_000)}, ${new Date(when.getTime() - 840_000)}, ${new Date(when.getTime() - 800_000)}, ${when}, ${when}, ${done})
          returning id, reference`;
        if (x.pay === "card") {
          await sql`insert into payments (booking_id, provider, provider_ref, status, amount_authorised_pence, amount_captured_pence, driver_payout_pence, receipt_number, receipt_sent_at)
            values (${b.id}, 'mock', ${"mock_pi_seed_" + b.reference}, 'captured', ${Math.round(x.fare * 1.25)}, ${x.fare}, ${x.fare}, ${"R-" + b.reference.slice(3)}, ${done})`;
          await sql`insert into ratings (booking_id, customer_id, driver_id, stars, comment) values (${b.id}, ${x.who}, ${gd.id}, 5, 'Smooth ride, on time.')`;
        } else {
          await sql`insert into payments (booking_id, provider, status, amount_authorised_pence, driver_payout_pence, receipt_number)
            values (${b.id}, 'account', 'pending', ${x.fare}, ${x.fare}, ${"R-" + b.reference.slice(3)})`;
        }
      }
      await sql`insert into complaints (kind, user_id, contact_name, contact_details, description) values
        ('lost_property', ${customerId}, ${DEMO.customer.name}, ${DEMO.customer.email}, 'Demo: I think I left a black umbrella on the back seat.')`;
    }
    log("demo data ready. Demo sign-ins:", Object.values(DEMO).map((u) => u.email).join(", "));
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.endsWith("seed.ts")) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  seed(url, { demo: process.argv.includes("--demo") }).then(() => console.log("seed complete"));
}
