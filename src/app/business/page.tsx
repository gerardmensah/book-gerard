import Link from "next/link";
import { requireArea } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { formatPence, when } from "@/lib/format";
import { Pill, Table } from "@/components/ui";

export default async function BusinessHome() {
  const s = await requireArea("business", "/business");
  // RLS limits these to this business's own bookings.
  const { biz, rows } = await asUser(s.userId, async (tx) => ({
    biz: (await tx`select name, on_account_enabled, credit_terms_days from business_accounts limit 1`)[0],
    rows: await tx`
      select b.id, b.reference, b.pickup_time, b.status, b.passenger_name, b.passenger_phone, b.pickup_address, b.dropoff_address, b.payment_method,
        coalesce(b.final_fare_pence, b.fare_quote_pence) as pence, d.display_name as driver_name, v.registration
      from bookings b left join drivers d on d.id = b.driver_id left join vehicles v on v.id = b.vehicle_id
      where b.business_account_id is not null order by b.pickup_time desc limit 200`,
  }));
  if (!biz) return <p className="card">Your sign-in is not linked to a business account yet. Please contact the operator.</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h1 className="h1">{biz.name}</h1><p className="text-sm text-muted">Guest rides booked by your team.</p></div>
        <Link href="/business/new" className="btn-primary" data-testid="book-guest">Book a ride for a guest</Link>
      </div>
      <Table head={["Ref", "Pickup", "Guest", "Route", "Driver", "Fare", "Pay", "Status"]} empty={rows.length === 0}>
        {rows.map((b) => (
          <tr key={b.id} data-testid="guest-ride">
            <td className="td"><Link className="font-semibold underline" href={`/booking/${b.id}`}>{b.reference}</Link></td>
            <td className="td whitespace-nowrap">{when(b.pickup_time)}</td>
            <td className="td">{b.passenger_name}<br /><span className="text-xs text-muted">{b.passenger_phone}</span></td>
            <td className="td max-w-xs text-xs">{b.pickup_address}<br />→ {b.dropoff_address}</td>
            <td className="td">{b.driver_name ?? "—"}<br /><span className="text-xs text-muted">{b.registration}</span></td>
            <td className="td">{formatPence(b.pence)}</td>
            <td className="td">{b.payment_method === "account" ? "Account" : "Card"}</td>
            <td className="td"><Pill status={b.status} /></td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
