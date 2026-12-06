import { route } from "@/lib/api";
import { requireSession } from "@/lib/auth";
import { createBooking } from "@/lib/services/bookings";

export const POST = route(async (req) => {
  const s = await requireSession();
  return createBooking(s, await req.json());
});
