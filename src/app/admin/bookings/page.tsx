import Link from "next/link";
import { formatPence, STATUS_LABEL, when } from "@/lib/format";
import { listBookings } from "@/lib/services/admin";
import { Flash, Pill, Table } from "@/components/ui";

type Q = { status?: string; from?: string; to?: string; q?: string; source?: string; ok?: string; error?: string };

export default async function AdminBookings({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams;
  const rows = await listBookings(q);
  const exportQs = new URLSearchParams({ kind: "bookings", ...(q.from ? { from: q.from } : {}), ...(q.to ? { to: q.to } : {}), ...(q.status ? { status: q.status } : {}) }).toString();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="h1">Bookings</h1>
        <a href={`/api/admin/export?${exportQs}`} className="btn-navy btn-sm" data-testid="export-bookings">Export CSV</a>
      </div>
      <Flash q={q} />
      <form className="card grid grid-cols-2 gap-2 sm:grid-cols-6" method="get">
        <input name="q" defaultValue={q.q} placeholder="Search name, ref, address" className="input col-span-2 py-2 text-sm" aria-label="Search" />
        <select name="status" defaultValue={q.status ?? ""} className="input py-2 text-sm" aria-label="Status">
          <option value="">Any status</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select name="source" defaultValue={q.source ?? ""} className="input py-2 text-sm" aria-label="How booked">
          <option value="">Any source</option><option value="app">App</option><option value="hotel_portal">Hotel portal</option><option value="admin">Admin</option>
        </select>
        <input type="date" name="from" defaultValue={q.from} className="input py-2 text-sm" aria-label="From date" />
        <input type="date" name="to" defaultValue={q.to} className="input py-2 text-sm" aria-label="To date" />
        <button className="btn-ghost btn-sm col-span-2 sm:col-span-1">Filter</button>
      </form>
      <Table head={["Ref", "Pickup time", "Passenger", "Route", "Driver", "Fare", "Status"]} empty={rows.length === 0}>
        {rows.map((b) => (
          <tr key={b.id}>
            <td className="td"><Link className="font-semibold underline" href={`/admin/bookings/${b.id}`}>{b.reference}</Link>{b.is_demo && <span className="ml-1 text-[10px] text-muted">demo</span>}<br /><span className="text-xs text-muted">{b.business_name ?? b.booking_source}</span></td>
            <td className="td whitespace-nowrap">{when(b.pickup_time)}</td>
            <td className="td">{b.passenger_name}</td>
            <td className="td max-w-xs text-xs">{b.pickup_address}<br />→ {b.dropoff_address}</td>
            <td className="td">{b.driver_name ?? "—"}<br /><span className="text-xs text-muted">{b.vehicle_registration}</span></td>
            <td className="td whitespace-nowrap">{formatPence(b.final_fare_pence ?? b.fare_quote_pence)}<br /><span className="text-xs text-muted">{b.payment_method} · {b.payment_status ?? "—"}</span></td>
            <td className="td">{b.status === "requested" && !b.has_offer ? <span className="pill bg-danger text-white">Needs a driver</span> : <Pill status={b.status} />}</td>
          </tr>
        ))}
      </Table>
      <p className="text-xs text-muted">Showing up to 200 newest. The CSV export has every booking in the date range.</p>
    </div>
  );
}
