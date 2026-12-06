import { formatPence } from "@/lib/format";
import { payoutReport } from "@/lib/services/admin";
import { Table } from "@/components/ui";

export default async function AdminPayouts({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const q = await searchParams;
  const now = new Date();
  const from = q.from ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const to = q.to ?? now.toISOString().slice(0, 10);
  const rows = await payoutReport(from, to);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="h1">Payout report</h1>
        <a className="btn-navy btn-sm" href={`/api/admin/export?kind=payouts&from=${from}&to=${to}`}>Export CSV</a>
      </div>
      <form className="card flex flex-wrap items-end gap-2" method="get">
        <div><label className="label" htmlFor="from">From</label><input id="from" type="date" name="from" defaultValue={from} className="input py-2" /></div>
        <div><label className="label" htmlFor="to">To</label><input id="to" type="date" name="to" defaultValue={to} className="input py-2" /></div>
        <button className="btn-ghost btn-sm h-11">Show</button>
      </form>
      <Table head={["Driver", "Trips", "Fares", "Commission %", "Your commission", "Driver is owed", "Paid via Stripe", "Still to pay"]} empty={rows.length === 0}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td className="td font-medium">{r.display_name}</td>
            <td className="td">{r.trips}</td>
            <td className="td">{formatPence(r.gross_pence)}</td>
            <td className="td">{Number(r.commission_pct)}%</td>
            <td className="td">{formatPence(r.commission_pence)}</td>
            <td className="td font-semibold">{formatPence(r.driver_pence)}</td>
            <td className="td">{formatPence(r.paid_by_stripe_pence)}</td>
            <td className="td">{formatPence(r.driver_pence - r.paid_by_stripe_pence)}</td>
          </tr>
        ))}
      </Table>
      <p className="text-xs text-muted">Commission is set per driver on the Drivers page. In multi-driver mode, drivers with Stripe payouts set up are paid automatically when a card trip completes. On-account (hotel) trips are always in &quot;still to pay&quot;.</p>
    </div>
  );
}
