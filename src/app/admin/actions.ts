"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { errorMessage } from "@/lib/api";
import { requireSession, type Session } from "@/lib/auth";
import { asService, j } from "@/lib/db";
import { AppError, env } from "@/lib/env";
import { payments } from "@/lib/payments";
import { DOC_TYPES } from "@/lib/permissions";
import { ensureUserByEmail, generateInvoice } from "@/lib/services/admin";
import { adminAssign, cancelBooking } from "@/lib/services/bookings";

/** Runs an admin-only change, then returns to the page with a tick or a clear error. */
async function run(formData: FormData, fn: (s: Session) => Promise<string | void>) {
  const back = String(formData.get("back") ?? "/admin");
  const path = back.startsWith("/admin") ? back : "/admin";
  let note: string;
  try {
    const s = await requireSession("admin");
    note = "ok=" + encodeURIComponent((await fn(s)) ?? "Saved.");
  } catch (e) {
    note = "error=" + encodeURIComponent(errorMessage(e).message);
  }
  revalidatePath("/admin", "layout");
  redirect(path + (path.includes("?") ? "&" : "?") + note);
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const pounds = (f: FormData, k: string) => {
  const n = Number(str(f, k));
  if (!Number.isFinite(n) || n < 0 || n > 10000) throw new AppError("invalid", `Enter a valid amount for ${k.replace(/_/g, " ")}.`);
  return Math.round(n * 100);
};
const int = (f: FormData, k: string, min: number, max: number) => {
  const n = Number(str(f, k));
  if (!Number.isInteger(n) || n < min || n > max) throw new AppError("invalid", `${k.replace(/_/g, " ")} must be between ${min} and ${max}.`);
  return n;
};

// ---------------------------------------------------------------- settings
export async function saveSettings(f: FormData) {
  await run(f, async () => {
    const accent = str(f, "accent_color");
    if (!/^#[0-9a-fA-F]{6}$/.test(accent)) throw new AppError("invalid", "Accent colour must look like #e0a526.");
    const email = str(f, "support_email");
    if (email && !z.string().email().safeParse(email).success) throw new AppError("invalid", "Enter a valid support email.");
    const primary = str(f, "primary_driver_id") || null;
    await asService((tx) => tx`
      update settings set brand_name = ${str(f, "brand_name") || "Neighbour Drivers"}, brand_tagline = ${str(f, "brand_tagline")}, community_name = ${str(f, "community_name") || "Royal Wharf"}, accent_color = ${accent},
        operator_name = ${str(f, "operator_name")}, tfl_operator_licence = ${str(f, "tfl_operator_licence")},
        operating_centre_address = ${str(f, "operating_centre_address")}, support_phone = ${str(f, "support_phone")}, support_email = ${email},
        dispatch_mode = ${str(f, "dispatch_mode") === "multi" ? "multi" : "single"}, primary_driver_id = ${primary},
        offer_timeout_seconds = ${int(f, "offer_timeout_seconds", 10, 600)},
        scheduled_assignment = ${str(f, "scheduled_assignment") === "auto_dispatch" ? "auto_dispatch" : "on_creation"},
        scheduled_dispatch_lead_minutes = ${int(f, "scheduled_dispatch_lead_minutes", 5, 240)},
        default_commission_pct = ${int(f, "default_commission_pct", 0, 100)}, auth_buffer_pct = ${int(f, "auth_buffer_pct", 0, 100)},
        price_beat_enabled = ${str(f, "price_beat_enabled") === "on"}, price_beat_pct = ${int(f, "price_beat_pct", 0, 50)}, price_beat_floor_pct = ${int(f, "price_beat_floor_pct", 30, 100)}, updated_at = now()
      where id = 1`);
  });
}

// ---------------------------------------------------------------- pricing
export async function savePricing(f: FormData) {
  await run(f, async () => {
    const mult = Number(str(f, "night_multiplier"));
    if (!(mult >= 1 && mult <= 5)) throw new AppError("invalid", "Night multiplier must be between 1 and 5 (1 = no night rate).");
    const time = (k: string) => {
      const v = str(f, k);
      if (!/^\d{2}:\d{2}$/.test(v)) throw new AppError("invalid", "Enter night times as HH:MM.");
      return v;
    };
    const codes = f.getAll("airport_code").map(String);
    const airports = codes.map((code, i) => ({
      code,
      name: String(f.getAll("airport_name")[i]),
      lat: Number(f.getAll("airport_lat")[i]),
      lng: Number(f.getAll("airport_lng")[i]),
      radius_m: Number(f.getAll("airport_radius")[i]),
      pickup_pence: Math.round(Number(f.getAll("airport_pickup")[i]) * 100),
      dropoff_pence: Math.round(Number(f.getAll("airport_dropoff")[i]) * 100),
    }));
    if (airports.some((a) => !Number.isFinite(a.pickup_pence) || !Number.isFinite(a.dropoff_pence) || a.pickup_pence < 0 || a.dropoff_pence < 0)) throw new AppError("invalid", "Airport surcharges must be amounts in pounds.");
    await asService((tx) => tx`
      update pricing_rules set base_fare_pence = ${pounds(f, "base_fare")}, per_mile_pence = ${pounds(f, "per_mile")}, per_minute_pence = ${pounds(f, "per_minute")},
        minimum_fare_pence = ${pounds(f, "minimum_fare")}, waiting_free_minutes = ${int(f, "waiting_free_minutes", 0, 60)},
        waiting_per_minute_pence = ${pounds(f, "waiting_per_minute")}, night_multiplier = ${mult}, night_start = ${time("night_start")}, night_end = ${time("night_end")},
        airport_surcharges = ${j(airports)}::text::jsonb, updated_at = now()
      where active`);
    return "Pricing saved. New quotes use it straight away.";
  });
}

export async function saveAddon(f: FormData) {
  await run(f, async () => {
    const id = str(f, "id");
    const name = str(f, "name");
    if (name.length < 2) throw new AppError("invalid", "Give the add-on a name.");
    const active = f.get("active") === "on";
    if (id) await asService((tx) => tx`update addons set name = ${name}, description = ${str(f, "description")}, price_pence = ${pounds(f, "price")}, active = ${active} where id = ${id}`);
    else {
      const code = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
      await asService((tx) => tx`insert into addons (code, name, description, price_pence, active) values (${code}, ${name}, ${str(f, "description")}, ${pounds(f, "price")}, true)`);
    }
  });
}

// ---------------------------------------------------------------- bookings
export async function assignBooking(f: FormData) {
  await run(f, async (s) => {
    await adminAssign(s, str(f, "booking_id"), str(f, "driver_id"));
    return "Driver assigned and customer notified.";
  });
}

export async function adminCancelBooking(f: FormData) {
  await run(f, async (s) => {
    await cancelBooking(s, str(f, "booking_id"), str(f, "reason") || "Cancelled by operator");
    return "Booking cancelled.";
  });
}

// ---------------------------------------------------------------- drivers
export async function addDriver(f: FormData) {
  await run(f, async () => {
    const name = str(f, "display_name");
    if (name.length < 2) throw new AppError("invalid", "Enter the driver's name.");
    await asService(async (tx) => {
      const userId = await ensureUserByEmail(tx, str(f, "email"), name);
      const [p] = await tx`select role from profiles where id = ${userId}`;
      if (p.role !== "admin") await tx`update profiles set role = 'driver', full_name = case when full_name = '' then ${name} else full_name end, phone = coalesce(nullif(${str(f, "phone")}, ''), phone) where id = ${userId}`;
      await tx`insert into drivers (user_id, display_name, phv_licence_number) values (${userId}, ${name}, ${str(f, "phv_licence_number")})
        on conflict (user_id) do update set display_name = excluded.display_name`;
    });
    return "Driver added. They are 'pending' until you approve them.";
  });
}

export async function updateDriver(f: FormData) {
  await run(f, async () => {
    const id = str(f, "driver_id");
    const approval = str(f, "approval");
    if (!["pending", "approved", "suspended"].includes(approval)) throw new AppError("invalid", "Unknown approval state.");
    const c = str(f, "commission_pct");
    const commission = c === "" ? null : Number(c);
    if (commission !== null && !(commission >= 0 && commission <= 100)) throw new AppError("invalid", "Commission must be 0 to 100.");
    await asService((tx) => tx`update drivers set approval = ${approval}, commission_pct = ${commission}, display_name = ${str(f, "display_name")},
      phv_licence_number = ${str(f, "phv_licence_number")} where id = ${id}`);
  });
}

export async function saveVehicle(f: FormData) {
  await run(f, async () => {
    const reg = str(f, "registration").toUpperCase();
    if (!reg || !str(f, "make") || !str(f, "model") || !str(f, "colour")) throw new AppError("invalid", "Enter make, model, colour and registration.");
    const driverId = str(f, "driver_id");
    await asService(async (tx) => {
      await tx`update vehicles set active = false where driver_id = ${driverId}`;
      await tx`insert into vehicles (driver_id, make, model, colour, registration, vehicle_licence_number, seats)
        values (${driverId}, ${str(f, "make")}, ${str(f, "model")}, ${str(f, "colour")}, ${reg}, ${str(f, "vehicle_licence_number")}, ${int(f, "seats", 1, 16)})`;
    });
    return "Vehicle saved as the driver's active vehicle.";
  });
}

export async function reviewDocument(f: FormData) {
  await run(f, async (s) => {
    const status = str(f, "status");
    if (!["verified", "rejected", "pending"].includes(status)) throw new AppError("invalid", "Unknown status.");
    await asService((tx) => tx`update driver_documents set status = ${status}, notes = ${str(f, "notes")}, verified_by = ${s.userId}, verified_at = now(), alerts_sent = '{}' where id = ${str(f, "document_id")}`);
    // A driver whose papers are no longer valid is taken offline at once.
    await asService((tx) => tx`update drivers set status = 'offline' where status = 'available' and not driver_is_dispatchable(id)`);
  });
}

/** Lets the operator record a document on a driver's behalf (e.g. checked in person). */
export async function adminAddDocument(f: FormData) {
  await run(f, async (s) => {
    const type = str(f, "doc_type");
    const exp = str(f, "expires_on");
    if (!DOC_TYPES.includes(type as (typeof DOC_TYPES)[number])) throw new AppError("invalid", "Unknown document type.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) throw new AppError("invalid", "Enter an expiry date.");
    await asService((tx) => tx`insert into driver_documents (driver_id, doc_type, file_path, file_name, expires_on, status, verified_by, verified_at, notes)
      values (${str(f, "driver_id")}, ${type}, 'recorded-by-operator', 'Checked by operator', ${exp}, 'verified', ${s.userId}, now(), ${str(f, "notes")})`);
    return "Document recorded as verified.";
  });
}

export async function connectOnboarding(f: FormData) {
  let url = "";
  await run(f, async () => {
    const id = str(f, "driver_id");
    const provider = payments();
    const [d] = await asService((tx) => tx`select d.id, d.stripe_connect_account_id, p.email from drivers d join profiles p on p.id = d.user_id where d.id = ${id}`);
    let acct = d.stripe_connect_account_id as string | null;
    if (!acct) {
      acct = await provider.createConnectAccount({ email: d.email, driverId: d.id });
      await asService((tx) => tx`update drivers set stripe_connect_account_id = ${acct} where id = ${id}`);
    }
    const enabled = await provider.connectPayoutsEnabled(acct);
    await asService((tx) => tx`update drivers set payouts_enabled = ${enabled} where id = ${id}`);
    if (enabled) return "Stripe payouts are set up for this driver.";
    url = await provider.connectOnboardingLink(acct, `${env.appUrl}/admin/drivers`);
    return "Stripe account created. Send the driver this onboarding link: " + url;
  });
}

// ---------------------------------------------------------------- businesses
export async function saveBusiness(f: FormData) {
  await run(f, async () => {
    const id = str(f, "id");
    const name = str(f, "name");
    if (name.length < 2) throw new AppError("invalid", "Enter the business name.");
    const terms = int(f, "credit_terms_days", 0, 120);
    const limit = pounds(f, "credit_limit");
    const vals = { email: str(f, "billing_email"), addr: str(f, "billing_address"), onAccount: f.get("on_account_enabled") === "on", active: f.get("active") === "on" };
    if (id) await asService((tx) => tx`update business_accounts set name = ${name}, billing_email = ${vals.email}, billing_address = ${vals.addr}, credit_terms_days = ${terms},
      credit_limit_pence = ${limit}, on_account_enabled = ${vals.onAccount}, active = ${vals.active} where id = ${id}`);
    else await asService((tx) => tx`insert into business_accounts (name, billing_email, billing_address, credit_terms_days, credit_limit_pence) values (${name}, ${vals.email}, ${vals.addr}, ${terms}, ${limit})`);
  });
}

export async function addBusinessUser(f: FormData) {
  await run(f, async () => {
    await asService(async (tx) => {
      const userId = await ensureUserByEmail(tx, str(f, "email"), str(f, "name"));
      const [p] = await tx`select role from profiles where id = ${userId}`;
      if (p.role === "admin" || p.role === "driver") throw new AppError("invalid", "That person is a driver or admin. Use a different email for hotel staff.");
      await tx`update profiles set role = 'hotel_account', full_name = case when full_name = '' then ${str(f, "name")} else full_name end where id = ${userId}`;
      await tx`insert into business_users (business_account_id, user_id) values (${str(f, "business_id")}, ${userId})
        on conflict (user_id) do update set business_account_id = excluded.business_account_id`;
    });
    return "Staff member added. They sign in with that email.";
  });
}

export async function createInvoice(f: FormData) {
  await run(f, async (s) => {
    const inv = await generateInvoice(str(f, "business_id"), str(f, "month"), s.userId);
    return `Invoice ${inv.number} created.`;
  });
}

export async function setInvoiceStatus(f: FormData) {
  await run(f, async () => {
    const status = str(f, "status");
    if (!["issued", "paid", "void"].includes(status)) throw new AppError("invalid", "Unknown status.");
    await asService(async (tx) => {
      const [inv] = await tx`update invoices set status = ${status}, paid_at = ${status === "paid" ? new Date() : null} where id = ${str(f, "invoice_id")} returning lines`;
      if (inv && status === "void") {
        const ids = (inv.lines as { id: string }[]).map((l) => l.id);
        if (ids.length) await tx`update payments set status = 'pending' where provider = 'account' and booking_id in ${tx(ids)}`;
      }
    });
  });
}

// ---------------------------------------------------------------- complaints
export async function updateComplaint(f: FormData) {
  await run(f, async (s) => {
    const id = str(f, "complaint_id");
    const status = str(f, "status");
    if (!["open", "investigating", "resolved"].includes(status)) throw new AppError("invalid", "Unknown status.");
    await asService(async (tx) => {
      await tx`update complaints set status = ${status}, resolved_at = ${status === "resolved" ? new Date() : null} where id = ${id}`;
      const note = str(f, "note");
      if (note) await tx`insert into complaint_notes (complaint_id, author_id, note) values (${id}, ${s.userId}, ${note.slice(0, 4000)})`;
    });
  });
}
