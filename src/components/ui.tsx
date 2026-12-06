import type { ReactNode } from "react";
import { statusTone, STATUS_LABEL } from "@/lib/format";

export function Flash({ q }: { q: { ok?: string; error?: string } }) {
  if (q.error) return <p className="card mb-3 border-danger/40 bg-danger/5 text-sm text-danger" role="alert" data-testid="flash-error">{q.error}</p>;
  if (q.ok) return <p className="card mb-3 border-success/40 bg-success/10 text-sm break-words" role="status" data-testid="flash-ok">{q.ok}</p>;
  return null;
}

export function Field({ label, name, defaultValue, type = "text", hint, required, step, min, max, placeholder }: {
  label: string; name: string; defaultValue?: string | number | null; type?: string; hint?: string; required?: boolean; step?: string; min?: number; max?: number; placeholder?: string;
}) {
  return (
    <div>
      <label className="label" htmlFor={`f-${name}`}>{label}</label>
      <input id={`f-${name}`} name={name} type={type} defaultValue={defaultValue ?? ""} required={required} step={step} min={min} max={max} placeholder={placeholder} className="input py-2" />
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Pill({ status, children }: { status: string; children?: ReactNode }) {
  return <span className={`pill whitespace-nowrap ${statusTone(status)}`}>{children ?? STATUS_LABEL[status] ?? status.replace(/_/g, " ")}</span>;
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="card overflow-x-auto p-0">
      <table className="w-full min-w-[640px] border-collapse">
        <thead className="border-b border-line bg-mist"><tr>{head.map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
      {empty && <p className="p-4 text-sm text-muted">Nothing here yet.</p>}
    </div>
  );
}

export const gbp = (pence: number | null | undefined) => ((pence ?? 0) / 100).toFixed(2);
