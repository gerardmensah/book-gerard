import { asService, asUser } from "../db";
import { AppError, env } from "../env";
import { payments } from "../payments";
import type { Actor } from "../permissions";

/** Everything we hold about the signed-in user. Read under RLS, so it can only ever be their own data. */
export async function exportMyData(actor: Actor) {
  return asUser(actor.userId, async (tx) => ({
    exported_at: new Date().toISOString(),
    profile: (await tx`select id, role, full_name, email, phone, marketing_opt_in, created_at from profiles where id = ${actor.userId}`)[0],
    bookings: await tx`select * from bookings where customer_id = ${actor.userId} or booked_by = ${actor.userId} order by created_at`,
    payments: await tx`select p.booking_id, p.status, p.amount_authorised_pence, p.amount_captured_pence, p.receipt_number, p.created_at from payments p`,
    ratings: await tx`select booking_id, stars, comment, created_at from ratings where customer_id = ${actor.userId}`,
    complaints: await tx`select reference, kind, description, status, created_at from complaints where user_id = ${actor.userId}`,
    saved_places: await tx`select label, address, lat, lng from saved_places`,
    messages_sent_to_you: await tx`select channel, recipient, template, subject, created_at from notifications where user_id = ${actor.userId}`,
  }));
}

/**
 * Deletes the account (UK GDPR right to erasure).
 * Booking records are kept without the account link, because private hire law requires
 * booking records to be kept for at least 12 months. Everything else personal is removed.
 */
export async function deleteMyAccount(actor: Actor) {
  if (actor.role === "admin" || actor.role === "driver") throw new AppError("forbidden", "Driver and operator accounts are closed by the operator. Please get in touch.", 403);
  const customerId = await asService(async (tx) => {
    const active = await tx`select 1 from bookings where (customer_id = ${actor.userId} or booked_by = ${actor.userId}) and status in ('pending_payment','requested','scheduled','accepted','en_route','arrived','on_board')`;
    if (active.length) throw new AppError("active_booking", "You have a booking in progress. Cancel or finish it first.", 409);
    const [p] = await tx`select stripe_customer_id from profiles where id = ${actor.userId}`;
    await tx`delete from saved_places where user_id = ${actor.userId}`;
    await tx`update notifications set recipient = '[deleted]', body = '[deleted]', subject = '[deleted]' where user_id = ${actor.userId}`;
    await tx`update ratings set comment = '' where customer_id = ${actor.userId}`;
    return (p?.stripe_customer_id as string | null) ?? null;
  }, actor.userId);

  if (customerId) {
    const provider = payments();
    for (const c of await provider.listCards(customerId).catch(() => [])) await provider.removeCard(customerId, c.id).catch(() => {});
  }
  // Removing the auth user cascades to the profile; bookings keep their record but lose the link.
  if (env.supabaseUrl && env.supabaseServiceKey) {
    const r = await fetch(`${env.supabaseUrl}/auth/v1/admin/users/${actor.userId}`, { method: "DELETE", headers: { Authorization: `Bearer ${env.supabaseServiceKey}`, apikey: env.supabaseServiceKey } });
    if (!r.ok) throw new AppError("delete_failed", "We could not delete your account just now. Please try again or contact us.", 502);
  } else {
    await asService((tx) => tx`delete from auth.users where id = ${actor.userId}`);
  }
}
