import Link from "next/link";
import { notFound } from "next/navigation";
import { formatPence, when } from "@/lib/format";
import { getBookingDetail } from "@/lib/services/admin";
import { Flash, Pill, Table } from "@/components/ui";
import { adminCancelBooking, assignBooking } from "../../actions";

export default async function AdminBooking({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const d = await getBookingDetail(id);
  if (!d) notFound();
  const b = d.booking;
  const back = `/admin/bookings/${id}`;
  const open = ["requested", "scheduled"].includes(b.status);
  const cancellable = !["completed", "cancelled", "unfulfilled"].includes(b.status);
  const rows: [string, React.ReactNode][] = [
    ["Booking made", when(b.created_at)],
    ["How booked", b.booking_source + (b.business_name ? ` (${b.business_name})` : "")],
    ["Passenger", `${b.passenger_name} ${b.passenger_phone}`],
    ["Pickup time", when(b.pickup_time) + (b.is_scheduled ? " (scheduled)" : " (ride now)")],
    ["Pickup", b.pickup_address],
    ["Destination", b.dropoff_address + (b.extra_stop_address ? ` (via ${b.extra_stop_address})` : "")],
    ["Driver", b.driver_name ? `${b.driver_name} · PHV ${b.phv_licence_number}` : "Not assigned"],
    ["Vehicle", b.registration ? `${b.colour} ${b.make} ${b.model} · ${b.registration}` : "—"],
    ["Fare quoted", formatPence(b.fare_quote_pence)],
    ["Fare charged", b.final_fare_pence ? formatPence(b.final_fare_pence) : "—"],
    ["Payment", d.payment ? `${d.payment.provider} · ${d.payment.status} · held ${formatPence(d.payment.amount_authorised_pence)} · captured ${formatPence(d.payment.amount_captured_pence)}` : "—"],
    ["Notes", b.notes || "—"],
  ];
  return (
    <div className="space-y-3">
      <Link href="/admin/bookings" className="text-sm underline">← Bookings</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1">{b.reference}</h1>
        <Pill status={b.status} />
        {b.is_demo && <span className="pill bg-accent/30 text-accent-ink">demo</span>}
      </div>
      <Flash q={await searchParams} />
      <div className="card">
        <h2 className="h2">Booking record</h2>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {rows.map(([k, v]) => (<div key={k} className="contents"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>))}
        </dl>
      </div>
      {open && (
        <form action={assignBooking} className="card flex flex-wrap items-end gap-2">
          <input type="hidden" name="back" value={back} /><input type="hidden" name="booking_id" value={id} />
          <div className="flex-1">
            <label className="label" htmlFor="driver_id">Assign a driver by hand</label>
            <select id="driver_id" name="driver_id" className="input py-2" required>
              {d.drivers.map((x) => <option key={x.id} value={x.id} disabled={!x.eligible}>{x.display_name} – {x.status}{x.eligible ? "" : " (documents not valid)"}</option>)}
            </select>
          </div>
          <button className="btn-navy btn-sm h-11" data-testid="assign-driver">Assign</button>
        </form>
      )}
      {cancellable && (
        <form action={adminCancelBooking} className="card flex flex-wrap items-end gap-2">
          <input type="hidden" name="back" value={back} /><input type="hidden" name="booking_id" value={id} />
          <div className="flex-1"><label className="label" htmlFor="reason">Cancel this booking (reason)</label><input id="reason" name="reason" className="input py-2" placeholder="e.g. customer phoned to cancel" /></div>
          <button className="btn-danger btn-sm h-11">Cancel booking</button>
        </form>
      )}
      <h2 className="h2">Audit log (cannot be edited)</h2>
      <Table head={["When", "Event", "By", "Details"]} empty={d.events.length === 0}>
        {d.events.map((e) => (
          <tr key={e.id} data-testid="audit-row">
            <td className="td whitespace-nowrap">{when(e.created_at)}</td>
            <td className="td font-medium">{e.event_type.replace(/_/g, " ")}</td>
            <td className="td">{e.actor_name ?? e.actor_role}</td>
            <td className="td max-w-md break-words text-xs text-muted">{e.event_type === "booking_recorded" ? "Full booking record stored" : JSON.stringify(e.data)}</td>
          </tr>
        ))}
      </Table>
      <h2 className="h2">Messages sent</h2>
      <Table head={["When", "Type", "To", "Channel", "Status"]} empty={d.notifications.length === 0}>
        {d.notifications.map((n, i) => (
          <tr key={i}><td className="td whitespace-nowrap">{when(n.created_at)}</td><td className="td">{n.template.replace(/_/g, " ")}</td><td className="td">{n.recipient}</td><td className="td">{n.channel}</td><td className="td">{n.status}</td></tr>
        ))}
      </Table>
    </div>
  );
}
