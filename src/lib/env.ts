// One place for every environment variable. Server only (except NEXT_PUBLIC_*).

function bool(v: string | undefined, fallback = false): boolean {
  if (v === undefined || v === "") return fallback;
  return v === "true" || v === "1";
}

export const env = {
  get liveBookings() {
    return bool(process.env.LIVE_BOOKINGS_ENABLED, false);
  },
  /** One-tap demo sign-in. Forced off as soon as live bookings are on. */
  get demoAuth() {
    return bool(process.env.DEMO_AUTH_ENABLED, false) && !bool(process.env.LIVE_BOOKINGS_ENABLED, false);
  },
  get demoAuthSecret() {
    return process.env.DEMO_AUTH_SECRET || "";
  },
  get databaseUrl() {
    return process.env.DATABASE_URL || "";
  },
  get appUrl() {
    return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  },
  get supabaseUrl() {
    return process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  },
  get supabaseAnonKey() {
    return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  },
  get supabaseServiceKey() {
    return process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  },
  get mapboxToken() {
    return process.env.NEXT_PUBLIC_MAPBOX_TOKEN || "";
  },
  get stripeSecretKey() {
    return process.env.STRIPE_SECRET_KEY || "";
  },
  get stripePublishableKey() {
    return process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "";
  },
  get stripeWebhookSecret() {
    return process.env.STRIPE_WEBHOOK_SECRET || "";
  },
  get resendKey() {
    return process.env.RESEND_API_KEY || "";
  },
  get emailFrom() {
    return process.env.EMAIL_FROM || "";
  },
  get twilioSid() {
    return process.env.TWILIO_ACCOUNT_SID || "";
  },
  get twilioToken() {
    return process.env.TWILIO_AUTH_TOKEN || "";
  },
  get twilioFrom() {
    return process.env.TWILIO_FROM_NUMBER || "";
  },
  /** Reads price screenshots for the price-beat feature. Without it customers type the price in. */
  get anthropicKey() {
    return process.env.ANTHROPIC_API_KEY || "";
  },
  get cronSecret() {
    return process.env.CRON_SECRET || "";
  },
};

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/**
 * Safety checks for the live switch. Returns a list of reasons the app must NOT take real bookings.
 * Used by the booking service and shown on the admin dashboard.
 */
export function liveBlockers(settings: { tfl_operator_licence: string; operator_name: string; operating_centre_address: string }): string[] {
  const out: string[] = [];
  if (!settings.tfl_operator_licence.trim()) out.push("TfL operator licence number is not entered.");
  if (!settings.operator_name.trim()) out.push("Operator name is not entered.");
  if (!settings.operating_centre_address.trim()) out.push("Operating centre address is not entered.");
  if (!env.stripeSecretKey.startsWith("sk_live_")) out.push("Stripe live secret key is not set.");
  return out;
}

/** In demo mode a live Stripe key is refused so no real card can ever be charged. */
export function stripeKeyAllowed(): boolean {
  const k = env.stripeSecretKey;
  if (!k) return false;
  if (env.liveBookings) return true;
  return k.startsWith("sk_test_") || k.startsWith("rk_test_");
}
