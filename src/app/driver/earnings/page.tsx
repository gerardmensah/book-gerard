import { redirect } from "next/navigation";
import { requireArea } from "@/lib/auth";
import { formatPence, when } from "@/lib/format";
import { getEarnings } from "@/lib/services/driver";
import { Header } from "@/components/Header";

export const metadata = { title: "Earnings" };

export default async function EarningsPage() {
  const s = await requireArea("driver", "/driver/earnings");
  if (!s.driverId) redirect("/admin");
  const e = await getEarnings(s);
  const tiles: [string, number][] = [["Today", e.sums.today], ["This week", e.sums.week], ["This month", e.sums.month]];
  return (
    <>
      <Header area="driver" />
      <main className="mx-auto max-w-xl space-y-3 px-4 py-4">
        <h1 className="h1">Earnings</h1>
        <div className="grid grid-cols-3 gap-2">
          {tiles.map(([label, pence]) => (
            <div key={label} className="card text-center">
              <p className="text-xs text-muted">{label}</p>
              <p className="text-xl font-bold text-navy" data-testid={`earn-${label.toLowerCase().replace(/\s/g, "-")}`}>{formatPence(pence)}</p>
            </div>
          ))}
        </div>
        <p className="text-sm text-muted">
          {e.sums.month_trips} trips this month{e.rating?.n ? ` · rating ${e.rating.avg} from ${e.rating.n}` : ""}. Figures are your share after any operator commission.
        </p>
        <div className="card">
          <h2 className="h2">Trips</h2>
          {e.trips.length === 0 && <p className="mt-2 text-sm text-muted">No completed trips yet.</p>}
          <ul className="divide-y divide-line">
            {e.trips.map((t) => (
              <li key={t.id} className="flex items-start justify-between gap-3 py-2 text-sm">
                <span>
                  <b>{when(t.completed_at)}</b> · {t.reference}<br />
                  <span className="text-muted">{t.pickup_address} → {t.dropoff_address}</span>
                </span>
                <span className="text-right">
                  <b>{formatPence(t.driver_payout_pence)}</b><br />
                  <span className="text-xs text-muted">fare {formatPence(t.final_fare_pence ?? 0)}{t.payment_method === "account" ? " · account" : ""}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </main>
    </>
  );
}
