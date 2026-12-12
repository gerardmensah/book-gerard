import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { asService, asUser } from "@/lib/db";
import { env } from "@/lib/env";
import { payments } from "@/lib/payments";
import { publicStatus } from "@/lib/services/bookings";
import { getAddons, getSettings } from "@/lib/services/core";
import { visionReady } from "@/lib/vision";
import { BookingForm } from "@/components/BookingForm";
import { Footer, Header } from "@/components/Header";

export default async function Home() {
  const s = await getSession();
  // In the demo, everyone picks who they are first.
  if (!s && env.demoAuth) redirect("/login");
  if (s?.role === "driver") redirect("/driver");
  if (s?.role === "hotel_account") redirect("/business");
  const [status, base] = await Promise.all([
    publicStatus(),
    asService(async (tx) => {
      const addons = await getAddons(tx);
      const [d] = await tx`select d.display_name from settings s left join drivers d on d.id = s.primary_driver_id`;
      const [p] = s ? await tx`select stripe_customer_id from profiles where id = ${s.userId}` : [];
      const st = await getSettings(tx);
      return { community: st.community_name, priceBeat: st.price_beat_enabled ? { pct: st.price_beat_pct, reader: visionReady() } : null, addons, driverName: (d?.display_name as string) ?? "Your driver", customerId: (p?.stripe_customer_id as string | null) ?? null };
    }),
  ]);
  const saved = s ? await asUser(s.userId, (tx) => tx`select label, address, lat, lng from saved_places order by created_at`) : [];
  const cards = s && base.customerId ? await payments().listCards(base.customerId).catch(() => []) : [];
  return (
    <>
      <Header area="customer" />
      <main className="mx-auto max-w-6xl px-4 pb-4">
        <BookingForm
          signedIn={!!s}
          mode="customer"
          driverName={base.driverName}
          community={base.community}
          priceBeat={base.priceBeat}
          addons={base.addons.map((a) => ({ code: a.code, name: a.name, description: a.description, price_pence: a.price_pence }))}
          saved={saved.map((p) => ({ label: p.label, address: p.address, lat: p.lat, lng: p.lng }))}
          stripeKey={env.stripePublishableKey}
          cards={cards}
          profile={{ name: s?.name ?? "", phone: s?.phone ?? "", email: s?.email ?? "" }}
          initialStatus={status}
        />
      </main>
      <Footer />
    </>
  );
}
