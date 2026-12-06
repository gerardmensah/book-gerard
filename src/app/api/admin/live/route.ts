import { route } from "@/lib/api";
import { requireSession } from "@/lib/auth";
import { liveOverview } from "@/lib/services/admin";
import { tick } from "@/lib/services/bookings";

export const GET = route(async () => {
  await requireSession("admin");
  await tick().catch(() => {});
  return liveOverview();
});
