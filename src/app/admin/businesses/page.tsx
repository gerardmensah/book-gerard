import { asService } from "@/lib/db";
import { day, formatPence } from "@/lib/format";
import { Field, Flash, Pill, gbp } from "@/components/ui";
import { addBusinessUser, createInvoice, saveBusiness, setInvoiceStatus } from "../actions";

export default async function AdminBusinesses({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const data = await asService(async (tx) => ({
    businesses: await tx`
      select b.*, (select coalesce(sum(coalesce(k.final_fare_pence, k.fare_quote_pence)), 0) from bookings k join payments p on p.booking_id = k.id
        where k.business_account_id = b.id and k.payment_method = 'account' and k.status = 'completed' and p.status = 'pending')::int as uninvoiced_pence
      from business_accounts b order by b.name`,
    users: await tx`select bu.business_account_id, p.full_name, p.email from business_users bu join profiles p on p.id = bu.user_id order by p.full_name`,
    invoices: await tx`select id, business_account_id, number, period_start::text as period_start, total_pence, status, due_on::text as due_on from invoices order by issued_at desc`,
  }));
  const back = "/admin/businesses";
  const d = new Date();
  const lastMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  return (
    <div className="space-y-4">
      <h1 className="h1">Hotels &amp; business accounts</h1>
      <Flash q={await searchParams} />
      {data.businesses.map((b) => (
        <section key={b.id} className="card space-y-3" data-testid={`business-${b.name}`}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="h2">{b.name}</h2>
            <Pill status={b.active ? "approved" : "suspended"}>{b.active ? "active" : "inactive"}</Pill>
            <span className="ml-auto text-sm">Not yet invoiced: <b>{formatPence(b.uninvoiced_pence)}</b></span>
          </div>
          <form action={saveBusiness} className="grid items-end gap-2 sm:grid-cols-4">
            <input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={b.id} />
            <Field label="Name" name="name" defaultValue={b.name} required />
            <Field label="Billing email" name="billing_email" type="email" defaultValue={b.billing_email} />
            <div className="sm:col-span-2"><Field label="Billing address" name="billing_address" defaultValue={b.billing_address} /></div>
            <Field label="Credit terms (days to pay)" name="credit_terms_days" type="number" min={0} max={120} defaultValue={b.credit_terms_days} required />
            <Field label="Credit limit £ (0 = none)" name="credit_limit" type="number" min={0} step="1" defaultValue={gbp(b.credit_limit_pence)} required />
            <div className="flex gap-4 pb-3 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" name="on_account_enabled" defaultChecked={b.on_account_enabled} className="h-5 w-5" /> On account</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={b.active} className="h-5 w-5" /> Active</label>
            </div>
            <button className="btn-navy btn-sm h-11">Save</button>
          </form>
          <div className="text-sm">
            <b>Staff:</b> {data.users.filter((u) => u.business_account_id === b.id).map((u) => `${u.full_name} (${u.email})`).join(", ") || "none yet"}
            <form action={addBusinessUser} className="mt-2 grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input type="hidden" name="back" value={back} /><input type="hidden" name="business_id" value={b.id} />
              <Field label="Staff name" name="name" required /><Field label="Staff email" name="email" type="email" required />
              <button className="btn-ghost btn-sm h-11">Add staff</button>
            </form>
          </div>
          <div className="text-sm">
            <b>Invoices</b>
            <ul className="mt-1 divide-y divide-line">
              {data.invoices.filter((i) => i.business_account_id === b.id).map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-2 py-1.5" data-testid="invoice-row">
                  <a className="font-semibold underline" href={`/api/invoices/${i.id}/pdf`}>{i.number}</a>
                  <span>{i.period_start.slice(0, 7)}</span><span>{formatPence(i.total_pence)}</span><span className="text-muted">due {day(i.due_on)}</span>
                  <Pill status={i.status}>{i.status}</Pill>
                  <form action={setInvoiceStatus} className="ml-auto flex gap-1">
                    <input type="hidden" name="back" value={back} /><input type="hidden" name="invoice_id" value={i.id} />
                    {i.status === "issued" && <button name="status" value="paid" className="btn-ghost btn-sm">Mark paid</button>}
                    {i.status === "issued" && <button name="status" value="void" className="btn-ghost btn-sm text-danger">Void</button>}
                  </form>
                </li>
              ))}
            </ul>
            <form action={createInvoice} className="mt-2 flex flex-wrap items-end gap-2">
              <input type="hidden" name="back" value={back} /><input type="hidden" name="business_id" value={b.id} />
              <div><label className="label" htmlFor={`m-${b.id}`}>Invoice month</label><input id={`m-${b.id}`} type="month" name="month" defaultValue={lastMonth} className="input py-2" required /></div>
              <button className="btn-navy btn-sm h-11" data-testid="generate-invoice">Generate invoice</button>
            </form>
          </div>
        </section>
      ))}
      <form action={saveBusiness} className="card grid items-end gap-2 border-dashed sm:grid-cols-5" data-testid="add-business">
        <input type="hidden" name="back" value={back} />
        <Field label="New business name" name="name" required />
        <Field label="Billing email" name="billing_email" type="email" />
        <Field label="Credit terms (days)" name="credit_terms_days" type="number" min={0} max={120} defaultValue={30} required />
        <Field label="Credit limit £" name="credit_limit" type="number" min={0} defaultValue="1000" required />
        <input type="hidden" name="billing_address" value="" />
        <button className="btn-navy btn-sm h-11">Create</button>
      </form>
    </div>
  );
}
