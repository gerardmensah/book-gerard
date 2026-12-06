import { asService } from "@/lib/db";
import { getAddons, getPricing } from "@/lib/services/core";
import { Field, Flash, gbp } from "@/components/ui";
import { saveAddon, savePricing } from "../actions";

export default async function AdminPricing({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { p, addons } = await asService(async (tx) => ({ p: await getPricing(tx), addons: await getAddons(tx, false) }));
  const back = "/admin/pricing";
  return (
    <div className="space-y-4">
      <h1 className="h1">Pricing</h1>
      <Flash q={await searchParams} />
      <form action={savePricing} className="card space-y-4" data-testid="pricing-form">
        <input type="hidden" name="back" value={back} />
        <p className="text-sm text-muted">All amounts in pounds. Fare = base + (miles × per mile) + (minutes × per minute), then night rate, then minimum fare, then airport and add-on charges.</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Base fare £" name="base_fare" type="number" step="0.01" min={0} defaultValue={gbp(p.base_fare_pence)} required />
          <Field label="Per mile £" name="per_mile" type="number" step="0.01" min={0} defaultValue={gbp(p.per_mile_pence)} required />
          <Field label="Per minute £" name="per_minute" type="number" step="0.01" min={0} defaultValue={gbp(p.per_minute_pence)} required />
          <Field label="Minimum fare £" name="minimum_fare" type="number" step="0.01" min={0} defaultValue={gbp(p.minimum_fare_pence)} required />
          <Field label="Free waiting (minutes)" name="waiting_free_minutes" type="number" min={0} max={60} defaultValue={p.waiting_free_minutes} required />
          <Field label="Waiting per minute £" name="waiting_per_minute" type="number" step="0.01" min={0} defaultValue={gbp(p.waiting_per_minute_pence)} required />
          <Field label="Night multiplier" name="night_multiplier" type="number" step="0.01" min={1} max={5} defaultValue={p.night_multiplier} hint="1.25 = 25% more. 1 = off." required />
          <div className="grid grid-cols-2 gap-2">
            <Field label="Night from" name="night_start" type="time" defaultValue={p.night_start} required />
            <Field label="Night to" name="night_end" type="time" defaultValue={p.night_end} required />
          </div>
        </div>
        <div>
          <h2 className="h2">Airport surcharges</h2>
          <div className="mt-2 space-y-2">
            {p.airport_surcharges.map((a) => (
              <div key={a.code} className="grid grid-cols-[1fr_1fr_1fr] items-end gap-2 sm:grid-cols-[2fr_1fr_1fr]">
                <input type="hidden" name="airport_code" value={a.code} /><input type="hidden" name="airport_name" value={a.name} />
                <input type="hidden" name="airport_lat" value={a.lat} /><input type="hidden" name="airport_lng" value={a.lng} /><input type="hidden" name="airport_radius" value={a.radius_m} />
                <p className="pb-2 font-medium">{a.name}</p>
                <div><label className="label" htmlFor={`ap-${a.code}`}>Pickup £</label><input id={`ap-${a.code}`} name="airport_pickup" type="number" step="0.01" min={0} defaultValue={gbp(a.pickup_pence)} className="input py-2" /></div>
                <div><label className="label" htmlFor={`ad-${a.code}`}>Drop-off £</label><input id={`ad-${a.code}`} name="airport_dropoff" type="number" step="0.01" min={0} defaultValue={gbp(a.dropoff_pence)} className="input py-2" /></div>
              </div>
            ))}
          </div>
        </div>
        <button className="btn-primary" data-testid="save-pricing">Save pricing</button>
      </form>

      <h2 className="h2">Add-ons</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {addons.map((a) => (
          <form key={a.id} action={saveAddon} className="card space-y-2">
            <input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={a.id} />
            <Field label="Name" name="name" defaultValue={a.name} required />
            <Field label="Description" name="description" defaultValue={a.description} />
            <div className="flex items-end gap-3">
              <div className="flex-1"><Field label="Price £" name="price" type="number" step="0.01" min={0} defaultValue={gbp(a.price_pence)} required /></div>
              <label className="flex items-center gap-2 pb-3 text-sm"><input type="checkbox" name="active" defaultChecked={a.active} className="h-5 w-5" /> On sale</label>
              <button className="btn-navy btn-sm h-11">Save</button>
            </div>
          </form>
        ))}
        <form action={saveAddon} className="card space-y-2 border-dashed">
          <input type="hidden" name="back" value={back} />
          <b>New add-on</b>
          <Field label="Name" name="name" required />
          <Field label="Description" name="description" />
          <div className="flex items-end gap-3"><div className="flex-1"><Field label="Price £" name="price" type="number" step="0.01" min={0} defaultValue="0.00" required /></div><button className="btn-ghost btn-sm h-11">Add</button></div>
        </form>
      </div>
    </div>
  );
}
