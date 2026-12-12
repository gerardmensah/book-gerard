import { asService, type Tx } from "../db";
import type { PricingRules } from "../fare";

export type Settings = {
  brand_name: string;
  brand_tagline: string;
  community_name: string;
  community_lat: number;
  community_lng: number;
  price_beat_enabled: boolean;
  price_beat_pct: number;
  price_beat_floor_pct: number;
  accent_color: string;
  operator_name: string;
  tfl_operator_licence: string;
  operating_centre_address: string;
  support_phone: string;
  support_email: string;
  currency: string;
  dispatch_mode: "single" | "multi";
  primary_driver_id: string | null;
  offer_timeout_seconds: number;
  scheduled_assignment: "on_creation" | "auto_dispatch";
  scheduled_dispatch_lead_minutes: number;
  default_commission_pct: number;
  auth_buffer_pct: number;
};

export type Addon = { id: string; code: string; name: string; description: string; price_pence: number; active: boolean };

export async function getSettings(tx?: Tx): Promise<Settings> {
  const run = async (t: Tx) => {
    const [s] = await t`select * from settings where id = 1`;
    return { ...s, default_commission_pct: Number(s.default_commission_pct) } as unknown as Settings;
  };
  return tx ? run(tx) : asService(run);
}

export async function getPricing(tx: Tx): Promise<PricingRules & { id: string }> {
  const [p] = await tx`select * from pricing_rules where active limit 1`;
  if (!p) throw new Error("No active pricing rules. Run the seed or add pricing in Admin.");
  return { ...p, night_multiplier: Number(p.night_multiplier), night_start: String(p.night_start).slice(0, 5), night_end: String(p.night_end).slice(0, 5) } as unknown as PricingRules & { id: string };
}

export async function getAddons(tx: Tx, onlyActive = true): Promise<Addon[]> {
  const rows = onlyActive ? await tx`select * from addons where active order by name` : await tx`select * from addons order by name`;
  return rows as unknown as Addon[];
}

/** Public branding for layouts: safe to show to anyone. */
export async function getBranding() {
  try {
    const s = await getSettings();
    return s;
  } catch {
    return null;
  }
}
