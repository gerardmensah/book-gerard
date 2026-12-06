import { asService } from "@/lib/db";
import { day } from "@/lib/format";
import { DOC_LABELS, DOC_TYPES, daysUntil, type DocType } from "@/lib/permissions";
import { signedDocumentUrl } from "@/lib/services/driver";
import { Field, Flash, Pill } from "@/components/ui";
import { addDriver, adminAddDocument, connectOnboarding, reviewDocument, saveVehicle, updateDriver } from "../actions";

export default async function AdminDrivers({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const data = await asService(async (tx) => ({
    drivers: await tx`
      select d.*, p.email, p.phone, driver_is_dispatchable(d.id) as eligible,
        (select round(avg(stars)::numeric, 1) from ratings r where r.driver_id = d.id) as rating
      from drivers d join profiles p on p.id = d.user_id order by d.created_at`,
    vehicles: await tx`select * from vehicles where active`,
    docs: await tx`select id, driver_id, doc_type, file_path, file_name, expires_on::text as expires_on, status, notes, created_at from driver_documents order by created_at desc`,
  }));
  const today = new Date();
  const back = "/admin/drivers";
  const links = new Map<string, string | null>();
  for (const d of data.docs.filter((x) => x.status === "pending")) links.set(d.id, await signedDocumentUrl(d.file_path));

  return (
    <div className="space-y-4">
      <h1 className="h1">Drivers</h1>
      <Flash q={await searchParams} />
      <p className="text-sm text-muted">A driver can only go available, or be sent a job, when they are approved and their PHV driver licence, vehicle licence and insurance are all verified and in date.</p>
      {data.drivers.map((d) => {
        const v = data.vehicles.find((x) => x.driver_id === d.id);
        const docs = data.docs.filter((x) => x.driver_id === d.id);
        return (
          <section key={d.id} className="card space-y-3" data-testid={`driver-${d.display_name}`}>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="h2">{d.display_name}</h2>
              <Pill status={d.approval}>{d.approval}</Pill>
              <Pill status={d.status}>{d.status}</Pill>
              <span className={`pill ${d.eligible ? "bg-success/15 text-success" : "bg-danger/10 text-danger"}`} data-testid="eligible">{d.eligible ? "Can take jobs" : "Blocked from jobs"}</span>
              <span className="ml-auto text-xs text-muted">{d.email} {d.phone} {d.rating ? `· ★ ${d.rating}` : ""}</span>
            </div>
            <form action={updateDriver} className="grid items-end gap-2 sm:grid-cols-5">
              <input type="hidden" name="back" value={back} /><input type="hidden" name="driver_id" value={d.id} />
              <Field label="Name shown to customers" name="display_name" defaultValue={d.display_name} required />
              <Field label="PHV driver licence no." name="phv_licence_number" defaultValue={d.phv_licence_number} />
              <div>
                <label className="label" htmlFor={`ap-${d.id}`}>Approval</label>
                <select id={`ap-${d.id}`} name="approval" defaultValue={d.approval} className="input py-2"><option value="pending">Pending</option><option value="approved">Approved</option><option value="suspended">Suspended</option></select>
              </div>
              <Field label="Commission % (blank = default)" name="commission_pct" type="number" min={0} max={100} step="0.5" defaultValue={d.commission_pct} />
              <button className="btn-navy btn-sm h-11">Save driver</button>
            </form>

            <details>
              <summary className="cursor-pointer text-sm font-semibold">Vehicle: {v ? `${v.colour} ${v.make} ${v.model} · ${v.registration}` : "none yet"}</summary>
              <form action={saveVehicle} className="mt-2 grid items-end gap-2 sm:grid-cols-7">
                <input type="hidden" name="back" value={back} /><input type="hidden" name="driver_id" value={d.id} />
                <Field label="Make" name="make" defaultValue={v?.make} required /><Field label="Model" name="model" defaultValue={v?.model} required />
                <Field label="Colour" name="colour" defaultValue={v?.colour} required /><Field label="Registration" name="registration" defaultValue={v?.registration} required />
                <Field label="PHV vehicle licence no." name="vehicle_licence_number" defaultValue={v?.vehicle_licence_number} />
                <Field label="Seats" name="seats" type="number" min={1} max={16} defaultValue={v?.seats ?? 4} required />
                <button className="btn-ghost btn-sm h-11">Save vehicle</button>
              </form>
            </details>

            <div>
              <h3 className="text-sm font-semibold">Documents</h3>
              <div className="mt-1 grid gap-2 sm:grid-cols-3">
                {DOC_TYPES.map((t) => {
                  const mine = docs.filter((x) => x.doc_type === t);
                  return (
                    <div key={t} className="rounded-xl border border-line p-2 text-sm">
                      <b>{DOC_LABELS[t as DocType]}</b>
                      {mine.length === 0 && <p className="text-xs text-danger">Missing</p>}
                      {mine.slice(0, 3).map((doc) => {
                        const left = daysUntil(doc.expires_on, today);
                        return (
                          <div key={doc.id} className="mt-2 border-t border-line pt-2">
                            <div className="flex items-center justify-between gap-1">
                              <span className={left < 0 ? "text-danger" : left <= 30 ? "font-semibold" : ""}>{left < 0 ? "Expired" : "Expires"} {day(doc.expires_on)}{left >= 0 && left <= 30 ? ` (${left}d)` : ""}</span>
                              <Pill status={left < 0 ? "rejected" : doc.status}>{left < 0 ? "expired" : doc.status}</Pill>
                            </div>
                            <p className="truncate text-xs text-muted">{doc.file_name}{links.get(doc.id) ? <> · <a className="underline" href={links.get(doc.id)!} target="_blank" rel="noreferrer">open file</a></> : null}</p>
                            {left >= 0 && (
                              <form action={reviewDocument} className="mt-1 flex gap-1">
                                <input type="hidden" name="back" value={back} /><input type="hidden" name="document_id" value={doc.id} />
                                <input name="notes" defaultValue={doc.notes} placeholder="Note" className="input min-w-0 flex-1 px-2 py-1 text-xs" aria-label="Note" />
                                {doc.status !== "verified" && <button name="status" value="verified" className="btn-navy btn-sm px-2 py-1 text-xs" data-testid={`verify-${t}`}>Verify</button>}
                                {doc.status !== "rejected" && <button name="status" value="rejected" className="btn-ghost btn-sm px-2 py-1 text-xs text-danger">Reject</button>}
                              </form>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
              <details className="mt-2">
                <summary className="cursor-pointer text-sm">Record a document I have checked myself</summary>
                <form action={adminAddDocument} className="mt-2 grid items-end gap-2 sm:grid-cols-4">
                  <input type="hidden" name="back" value={back} /><input type="hidden" name="driver_id" value={d.id} />
                  <div><label className="label" htmlFor={`dt-${d.id}`}>Type</label><select id={`dt-${d.id}`} name="doc_type" className="input py-2">{DOC_TYPES.map((t) => <option key={t} value={t}>{DOC_LABELS[t as DocType]}</option>)}</select></div>
                  <Field label="Expiry date" name="expires_on" type="date" required />
                  <Field label="Note" name="notes" placeholder="e.g. seen original 3 Dec" />
                  <button className="btn-ghost btn-sm h-11">Record as verified</button>
                </form>
              </details>
            </div>

            <form action={connectOnboarding} className="flex flex-wrap items-center gap-2 text-sm">
              <input type="hidden" name="back" value={back} /><input type="hidden" name="driver_id" value={d.id} />
              <span className="text-muted">Stripe payouts: {d.payouts_enabled ? "ready" : d.stripe_connect_account_id ? "account created, onboarding not finished" : "not set up"}</span>
              <button className="btn-ghost btn-sm">{d.stripe_connect_account_id ? "Check / get onboarding link" : "Set up Stripe payouts"}</button>
            </form>
          </section>
        );
      })}

      <form action={addDriver} className="card grid items-end gap-2 border-dashed sm:grid-cols-5" data-testid="add-driver">
        <input type="hidden" name="back" value={back} />
        <Field label="New driver name" name="display_name" required />
        <Field label="Email (they sign in with it)" name="email" type="email" required />
        <Field label="Mobile" name="phone" />
        <Field label="PHV driver licence no." name="phv_licence_number" />
        <button className="btn-navy btn-sm h-11">Add driver</button>
      </form>
    </div>
  );
}
