import { csv, csvResponse, route } from "@/lib/api";
import { requireSession } from "@/lib/auth";
import { AppError } from "@/lib/env";
import { auditExport, bookingRecordsExport, complaintsExport, payoutReport } from "@/lib/services/admin";

// CSV exports for the operator: booking records, audit log, complaints, lost property, payouts.
export const GET = route(async (req) => {
  await requireSession("admin");
  const u = new URL(req.url);
  const kind = u.searchParams.get("kind");
  const f = { from: u.searchParams.get("from") ?? undefined, to: u.searchParams.get("to") ?? undefined, status: u.searchParams.get("status") ?? undefined };
  const stamp = new Date().toISOString().slice(0, 10);
  if (kind === "bookings") return csvResponse(`booking-records-${stamp}.csv`, csv(await bookingRecordsExport(f)));
  if (kind === "audit") return csvResponse(`booking-audit-log-${stamp}.csv`, csv(await auditExport(f)));
  if (kind === "complaints") return csvResponse(`complaints-${stamp}.csv`, csv(await complaintsExport("complaint")));
  if (kind === "lost_property") return csvResponse(`lost-property-${stamp}.csv`, csv(await complaintsExport("lost_property")));
  if (kind === "payouts") {
    const rows = await payoutReport(f.from ?? "", f.to ?? "");
    return csvResponse(`payouts-${f.from}-to-${f.to}.csv`, csv(rows.map((r) => ({
      driver: r.display_name, commission_pct: r.commission_pct, trips: r.trips, gross_gbp: (r.gross_pence / 100).toFixed(2),
      commission_gbp: (r.commission_pence / 100).toFixed(2), driver_payout_gbp: (r.driver_pence / 100).toFixed(2), already_paid_by_stripe_gbp: (r.paid_by_stripe_pence / 100).toFixed(2),
    }))));
  }
  throw new AppError("invalid", "Unknown export.");
});
