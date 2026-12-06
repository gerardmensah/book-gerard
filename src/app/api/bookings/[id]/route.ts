import { route } from "@/lib/api";
import { requireSession } from "@/lib/auth";
import { AppError } from "@/lib/env";
import { cancelBooking, confirmPayment, getBookingView, rateBooking } from "@/lib/services/bookings";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, ctx) => {
  const s = await requireSession();
  const view = await getBookingView(s, (await ctx.params).id);
  if (!view) throw new AppError("not_found", "Booking not found.", 404);
  return view;
});

export const POST = route<Ctx>(async (req, ctx) => {
  const s = await requireSession();
  const { id } = await ctx.params;
  const body = (await req.json()) as { action: string; reason?: string; stars?: number; comment?: string };
  // Every action first proves the caller can see this booking (RLS).
  if (!(await getBookingView(s, id))) throw new AppError("not_found", "Booking not found.", 404);
  if (body.action === "confirm-payment") return confirmPayment(id, s.userId);
  if (body.action === "cancel") return cancelBooking(s, id, String(body.reason ?? "Cancelled by customer"));
  if (body.action === "rate") {
    await rateBooking(s, id, Number(body.stars), String(body.comment ?? ""));
    return { ok: true };
  }
  throw new AppError("invalid", "Unknown action.");
});
