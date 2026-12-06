import { route } from "@/lib/api";
import { AppError, env } from "@/lib/env";
import { tick } from "@/lib/services/bookings";
import { runExpiryAlerts } from "@/lib/services/driver";

// Called every minute by the Cloudflare cron trigger (see worker.ts) or any scheduler:
//   curl -H "Authorization: Bearer $CRON_SECRET" https://your-app/api/cron/tick
export const GET = route(async (req) => {
  if (!env.cronSecret || req.headers.get("authorization") !== `Bearer ${env.cronSecret}`) throw new AppError("forbidden", "Forbidden", 403);
  return { tick: await tick(), documents: await runExpiryAlerts() };
});
