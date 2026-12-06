import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { errorMessage } from "@/lib/api";
import { requireArea, requireSession, signOut } from "@/lib/auth";
import { asService, asUser } from "@/lib/db";
import { formatPence, when } from "@/lib/format";
import { maps } from "@/lib/maps";
import { payments } from "@/lib/payments";
import { deleteMyAccount } from "@/lib/services/account";
import { Footer, Header } from "@/components/Header";
import { Field, Flash, Pill } from "@/components/ui";

export const metadata = { title: "My account" };

async function back(fn: () => Promise<string | void>) {
  let note: string;
  try {
    note = "ok=" + encodeURIComponent((await fn()) ?? "Saved.");
  } catch (e) {
    note = "error=" + encodeURIComponent(errorMessage(e).message);
  }
  revalidatePath("/account");
  redirect("/account?" + note);
}

async function saveProfile(f: FormData) {
  "use server";
  const s = await requireSession();
  await back(async () => {
    await asUser(s.userId, (tx) => tx`update profiles set full_name = ${String(f.get("full_name") ?? "").trim().slice(0, 120)}, phone = ${String(f.get("phone") ?? "").trim().slice(0, 30)} where id = ${s.userId}`);
  });
}

async function addPlace(f: FormData) {
  "use server";
  const s = await requireSession();
  await back(async () => {
    const label = String(f.get("label") ?? "").trim().slice(0, 40);
    const [place] = await maps().geocode(String(f.get("address") ?? ""));
    if (!label || !place) throw new Error("NOT_FOUND_PLACE: We could not find that address. Try a postcode or a well-known place.");
    await asUser(s.userId, (tx) => tx`insert into saved_places (user_id, label, address, lat, lng) values (${s.userId}, ${label}, ${place.address}, ${place.lat}, ${place.lng})`);
    return "Place saved.";
  });
}

async function removePlace(f: FormData) {
  "use server";
  const s = await requireSession();
  await back(async () => {
    await asUser(s.userId, (tx) => tx`delete from saved_places where id = ${String(f.get("id"))}`);
    return "Place removed.";
  });
}

async function removeCard(f: FormData) {
  "use server";
  const s = await requireSession();
  await back(async () => {
    const [p] = await asService((tx) => tx`select stripe_customer_id from profiles where id = ${s.userId}`);
    if (p?.stripe_customer_id) await payments().removeCard(p.stripe_customer_id, String(f.get("id")));
    return "Card removed.";
  });
}

async function deleteAccount() {
  "use server";
  const s = await requireSession();
  try {
    await deleteMyAccount(s);
  } catch (e) {
    redirect("/account?error=" + encodeURIComponent(errorMessage(e).message));
  }
  await signOut();
  redirect("/?deleted=1");
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const s = await requireArea("customer", "/account");
  const { trips, places, profile } = await asUser(s.userId, async (tx) => ({
    trips: await tx`
      select b.id, b.reference, b.pickup_time, b.status, b.pickup_address, b.dropoff_address, coalesce(b.final_fare_pence, b.fare_quote_pence) as pence, p.receipt_number, p.status as payment_status
      from bookings b left join payments p on p.booking_id = b.id where b.customer_id = ${s.userId} or b.booked_by = ${s.userId} order by b.created_at desc limit 100`,
    places: await tx`select id, label, address from saved_places order by created_at`,
    profile: (await tx`select full_name, phone, email, stripe_customer_id from profiles where id = ${s.userId}`)[0],
  }));
  const cards = profile?.stripe_customer_id ? await payments().listCards(profile.stripe_customer_id).catch(() => []) : [];
  return (
    <>
      <Header area="customer" />
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-4">
        <h1 className="h1">My account</h1>
        <Flash q={await searchParams} />

        <section className="card">
          <h2 className="h2">Trips &amp; receipts</h2>
          {trips.length === 0 && <p className="mt-2 text-sm text-muted">No trips yet.</p>}
          <ul className="mt-1 divide-y divide-line" data-testid="trip-history">
            {trips.map((t) => (
              <li key={t.id} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
                <span>
                  <Link href={`/booking/${t.id}`} className="font-semibold underline">{when(t.pickup_time)}</Link> · {t.reference}<br />
                  <span className="text-muted">{t.pickup_address} → {t.dropoff_address}</span>
                </span>
                <span className="text-right">
                  <b>{formatPence(t.pence)}</b> <Pill status={t.status} /><br />
                  {t.status === "completed" && <Link href={`/receipt/${t.id}`} className="text-xs underline">Receipt {t.receipt_number}</Link>}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card">
          <h2 className="h2">Saved places</h2>
          <ul className="mt-1 divide-y divide-line text-sm">
            {places.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                <span><b>{p.label}</b> · <span className="text-muted">{p.address}</span></span>
                <form action={removePlace}><input type="hidden" name="id" value={p.id} /><button className="btn-ghost btn-sm">Remove</button></form>
              </li>
            ))}
          </ul>
          <form action={addPlace} className="mt-2 grid items-end gap-2 sm:grid-cols-[1fr_2fr_auto]">
            <Field label="Label" name="label" placeholder="Home" required />
            <Field label="Address or postcode" name="address" required />
            <button className="btn-navy btn-sm h-11">Save place</button>
          </form>
        </section>

        <section className="card">
          <h2 className="h2">Saved cards</h2>
          {cards.length === 0 && <p className="mt-1 text-sm text-muted">No saved cards. A card is saved when you pay for your first ride.</p>}
          <ul className="mt-1 divide-y divide-line text-sm">
            {cards.map((c) => (
              <li key={c.id} className="flex items-center justify-between py-2">
                <span className="capitalize">{c.brand} •••• {c.last4} <span className="text-muted">exp {c.exp}</span></span>
                <form action={removeCard}><input type="hidden" name="id" value={c.id} /><button className="btn-ghost btn-sm">Remove</button></form>
              </li>
            ))}
          </ul>
        </section>

        <section className="card">
          <h2 className="h2">My details</h2>
          <form action={saveProfile} className="mt-2 grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <Field label="Name" name="full_name" defaultValue={profile?.full_name} required />
            <Field label="Mobile" name="phone" type="tel" defaultValue={profile?.phone} />
            <button className="btn-navy btn-sm h-11">Save</button>
          </form>
          <p className="mt-2 text-xs text-muted">Signed in as {profile?.email ?? profile?.phone}</p>
        </section>

        <section className="card space-y-2">
          <h2 className="h2">My data</h2>
          <p className="text-sm text-muted">You can download everything we hold about you, or delete your account.</p>
          <a href="/api/account/export" className="btn-ghost btn-sm" data-testid="export-data">Download my data</a>
          <details>
            <summary className="cursor-pointer text-sm text-danger">Delete my account</summary>
            <p className="mt-2 text-sm">This removes your profile, saved places and saved cards for good. By law we must keep the record of past bookings for at least 12 months, but they will no longer be linked to an account.</p>
            <form action={deleteAccount} className="mt-2"><button className="btn-danger btn-sm" data-testid="delete-account">Yes, delete my account</button></form>
          </details>
        </section>
      </main>
      <Footer />
    </>
  );
}
