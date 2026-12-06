import { requireArea } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { day, formatPence, when } from "@/lib/format";
import { Pill, Table } from "@/components/ui";

export default async function Statements({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const s = await requireArea("business", "/business/statements");
  const q = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month ?? "") ? q.month! : new Date().toISOString().slice(0, 7);
  const { months, lines, invoices } = await asUser(s.userId, async (tx) => ({
    months: await tx`
      select to_char(completed_at at time zone 'Europe/London', 'YYYY-MM') as month, count(*)::int as rides, sum(coalesce(final_fare_pence, fare_quote_pence))::int as pence
      from bookings where business_account_id is not null and payment_method = 'account' and status = 'completed' group by 1 order by 1 desc`,
    lines: await tx`
      select id, reference, completed_at, passenger_name, pickup_address, dropoff_address, coalesce(final_fare_pence, fare_quote_pence) as pence
      from bookings where business_account_id is not null and payment_method = 'account' and status = 'completed'
        and to_char(completed_at at time zone 'Europe/London', 'YYYY-MM') = ${month} order by completed_at`,
    invoices: await tx`select id, number, period_start::text as period_start, total_pence, status, due_on::text as due_on from invoices where status <> 'void' order by period_start desc`,
  }));
  const total = lines.reduce((n, l) => n + l.pence, 0);
  const invoice = invoices.find((i) => i.period_start.slice(0, 7) === month);
  return (
    <div className="space-y-4">
      <h1 className="h1">Statements &amp; invoices</h1>
      <div className="flex flex-wrap gap-2" data-testid="statement-months">
        {months.length === 0 && <p className="text-sm text-muted">No completed on-account rides yet.</p>}
        {months.map((m) => (
          <a key={m.month} href={`/business/statements?month=${m.month}`} className={`card px-3 py-2 text-sm ${m.month === month ? "border-navy" : ""}`}>
            <b>{m.month}</b><br />{m.rides} rides · {formatPence(m.pence)}
          </a>
        ))}
      </div>
      <div className="card flex flex-wrap items-center gap-3">
        <div><p className="text-xs text-muted">Statement for {month}</p><p className="text-2xl font-bold text-navy" data-testid="statement-total">{formatPence(total)}</p></div>
        {invoice ? (
          <div className="ml-auto flex items-center gap-2 text-sm">
            <Pill status={invoice.status}>{invoice.status}</Pill><span>due {day(invoice.due_on)}</span>
            <a className="btn-navy btn-sm" href={`/api/invoices/${invoice.id}/pdf`} data-testid="invoice-pdf">Download invoice PDF ({invoice.number})</a>
          </div>
        ) : <p className="ml-auto text-sm text-muted">No invoice issued for this month yet. Invoices are issued after month end.</p>}
      </div>
      <Table head={["Date", "Ref", "Guest", "Journey", "Amount"]} empty={lines.length === 0}>
        {lines.map((l) => (
          <tr key={l.id}><td className="td whitespace-nowrap">{when(l.completed_at)}</td><td className="td">{l.reference}</td><td className="td">{l.passenger_name}</td>
            <td className="td text-xs">{l.pickup_address} → {l.dropoff_address}</td><td className="td">{formatPence(l.pence)}</td></tr>
        ))}
      </Table>
      {invoices.length > 0 && (
        <div className="card text-sm">
          <h2 className="h2">All invoices</h2>
          <ul className="mt-1 divide-y divide-line">
            {invoices.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 py-1.5"><a className="font-semibold underline" href={`/api/invoices/${i.id}/pdf`}>{i.number}</a><span>{i.period_start.slice(0, 7)}</span><span>{formatPence(i.total_pence)}</span><Pill status={i.status}>{i.status}</Pill></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
