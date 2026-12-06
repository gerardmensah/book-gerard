import { asService } from "@/lib/db";
import { env, liveBlockers } from "@/lib/env";
import { getSettings } from "@/lib/services/core";

export default async function AdminCompliance() {
  const s = await getSettings();
  const blockers = liveBlockers(s);
  const [c] = await asService((tx) => tx`
    select (select count(*) from bookings)::int as bookings, (select min(created_at) from bookings) as oldest,
      (select count(*) from booking_events)::int as events, (select count(*) from complaints where kind = 'complaint')::int as complaints,
      (select count(*) from complaints where kind = 'lost_property')::int as lost,
      (select count(*) from drivers where approval = 'approved' and not driver_is_dispatchable(id))::int as blocked_drivers,
      (current_date - 365)::text as year_ago, current_date::text as today`);
  const { year_ago: yearAgo, today } = c;
  const checks: [string, boolean][] = [
    ["TfL operator licence number entered", !!s.tfl_operator_licence.trim()],
    ["Operator name entered", !!s.operator_name.trim()],
    ["Operating centre address entered", !!s.operating_centre_address.trim()],
    ["Stripe live key set", env.stripeSecretKey.startsWith("sk_live_")],
    ["Email sending set up (Resend)", !!env.resendKey && !!env.emailFrom],
    ["SMS sending set up (Twilio)", !!env.twilioSid && !!env.twilioFrom],
    ["Real maps set up (Mapbox)", !!env.mapboxToken],
    ["Demo sign-in switched off", !env.demoAuth],
    ["LIVE_BOOKINGS_ENABLED switched on", env.liveBookings],
  ];
  return (
    <div className="space-y-4">
      <h1 className="h1">Compliance</h1>
      <div className="card">
        <h2 className="h2">Go-live checks</h2>
        <ul className="mt-2 space-y-1 text-sm" data-testid="golive-checks">
          {checks.map(([label, ok]) => <li key={label}><span className={ok ? "text-success" : "text-danger"}>{ok ? "✓" : "✗"}</span> {label}</li>)}
        </ul>
        <p className="mt-2 text-sm text-muted">{blockers.length === 0 ? "The app would accept live bookings." : "While any of the first four fail, the app refuses real bookings even if the live switch is on."} The full list (insurance, ICO, solicitor review) is in GO_LIVE_CHECKLIST.md.</p>
      </div>
      <div className="card space-y-2">
        <h2 className="h2">Records</h2>
        <p className="text-sm">{c.bookings} booking records (oldest: {c.oldest ? new Date(c.oldest).toISOString().slice(0, 10) : "none"}) · {c.events} audit log entries · {c.complaints} complaints · {c.lost} lost property reports.</p>
        <p className="text-sm text-muted">Every booking is recorded before the trip starts. Records and the audit log cannot be edited or deleted, by anyone, including you. Keep them at least 12 months. Export a copy regularly and store it safely.</p>
        <div className="flex flex-wrap gap-2">
          <a className="btn-navy btn-sm" href={`/api/admin/export?kind=bookings&from=${yearAgo}&to=${today}`} data-testid="export-records">Booking records – last 12 months (CSV)</a>
          <a className="btn-ghost btn-sm" href="/api/admin/export?kind=bookings">Booking records – all (CSV)</a>
          <a className="btn-ghost btn-sm" href="/api/admin/export?kind=audit">Audit log (CSV)</a>
          <a className="btn-ghost btn-sm" href="/api/admin/export?kind=complaints">Complaints (CSV)</a>
          <a className="btn-ghost btn-sm" href="/api/admin/export?kind=lost_property">Lost property (CSV)</a>
        </div>
      </div>
      <div className="card text-sm">
        <h2 className="h2">Rules the app enforces</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>No street pickups: a trip can only start from an accepted booking.</li>
          <li>Only approved drivers with a verified, in-date PHV driver licence, vehicle licence and insurance can go available or be sent a job. {c.blocked_drivers > 0 && <b className="text-danger">{c.blocked_drivers} approved driver(s) are blocked right now.</b>}</li>
          <li>Customers get operator name and licence, driver name and PHV licence, vehicle and registration, pickup time and fare before the trip.</li>
          <li>Driver location is only kept while a driver is available or on a trip.</li>
        </ul>
      </div>
    </div>
  );
}
