import { notFound } from "next/navigation";
import { requireArea } from "@/lib/auth";
import { formatPence, when } from "@/lib/format";
import { getBookingView } from "@/lib/services/bookings";
import { getSettings } from "@/lib/services/core";
import { Header } from "@/components/Header";
import { PrintButton } from "@/components/PrintButton";

export const metadata = { title: "Receipt" };

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireArea("customer", `/receipt/${id}`);
  const [v, st] = [await getBookingView(s, id), await getSettings()];
  if (!v || v.booking.status !== "completed") notFound();
  const b = v.booking;
  const fb = (b.final_breakdown ?? {}) as { waiting_pence?: number; waiting_billable_minutes?: number; extra_stops_pence?: number };
  const lines: [string, number][] = [["Fare", b.fare_quote_pence]];
  if (fb.waiting_pence) lines.push([`Waiting time (${fb.waiting_billable_minutes} min)`, fb.waiting_pence]);
  if (fb.extra_stops_pence) lines.push([`Extra stops (${b.extra_stops})`, fb.extra_stops_pence]);
  const c = b.confirmation as Record<string, string> | null;
  return (
    <>
      <div className="print:hidden"><Header area="customer" /></div>
      <main className="mx-auto max-w-lg px-4 py-6">
        <div className="card" data-testid="receipt">
          {b.is_demo && <p className="pill mb-2 bg-accent/30 text-accent-ink">Demo – not a real charge</p>}
          <p className="text-xs uppercase tracking-wide text-muted">Receipt {v.payment?.receipt_number}</p>
          <h1 className="h1">{st.operator_name}</h1>
          <p className="text-xs text-muted">{st.tfl_operator_licence ? `TfL operator licence ${st.tfl_operator_licence} · ` : ""}{st.operating_centre_address}</p>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted">Booking</dt><dd>{b.reference}</dd>
            <dt className="text-muted">Passenger</dt><dd>{b.passenger_name}</dd>
            <dt className="text-muted">Completed</dt><dd>{when(b.completed_at)}</dd>
            <dt className="text-muted">From</dt><dd>{b.pickup_address}</dd>
            <dt className="text-muted">To</dt><dd>{b.dropoff_address}</dd>
            {c && <><dt className="text-muted">Driver</dt><dd>{c.driver_name} · {c.vehicle_registration}</dd></>}
          </dl>
          <table className="mt-4 w-full text-sm">
            <tbody>
              {lines.map(([label, pence]) => <tr key={label}><td className="py-1">{label}</td><td className="py-1 text-right">{formatPence(pence)}</td></tr>)}
              <tr className="border-t border-line text-base font-bold"><td className="py-2">Total</td><td className="py-2 text-right">{formatPence(b.final_fare_pence ?? b.fare_quote_pence)}</td></tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted">{v.payment?.provider === "account" ? "Charged to business account." : `Paid by card (${v.payment?.status}).`}</p>
        </div>
        <PrintButton />
      </main>
    </>
  );
}
