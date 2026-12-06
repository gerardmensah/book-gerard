// Permission rules. Pure functions so they can be unit tested.
// The database enforces the same reads with RLS; these guard every server-side write.

export type Role = "customer" | "driver" | "hotel_account" | "admin";

export type Actor = {
  userId: string;
  role: Role;
  driverId?: string | null;
  businessAccountId?: string | null;
};

export type BookingStatus =
  | "pending_payment"
  | "requested"
  | "scheduled"
  | "accepted"
  | "en_route"
  | "arrived"
  | "on_board"
  | "completed"
  | "cancelled"
  | "unfulfilled";

export type BookingAccess = {
  customer_id: string | null;
  booked_by: string | null;
  business_account_id: string | null;
  driver_id: string | null;
  status: BookingStatus;
};

export type Area = "customer" | "driver" | "business" | "admin";

export function canAccessArea(role: Role | null, area: Area): boolean {
  if (!role) return false;
  if (role === "admin") return true;
  if (area === "customer") return role === "customer" || role === "hotel_account";
  if (area === "driver") return role === "driver";
  if (area === "business") return role === "hotel_account";
  return false;
}

export function isBookingOwner(actor: Actor, b: BookingAccess): boolean {
  if (b.customer_id && b.customer_id === actor.userId) return true;
  if (b.booked_by && b.booked_by === actor.userId) return true;
  if (actor.role === "hotel_account" && actor.businessAccountId && b.business_account_id === actor.businessAccountId) return true;
  return false;
}

export function canViewBooking(actor: Actor, b: BookingAccess): boolean {
  if (actor.role === "admin") return true;
  if (isBookingOwner(actor, b)) return true;
  if (isDriver(actor) && b.driver_id === actor.driverId) return true;
  return false;
}

/** A driver, or an owner-operator: an admin who also has a driver record (Gerard at launch). */
export function isDriver(actor: Actor): boolean {
  return (actor.role === "driver" || actor.role === "admin") && !!actor.driverId;
}

export type TripAction = "en_route" | "arrived" | "on_board" | "complete";

const NEXT: Record<TripAction, { from: BookingStatus; to: BookingStatus }> = {
  en_route: { from: "accepted", to: "en_route" },
  arrived: { from: "en_route", to: "arrived" },
  on_board: { from: "arrived", to: "on_board" },
  complete: { from: "on_board", to: "completed" },
};

export function nextStatus(action: TripAction): BookingStatus {
  return NEXT[action].to;
}

/** Only the assigned driver may move a trip on, and only one step at a time. */
export function canDriverAct(actor: Actor, b: BookingAccess, action: TripAction): boolean {
  if (!isDriver(actor)) return false;
  if (b.driver_id !== actor.driverId) return false;
  return b.status === NEXT[action].from;
}

const CANCELLABLE_BY_OWNER: BookingStatus[] = ["pending_payment", "requested", "scheduled", "accepted", "en_route", "arrived"];

export function canCancelBooking(actor: Actor, b: BookingAccess): boolean {
  if (["completed", "cancelled", "unfulfilled"].includes(b.status)) return false;
  if (actor.role === "admin") return true;
  if (isBookingOwner(actor, b)) return CANCELLABLE_BY_OWNER.includes(b.status);
  return false;
}

export function canRateBooking(actor: Actor, b: BookingAccess): boolean {
  return b.status === "completed" && isBookingOwner(actor, b);
}

/** Who may create which kind of booking. There is no street-hail path: every ride is a booking record first. */
export function canCreateBooking(actor: Actor, opts: { forBusiness: boolean; onAccount: boolean }): boolean {
  if (actor.role === "driver") return false;
  if (opts.forBusiness || opts.onAccount) return (actor.role === "hotel_account" && !!actor.businessAccountId) || actor.role === "admin";
  return true;
}

// ---------------------------------------------------------------- driver documents

export type DocType = "phv_driver_licence" | "vehicle_licence" | "insurance";
export const DOC_TYPES: DocType[] = ["phv_driver_licence", "vehicle_licence", "insurance"];
export const DOC_LABELS: Record<DocType, string> = {
  phv_driver_licence: "PHV driver licence",
  vehicle_licence: "PHV vehicle licence",
  insurance: "Hire & reward insurance",
};

export type DriverDoc = { doc_type: DocType; status: "pending" | "verified" | "rejected"; expires_on: string };

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function checkDriverEligibility(
  driver: { approval: "pending" | "approved" | "suspended"; hasActiveVehicle: boolean; docs: DriverDoc[] },
  today: Date,
): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  const day = isoDay(today);
  if (driver.approval === "pending") problems.push("Your driver account is waiting for operator approval.");
  if (driver.approval === "suspended") problems.push("Your driver account is suspended. Contact the operator.");
  if (!driver.hasActiveVehicle) problems.push("No active vehicle on your account.");
  for (const t of DOC_TYPES) {
    const mine = driver.docs.filter((d) => d.doc_type === t);
    const good = mine.some((d) => d.status === "verified" && d.expires_on >= day);
    if (good) continue;
    if (mine.length === 0) problems.push(`${DOC_LABELS[t]}: not uploaded.`);
    else if (mine.some((d) => d.status === "pending" && d.expires_on >= day)) problems.push(`${DOC_LABELS[t]}: waiting to be verified.`);
    else if (mine.some((d) => d.expires_on < day)) problems.push(`${DOC_LABELS[t]}: expired.`);
    else problems.push(`${DOC_LABELS[t]}: rejected. Upload a new one.`);
  }
  return { ok: problems.length === 0, problems };
}

export const EXPIRY_ALERT_DAYS = [30, 7, 1];

export function daysUntil(expiresOn: string, today: Date): number {
  const a = Date.parse(expiresOn + "T00:00:00Z");
  const b = Date.parse(isoDay(today) + "T00:00:00Z");
  return Math.round((a - b) / 86_400_000);
}

/** Which alert (30, 7 or 1 days) is due now and has not been sent yet. */
export function expiryAlertDue(expiresOn: string, today: Date, alreadySent: number[]): number | null {
  const left = daysUntil(expiresOn, today);
  if (left < 0) return null;
  const due = EXPIRY_ALERT_DAYS.filter((d) => left <= d && !alreadySent.includes(d));
  if (due.length === 0) return null;
  return Math.min(...due);
}
