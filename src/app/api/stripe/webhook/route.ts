import { NextResponse } from "next/server";
import { asService } from "@/lib/db";
import { env } from "@/lib/env";
import { verifyStripeWebhook } from "@/lib/payments";
import { confirmPayment } from "@/lib/services/bookings";

// Backup path: if the customer's browser closes right after the card step, Stripe still tells us here.
export async function POST(req: Request) {
  if (!env.stripeSecretKey || !env.stripeWebhookSecret) return NextResponse.json({ error: "Stripe webhook not configured" }, { status: 503 });
  let event;
  try {
    event = await verifyStripeWebhook(await req.text(), req.headers.get("stripe-signature") ?? "");
  } catch {
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }
  if (event.type === "payment_intent.amount_capturable_updated" || event.type === "payment_intent.payment_failed") {
    const bookingId = event.data.object.metadata?.booking_id;
    if (bookingId) await confirmPayment(bookingId).catch((e) => console.error("[stripe webhook]", e));
  }
  if (event.type === "account.updated") {
    const acct = event.data.object;
    await asService((tx) => tx`update drivers set payouts_enabled = ${!!acct.payouts_enabled} where stripe_connect_account_id = ${acct.id}`);
  }
  return NextResponse.json({ received: true });
}
