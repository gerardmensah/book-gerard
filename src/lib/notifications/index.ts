import type { Tx } from "../db";
import { env } from "../env";
import type { Message } from "./templates";

// One notifications service for email (Resend) and SMS (Twilio).
// Every message is written to the `notifications` table. With no provider keys it is
// only logged there (status "logged"), which is what demo mode and the tests use.

export type Recipient = { userId?: string | null; email?: string | null; phone?: string | null };

async function sendEmail(to: string, m: Message): Promise<{ status: "sent" | "logged" | "failed"; ref?: string; error?: string }> {
  if (!env.resendKey || !env.emailFrom) return { status: "logged" };
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.emailFrom, to: [to], subject: m.subject, text: m.text }),
    });
    const data = (await r.json().catch(() => ({}))) as { id?: string; message?: string };
    return r.ok ? { status: "sent", ref: data.id } : { status: "failed", error: data.message ?? `HTTP ${r.status}` };
  } catch (e) {
    return { status: "failed", error: String(e) };
  }
}

async function sendSms(to: string, m: Message): Promise<{ status: "sent" | "logged" | "failed"; ref?: string; error?: string }> {
  if (!env.twilioSid || !env.twilioToken || !env.twilioFrom) return { status: "logged" };
  try {
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.twilioSid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: "Basic " + btoa(`${env.twilioSid}:${env.twilioToken}`), "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ To: to, From: env.twilioFrom, Body: m.sms }),
    });
    const data = (await r.json().catch(() => ({}))) as { sid?: string; message?: string };
    return r.ok ? { status: "sent", ref: data.sid } : { status: "failed", error: data.message ?? `HTTP ${r.status}` };
  } catch (e) {
    return { status: "failed", error: String(e) };
  }
}

/** Sends by email and/or SMS (whichever contact details exist) and records both. Never throws. */
export async function notify(tx: Tx, to: Recipient, template: string, m: Message, bookingId?: string | null): Promise<void> {
  if (to.email) {
    const r = await sendEmail(to.email, m);
    await tx`insert into notifications (user_id, booking_id, channel, recipient, template, subject, body, status, provider_ref, error)
      values (${to.userId ?? null}, ${bookingId ?? null}, 'email', ${to.email}, ${template}, ${m.subject}, ${m.text}, ${r.status}, ${r.ref ?? null}, ${r.error ?? null})`;
  }
  if (to.phone) {
    const r = await sendSms(to.phone, m);
    await tx`insert into notifications (user_id, booking_id, channel, recipient, template, subject, body, status, provider_ref, error)
      values (${to.userId ?? null}, ${bookingId ?? null}, 'sms', ${to.phone}, ${template}, ${m.subject}, ${m.sms}, ${r.status}, ${r.ref ?? null}, ${r.error ?? null})`;
  }
}
