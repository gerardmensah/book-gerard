import { requireArea } from "@/lib/auth";
import { asService } from "@/lib/db";
import { env } from "@/lib/env";
import { publicStatus } from "@/lib/services/bookings";
import { getAddons } from "@/lib/services/core";
import { BookingForm } from "@/components/BookingForm";

export const metadata = { title: "Book a ride for a guest" };

export default async function BusinessNew() {
  const s = await requireArea("business", "/business/new");
  const [status, base] = await Promise.all([
    publicStatus(),
    asService(async (tx) => {
      const [biz] = await tx`select name, on_account_enabled, active, billing_address from business_accounts where id = ${s.businessAccountId ?? null}`;
      const [d] = await tx`select d.display_name from settings st left join drivers d on d.id = st.primary_driver_id`;
      return { addons: await getAddons(tx), biz, driverName: (d?.display_name as string) ?? "Driver" };
    }),
  ]);
  if (!base.biz?.active) return <p className="card">Your business account is not active. Please contact the operator.</p>;
  return (
    <div className="space-y-3">
      <h1 className="h1">Book a ride for a guest</h1>
      <BookingForm
        signedIn
        mode="business"
        driverName={base.driverName}
        addons={base.addons.map((a) => ({ code: a.code, name: a.name, description: a.description, price_pence: a.price_pence }))}
        saved={[]}
        stripeKey={env.stripePublishableKey}
        cards={[]}
        profile={{ name: "", phone: "", email: "" }}
        onAccountAllowed={!!base.biz.on_account_enabled}
        initialStatus={status}
      />
    </div>
  );
}
