import Stripe from "stripe";
import { AppError, env, stripeKeyAllowed } from "../env";

export type AuthoriseResult = { ref: string; status: "authorised" | "requires_confirmation"; clientSecret?: string };
export type PaymentState = "authorised" | "pending" | "failed" | "captured" | "cancelled";
export type Card = { id: string; brand: string; last4: string; exp: string };

export interface PaymentsProvider {
  name: "stripe" | "mock";
  ensureCustomer(p: { existingId: string | null; email: string | null; name: string; userId: string }): Promise<string>;
  authorise(p: { amountPence: number; currency: string; customerId: string | null; reference: string; bookingId: string; cardId?: string }): Promise<AuthoriseResult>;
  state(ref: string): Promise<PaymentState>;
  capture(ref: string, amountPence: number): Promise<number>;
  cancel(ref: string): Promise<void>;
  listCards(customerId: string): Promise<Card[]>;
  removeCard(customerId: string, cardId: string): Promise<void>;
  createConnectAccount(p: { email: string | null; driverId: string }): Promise<string>;
  connectOnboardingLink(accountId: string, returnUrl: string): Promise<string>;
  connectPayoutsEnabled(accountId: string): Promise<boolean>;
  transfer(p: { accountId: string; amountPence: number; currency: string; reference: string; paymentRef: string }): Promise<string>;
}

// ---------------------------------------------------------------- mock (no Stripe keys: local demo + automated tests)
const mockProvider: PaymentsProvider = {
  name: "mock",
  ensureCustomer: async (p) => p.existingId ?? `mock_cus_${p.userId.slice(0, 8)}`,
  authorise: async (p) => ({ ref: `mock_pi_${p.bookingId.slice(0, 8)}_${p.amountPence}`, status: "authorised" }),
  state: async () => "authorised",
  capture: async (_ref, amount) => amount,
  cancel: async () => {},
  listCards: async () => [{ id: "mock_card_4242", brand: "visa (demo)", last4: "4242", exp: "12/30" }],
  removeCard: async () => {},
  createConnectAccount: async (p) => `mock_acct_${p.driverId.slice(0, 8)}`,
  connectOnboardingLink: async (_id, returnUrl) => returnUrl,
  connectPayoutsEnabled: async () => true,
  transfer: async (p) => `mock_tr_${p.reference}`,
};

// ---------------------------------------------------------------- stripe
function stripeProvider(): PaymentsProvider {
  const stripe = new Stripe(env.stripeSecretKey, { httpClient: Stripe.createFetchHttpClient() });
  return {
    name: "stripe",
    async ensureCustomer(p) {
      if (p.existingId && !p.existingId.startsWith("mock_")) return p.existingId;
      const c = await stripe.customers.create({ email: p.email ?? undefined, name: p.name || undefined, metadata: { user_id: p.userId } });
      return c.id;
    },
    async authorise(p) {
      // Manual capture: the card is only held now. The real charge happens when the trip ends.
      const pi = await stripe.paymentIntents.create({
        amount: p.amountPence,
        currency: p.currency,
        capture_method: "manual",
        customer: p.customerId ?? undefined,
        description: `Booking ${p.reference}`,
        metadata: { booking_id: p.bookingId, reference: p.reference },
        ...(p.cardId
          ? { payment_method: p.cardId, confirm: true, return_url: `${env.appUrl}/booking/${p.bookingId}` }
          : { automatic_payment_methods: { enabled: true }, ...(p.customerId ? { setup_future_usage: "off_session" as const } : {}) }),
      });
      if (pi.status === "requires_capture") return { ref: pi.id, status: "authorised" };
      return { ref: pi.id, status: "requires_confirmation", clientSecret: pi.client_secret ?? undefined };
    },
    async state(ref) {
      const pi = await stripe.paymentIntents.retrieve(ref);
      if (pi.status === "requires_capture") return "authorised";
      if (pi.status === "succeeded") return "captured";
      if (pi.status === "canceled") return "cancelled";
      if (pi.status === "requires_payment_method" && pi.last_payment_error) return "failed";
      return "pending";
    },
    async capture(ref, amountPence) {
      const pi = await stripe.paymentIntents.capture(ref, { amount_to_capture: amountPence });
      return pi.amount_received;
    },
    async cancel(ref) {
      await stripe.paymentIntents.cancel(ref).catch(() => {});
    },
    async listCards(customerId) {
      const list = await stripe.paymentMethods.list({ customer: customerId, type: "card", limit: 10 });
      return list.data.map((m) => ({
        id: m.id,
        brand: m.card?.brand ?? "card",
        last4: m.card?.last4 ?? "????",
        exp: `${String(m.card?.exp_month ?? 0).padStart(2, "0")}/${String(m.card?.exp_year ?? 0).slice(-2)}`,
      }));
    },
    async removeCard(customerId, cardId) {
      const pm = await stripe.paymentMethods.retrieve(cardId);
      if (pm.customer !== customerId) throw new AppError("forbidden", "That card is not yours.", 403);
      await stripe.paymentMethods.detach(cardId);
    },
    async createConnectAccount(p) {
      const acct = await stripe.accounts.create({
        type: "express",
        country: "GB",
        email: p.email ?? undefined,
        capabilities: { transfers: { requested: true } },
        metadata: { driver_id: p.driverId },
      });
      return acct.id;
    },
    async connectOnboardingLink(accountId, returnUrl) {
      const link = await stripe.accountLinks.create({ account: accountId, refresh_url: returnUrl, return_url: returnUrl, type: "account_onboarding" });
      return link.url;
    },
    async connectPayoutsEnabled(accountId) {
      const acct = await stripe.accounts.retrieve(accountId);
      return !!acct.payouts_enabled;
    },
    async transfer(p) {
      const pi = await stripe.paymentIntents.retrieve(p.paymentRef);
      const charge = typeof pi.latest_charge === "string" ? pi.latest_charge : pi.latest_charge?.id;
      const tr = await stripe.transfers.create({
        amount: p.amountPence,
        currency: p.currency,
        destination: p.accountId,
        source_transaction: charge,
        transfer_group: p.reference,
      });
      return tr.id;
    },
  };
}

export function payments(): PaymentsProvider {
  if (!env.stripeSecretKey) {
    if (env.liveBookings) throw new AppError("config", "Stripe is not configured.", 500);
    return mockProvider;
  }
  if (!stripeKeyAllowed()) {
    throw new AppError("config", "A live Stripe key is set while LIVE_BOOKINGS_ENABLED is false. Use test keys in demo mode.", 500);
  }
  return stripeProvider();
}

export async function verifyStripeWebhook(body: string, signature: string): Promise<Stripe.Event> {
  const stripe = new Stripe(env.stripeSecretKey, { httpClient: Stripe.createFetchHttpClient() });
  return stripe.webhooks.constructEventAsync(body, signature, env.stripeWebhookSecret, undefined, Stripe.createSubtleCryptoProvider());
}
