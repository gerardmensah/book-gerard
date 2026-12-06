"use client";
export function PrintButton() {
  return <button onClick={() => window.print()} className="btn-ghost btn-sm mt-3 print:hidden">Print or save as PDF</button>;
}
