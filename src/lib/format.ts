// Small display helpers that are safe on both server and client.
export { formatPence } from "./fare";

export function miles(m: number): string {
  const mi = m / 1609.344;
  return `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`;
}

export function mins(s: number): string {
  const m = Math.max(1, Math.round(s / 60));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function when(iso: string | Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

export function day(iso: string | Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}

export const STATUS_LABEL: Record<string, string> = {
  pending_payment: "Awaiting payment",
  requested: "Finding driver",
  scheduled: "Scheduled",
  accepted: "Confirmed",
  en_route: "Driver on the way",
  arrived: "Driver here",
  on_board: "On trip",
  completed: "Completed",
  cancelled: "Cancelled",
  unfulfilled: "No driver available",
};

export function statusTone(status: string): string {
  if (["completed", "accepted", "available", "verified", "approved", "resolved", "paid", "captured"].includes(status)) return "bg-success/15 text-success";
  if (["cancelled", "unfulfilled", "suspended", "rejected", "failed", "offline", "void"].includes(status)) return "bg-danger/10 text-danger";
  if (["en_route", "arrived", "on_board", "busy", "investigating"].includes(status)) return "bg-accent/25 text-accent-ink";
  return "bg-navy/10 text-navy";
}
