import Link from "next/link";
import { env, liveBlockers } from "@/lib/env";
import { formatPence, day } from "@/lib/format";
import { DOC_LABELS, type DocType } from "@/lib/permissions";
import { dashboardAlerts, liveOverview } from "@/lib/services/admin";
import { getSettings } from "@/lib/services/core";
import { AdminLive } from "@/components/AdminLive";

export default async function AdminHome() {
  const [live, alerts, settings] = await Promise.all([liveOverview(), dashboardAlerts(), getSettings()]);
  const c = alerts.counts;
  const blockers = liveBlockers(settings);
  const tiles: [string, string | number, string][] = [
    ["Bookings today", c.bookings_today, "/admin/bookings"],
    ["Taken today", formatPence(c.taken_today), "/admin/payouts"],
    ["Need a driver", c.need_driver, "/admin/bookings?status=requested"],
    ["Open complaints", c.open_complaints, "/admin/complaints"],
    ["Documents to check", c.docs_to_verify, "/admin/drivers"],
  ];
  return (
    <div className="space-y-4">
      <div className={`card ${env.liveBookings ? (blockers.length ? "border-danger bg-danger/5" : "bg-success/10") : "bg-accent/15"}`} data-testid="live-state">
        {env.liveBookings ? (
          blockers.length ? (
            <><b className="text-danger">Live switch is ON but bookings are blocked:</b><ul className="list-disc pl-5 text-sm">{blockers.map((b) => <li key={b}>{b}</li>)}</ul></>
          ) : <b>Live: taking real bookings.</b>
        ) : (
          <p className="text-sm"><b>Demo mode.</b> No real bookings are taken. Before going live: {blockers.length ? blockers.join(" ") : "all checks pass."} See <Link className="underline" href="/admin/compliance">Compliance</Link>.</p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {tiles.map(([label, value, href]) => (
          <Link key={label} href={href} className="card hover:border-navy">
            <p className="text-xs text-muted">{label}</p>
            <p className="text-xl font-bold text-navy">{value}</p>
          </Link>
        ))}
      </div>
      {alerts.expiring.length > 0 && (
        <div className="card border-accent bg-accent/10 text-sm" data-testid="expiry-alerts">
          <b>Documents expiring within 30 days</b>
          <ul className="mt-1 list-disc pl-5">
            {alerts.expiring.map((e, i) => (
              <li key={i}>{e.display_name}: {DOC_LABELS[e.doc_type as DocType]} – {e.days_left < 0 ? "EXPIRED" : `${e.days_left} days left`} ({day(e.expires_on)})</li>
            ))}
          </ul>
        </div>
      )}
      <AdminLive initial={JSON.parse(JSON.stringify(live))} />
    </div>
  );
}
