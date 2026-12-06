import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { formatPence } from "./fare";

export type InvoiceData = {
  number: string;
  issued: string;
  due: string;
  period: string;
  status: string;
  operator: { name: string; address: string; licence: string; email: string; phone: string };
  customer: { name: string; address: string };
  lines: { reference: string; completed_at: string; passenger_name: string; pickup_address: string; dropoff_address: string; pence: number }[];
  total_pence: number;
  demo: boolean;
};

const ascii = (s: string) => s.replace(/→/g, "to").replace(/[^\x20-\x7E£]/g, "?");
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…".replace("…", ".") : s);

/** Builds a simple A4 PDF invoice. Runs on Cloudflare Workers (pure JS). */
export async function invoicePdf(inv: InvoiceData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const navy = rgb(0.043, 0.102, 0.2);
  const grey = rgb(0.36, 0.4, 0.48);
  let page = doc.addPage([595, 842]);
  let y = 790;
  const text = (s: string, x: number, size = 10, f = font, color = rgb(0.06, 0.09, 0.16)) => page.drawText(ascii(s), { x, y, size, font: f, color });
  const right = (s: string, xRight: number, size = 10, f = font) => page.drawText(ascii(s), { x: xRight - f.widthOfTextAtSize(ascii(s), size), y, size, font: f });

  text(inv.operator.name, 40, 20, bold, navy);
  right("INVOICE", 555, 20, bold);
  y -= 16;
  for (const l of [inv.operator.address, inv.operator.licence ? `TfL operator licence ${inv.operator.licence}` : "", [inv.operator.email, inv.operator.phone].filter(Boolean).join("  ")]) {
    if (l) { text(l, 40, 9, font, grey); y -= 12; }
  }
  if (inv.demo) { y -= 4; text("DEMO INVOICE - NOT A REAL CHARGE", 40, 11, bold, rgb(0.75, 0.21, 0.17)); y -= 14; }
  y -= 14;
  text("Bill to", 40, 9, font, grey); right(`Invoice ${inv.number}`, 555, 11, bold);
  y -= 14;
  text(inv.customer.name, 40, 11, bold); right(`Issued ${inv.issued}`, 555);
  y -= 13;
  text(clip(inv.customer.address, 70), 40, 9); right(`Due ${inv.due}`, 555);
  y -= 13;
  right(`Period ${inv.period}`, 555);
  y -= 24;

  const header = () => {
    page.drawRectangle({ x: 40, y: y - 5, width: 515, height: 18, color: rgb(0.95, 0.96, 0.98) });
    text("Date", 44, 8, bold); text("Ref", 100, 8, bold); text("Guest", 170, 8, bold); text("Journey", 290, 8, bold); right("Amount", 551, 8, bold);
    y -= 20;
  };
  header();
  for (const l of inv.lines) {
    if (y < 90) { page = doc.addPage([595, 842]); y = 790; header(); }
    text(new Date(l.completed_at).toISOString().slice(0, 10), 44, 8);
    text(l.reference, 100, 8);
    text(clip(l.passenger_name, 24), 170, 8);
    text(clip(`${l.pickup_address} to ${l.dropoff_address}`, 58), 290, 8);
    right(formatPence(l.pence), 551, 8);
    y -= 14;
  }
  y -= 8;
  page.drawLine({ start: { x: 380, y: y + 10 }, end: { x: 555, y: y + 10 }, thickness: 1, color: navy });
  y -= 6;
  right("Total due", 470, 12, bold); right(formatPence(inv.total_pence), 551, 12, bold);
  y -= 16;
  right("No VAT has been added. Ask your accountant whether VAT applies to you.", 551, 7);
  y -= 22;
  text(inv.status === "paid" ? "PAID - thank you." : `Please pay by ${inv.due}. Quote ${inv.number} with your payment.`, 40, 10, bold, navy);
  return doc.save();
}
