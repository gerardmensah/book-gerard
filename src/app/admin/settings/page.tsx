import { asService } from "@/lib/db";
import { getSettings } from "@/lib/services/core";
import { Field, Flash } from "@/components/ui";
import { saveSettings } from "../actions";

export default async function AdminSettings({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const s = await getSettings();
  const drivers = await asService((tx) => tx`select id, display_name from drivers order by created_at`);
  return (
    <div className="space-y-4">
      <h1 className="h1">Settings</h1>
      <Flash q={await searchParams} />
      <form action={saveSettings} className="space-y-4" data-testid="settings-form">
        <input type="hidden" name="back" value="/admin/settings" />
        <div className="card space-y-3">
          <h2 className="h2">Operator details</h2>
          <p className="text-sm text-muted">These appear on every booking confirmation. TfL requires them to be correct.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Operator (business) name" name="operator_name" defaultValue={s.operator_name} required />
            <Field label="TfL operator licence number" name="tfl_operator_licence" defaultValue={s.tfl_operator_licence} hint="Leave empty until TfL grants your licence." />
            <div className="sm:col-span-2"><Field label="Operating centre address" name="operating_centre_address" defaultValue={s.operating_centre_address} /></div>
            <Field label="Support phone" name="support_phone" defaultValue={s.support_phone} />
            <Field label="Support email" name="support_email" type="email" defaultValue={s.support_email} />
          </div>
        </div>
        <div className="card space-y-3">
          <h2 className="h2">Branding</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Development (community) name" name="community_name" defaultValue={s.community_name} required />
            <Field label="Brand name" name="brand_name" defaultValue={s.brand_name} required />
            <Field label="Tagline" name="brand_tagline" defaultValue={s.brand_tagline} />
            <Field label="Accent colour" name="accent_color" type="color" defaultValue={s.accent_color} />
          </div>
        </div>
        <div className="card space-y-3">
          <h2 className="h2">Dispatch</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="dispatch_mode">Mode</label>
              <select id="dispatch_mode" name="dispatch_mode" defaultValue={s.dispatch_mode} className="input py-2">
                <option value="single">Single driver – every request goes to the main driver</option>
                <option value="multi">Multi driver – nearest available driver first</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="primary_driver_id">Main driver (single mode)</label>
              <select id="primary_driver_id" name="primary_driver_id" defaultValue={s.primary_driver_id ?? ""} className="input py-2">
                {drivers.map((d) => <option key={d.id} value={d.id}>{d.display_name}</option>)}
              </select>
            </div>
            <Field label="Seconds a driver has to accept" name="offer_timeout_seconds" type="number" min={10} max={600} defaultValue={s.offer_timeout_seconds} required />
            <div>
              <label className="label" htmlFor="scheduled_assignment">Scheduled rides</label>
              <select id="scheduled_assignment" name="scheduled_assignment" defaultValue={s.scheduled_assignment} className="input py-2">
                <option value="on_creation">Offer to the driver as soon as booked</option>
                <option value="auto_dispatch">Hold, then dispatch shortly before pickup</option>
              </select>
            </div>
            <Field label="Dispatch scheduled rides this many minutes before pickup" name="scheduled_dispatch_lead_minutes" type="number" min={5} max={240} defaultValue={s.scheduled_dispatch_lead_minutes} required />
            <Field label="Default commission % (multi-driver)" name="default_commission_pct" type="number" min={0} max={100} defaultValue={s.default_commission_pct} required />
            <Field label="Card hold buffer %" name="auth_buffer_pct" type="number" min={0} max={100} defaultValue={s.auth_buffer_pct} hint="Extra held on the card to cover waiting time and extra stops. Unused hold is released." required />
          </div>
        </div>
        <div className="card space-y-3">
          <h2 className="h2">Price beat</h2>
          <p className="text-sm text-muted">Customers show a price from another app. We go under it, but never below your floor.</p>
          <label className="flex items-center gap-2 text-sm font-medium text-ink"><input type="checkbox" name="price_beat_enabled" defaultChecked={s.price_beat_enabled} className="h-4 w-4" /> Price beat is on</label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Go this % under their price" name="price_beat_pct" type="number" min={0} max={50} defaultValue={s.price_beat_pct} required />
            <Field label="Never go below this % of our own fare" name="price_beat_floor_pct" type="number" min={30} max={100} defaultValue={s.price_beat_floor_pct} hint="75 means the most we ever take off is a quarter of our normal fare." required />
          </div>
        </div>
        <button className="btn-primary" data-testid="save-settings">Save settings</button>
      </form>
    </div>
  );
}
