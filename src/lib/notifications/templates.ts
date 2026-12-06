import { formatPence } from "../fare";

// Message templates. Pure functions so the compliance fields can be unit tested.

export type ConfirmationDetails = {
  operator_name: string;
  tfl_operator_licence: string;
  driver_name: string;
  driver_phv_licence: string;
  vehicle_make: string;
  vehicle_model: string;
  vehicle_colour: string;
  vehicle_registration: string;
  pickup_time: string; // ISO
  pickup_address: string;
  dropoff_address: string;
  fare_pence: number;
  reference: string;
  support_phone: string;
  support_email: string;
};

export type Message = { subject: string; text: string; sms: string };

export function londonTime(iso: string | Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

const demoTag = (demo: boolean) => (demo ? "[DEMO - not a real booking] " : "");

/** TfL requires the customer to be sent these details before the journey starts. */
export function bookingConfirmation(c: ConfirmationDetails, demo: boolean): Message {
  const vehicle = `${c.vehicle_colour} ${c.vehicle_make} ${c.vehicle_model}`;
  const lines = [
    `${demoTag(demo)}Your booking ${c.reference} is confirmed.`,
    ``,
    `Pickup time: ${londonTime(c.pickup_time)}`,
    `Pickup: ${c.pickup_address}`,
    `Drop-off: ${c.dropoff_address}`,
    `Fare estimate: ${formatPence(c.fare_pence)}`,
    ``,
    `Driver: ${c.driver_name}`,
    `PHV driver licence: ${c.driver_phv_licence}`,
    `Vehicle: ${vehicle}`,
    `Registration: ${c.vehicle_registration}`,
    ``,
    `Operator: ${c.operator_name}`,
    `TfL operator licence: ${c.tfl_operator_licence || "(not yet issued - demo)"}`,
    `Help: ${[c.support_phone, c.support_email].filter(Boolean).join(" / ")}`,
  ];
  return {
    subject: `${demoTag(demo)}Booking confirmed - ${c.reference}`,
    text: lines.join("\n"),
    sms:
      `${demoTag(demo)}${c.operator_name} (TfL op lic ${c.tfl_operator_licence || "demo"}): booking ${c.reference} confirmed. ` +
      `Pickup ${londonTime(c.pickup_time)}. Driver ${c.driver_name}, PHV lic ${c.driver_phv_licence}. ` +
      `${vehicle}, reg ${c.vehicle_registration}. Est. fare ${formatPence(c.fare_pence)}.`,
  };
}

export function simple(kind: string, p: { reference: string; demo: boolean; [k: string]: unknown }): Message {
  const t = demoTag(p.demo);
  switch (kind) {
    case "driver_on_way":
      return msg(`${t}Your driver is on the way`, `${t}${p.driver} is on the way to you in a ${p.vehicle} (${p.registration}). Booking ${p.reference}.`);
    case "driver_arriving":
      return msg(`${t}Your driver is arriving`, `${t}${p.driver} is about 2 minutes away. Look for ${p.vehicle}, reg ${p.registration}.`);
    case "driver_here":
      return msg(`${t}Your driver is here`, `${t}${p.driver} has arrived. ${p.vehicle}, reg ${p.registration}. Booking ${p.reference}.`);
    case "unfulfilled":
      return msg(`${t}No driver available right now`, `${t}Sorry, we could not get a driver for booking ${p.reference}. Your card has not been charged. You can book ahead for a later time in the app.`);
    case "cancelled":
      return msg(`${t}Booking cancelled`, `${t}Booking ${p.reference} has been cancelled. Any card hold has been released.`);
    case "driver_offer":
      return msg(`${t}New job offer`, `${t}New job ${p.reference}: ${p.pickup} to ${p.dropoff}, ${p.when}. Open the driver app to accept.`);
    case "admin_fallback":
      return msg(`${t}Booking needs a driver`, `${t}Booking ${p.reference} has no driver. Please assign one in the admin dashboard.`);
    case "doc_expiry":
      return msg(`${t}Document expiring: ${p.doc}`, `${t}${p.driver}: ${p.doc} expires in ${p.days} day(s), on ${p.expires}. Upload a new one to keep taking jobs.`);
    case "complaint_received":
      return msg(`${t}We have your report ${p.reference}`, `${t}Thanks. We have logged your report (${p.reference}) and will reply as soon as we can.`);
    case "invoice_issued":
      return msg(`${t}Invoice ${p.reference}`, `${t}Invoice ${p.reference} for ${p.total} is ready in your business portal. Due ${p.due}.`);
    default:
      return msg(`${t}Update on booking ${p.reference}`, `${t}There is an update on booking ${p.reference}.`);
  }
}

export function receipt(p: {
  reference: string;
  receipt_number: string;
  demo: boolean;
  operator_name: string;
  lines: { label: string; pence: number }[];
  total_pence: number;
  pickup_address: string;
  dropoff_address: string;
  completed_at: string;
}): Message {
  const t = demoTag(p.demo);
  const body = [
    `${t}Receipt ${p.receipt_number} - booking ${p.reference}`,
    `${p.operator_name}`,
    ``,
    `From: ${p.pickup_address}`,
    `To: ${p.dropoff_address}`,
    `Completed: ${londonTime(p.completed_at)}`,
    ``,
    ...p.lines.map((l) => `${l.label}: ${formatPence(l.pence)}`),
    ``,
    `Total paid: ${formatPence(p.total_pence)}`,
  ].join("\n");
  return { subject: `${t}Your receipt - ${p.reference}`, text: body, sms: `${t}Trip ${p.reference} complete. Paid ${formatPence(p.total_pence)}. Receipt ${p.receipt_number} sent by email.` };
}

function msg(subject: string, text: string): Message {
  return { subject, text, sms: text };
}
