"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatPence, mins, STATUS_LABEL, when } from "@/lib/format";
import type { BookingView } from "@/lib/services/bookings";
import { Icon } from "./icons";
import { MapView, type MapMarker } from "./MapView";
import { api, useLive } from "./useLive";

const HEADLINE: Record<string, string> = {
  pending_payment: "Waiting for card authorisation",
  requested: "Asking your driver…",
  scheduled: "Booked. We will assign your driver before pickup.",
  accepted: "Booking confirmed",
  en_route: "Your driver is on the way",
  arrived: "Your driver is here",
  on_board: "Enjoy your trip",
  completed: "Trip complete",
  cancelled: "Booking cancelled",
  unfulfilled: "No driver available right now",
};

export function BookingLive({ id, initial, canCancelRoles, backHref }: { id: string; initial: BookingView; canCancelRoles: boolean; backHref: string }) {
  const { data, refresh } = useLive<BookingView>(`/api/bookings/${id}`, 4000, initial, ["bookings", "driver_locations"]);
  const v = data ?? initial;
  const b = v.booking;
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [stars, setStars] = useState(v.rating?.stars ?? 0);
  const [comment, setComment] = useState(v.rating?.comment ?? "");
  const [rated, setRated] = useState(!!v.rating);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Back from the bank's 3-D Secure page, or a slow webhook: ask the server to check the card.
  const confirmed = useRef(false);
  useEffect(() => {
    if (b.status === "pending_payment" && !confirmed.current) {
      confirmed.current = true;
      api(`/api/bookings/${id}`, { action: "confirm-payment" }).then(refresh).catch((e) => setMsg(e.message));
    }
  }, [b.status, id, refresh]);

  const markers = useMemo<MapMarker[]>(() => {
    const m: MapMarker[] = [
      { id: "pickup", lat: b.pickup_lat, lng: b.pickup_lng, kind: "pickup" },
      { id: "dropoff", lat: b.dropoff_lat, lng: b.dropoff_lng, kind: "dropoff" },
    ];
    if (v.location && ["accepted", "en_route", "arrived", "on_board"].includes(b.status)) m.push({ id: "driver", lat: v.location.lat, lng: v.location.lng, kind: "driver", label: v.driver?.display_name });
    return m;
  }, [b, v.location, v.driver]);

  const act = async (body: object, done?: () => void) => {
    setBusy(true);
    setMsg("");
    try {
      await api(`/api/bookings/${id}`, body);
      done?.();
      await refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  };

  const secondsLeft = v.offerExpiresAt ? Math.max(0, Math.round((new Date(v.offerExpiresAt).getTime() - now) / 1000)) : null;
  const c = b.confirmation as Record<string, string | number> | null;
  const live = ["accepted", "en_route", "arrived", "on_board"].includes(b.status);
  const cancellable = canCancelRoles && ["pending_payment", "requested", "scheduled", "accepted", "en_route", "arrived"].includes(b.status);

  const stepIdx = ["accepted", "en_route", "arrived", "on_board", "completed"].indexOf(b.status);
  const searching = b.status === "requested" || b.status === "pending_payment";
  const ended = b.status === "cancelled" || b.status === "unfulfilled";
  const etaLine =
    ["accepted", "en_route"].includes(b.status) && v.etaSeconds !== null && !(b.status === "accepted" && b.is_scheduled) ? { big: mins(v.etaSeconds), small: "away" }
    : b.status === "on_board" && v.etaSeconds !== null ? { big: mins(v.etaSeconds), small: "to your drop-off" }
    : null;

  return (
    <div className="lg:grid lg:grid-cols-[440px_minmax(0,1fr)] lg:gap-5 lg:pt-5">
      <div className="map-lift relative -mx-4 lg:order-2 lg:mx-0">
        <MapView markers={markers} padBottom={24} className="h-[38vh] min-h-64 w-full lg:sticky lg:top-[4.75rem] lg:h-[calc(100vh-6.5rem)] lg:rounded-3xl lg:border lg:border-line/70 lg:shadow-soft" />
      </div>
      <div className="relative z-10 -mt-7 space-y-3 lg:order-1 lg:mt-0">
        <div className={`animate-rise rounded-[1.75rem] ${ended ? "card" : "panel"}`} data-testid="booking-status" data-status={b.status}>
          {b.is_demo && <span className="pill mb-3 bg-accent text-accent-ink">Demo booking – not a real ride</span>}
          <p className={`whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.14em] ${ended ? "text-muted" : "text-white/60"}`}>Booking {b.reference}</p>

          <div className="mt-3 flex items-center gap-4">
            {searching && (
              <span className="relative grid h-14 w-14 shrink-0 place-items-center" aria-hidden="true">
                <span className="absolute h-10 w-10 animate-radar rounded-full bg-accent-soft" />
                <span className="absolute h-10 w-10 animate-radar rounded-full bg-accent-soft [animation-delay:0.7s]" />
                <span className="relative grid h-11 w-11 place-items-center rounded-full bg-accent text-accent-ink"><Icon name="car" size={22} /></span>
              </span>
            )}
            <div className="min-w-0">
              <h1 className={`text-[1.7rem] font-bold leading-tight tracking-tight ${ended ? "text-navy" : "text-white"}`}>{HEADLINE[b.status] ?? STATUS_LABEL[b.status]}</h1>
              {etaLine && (
                <p className="mt-1 text-white/85" data-testid="eta"><span className="num text-2xl font-bold text-accent-soft">{etaLine.big}</span> <span className="text-sm">{etaLine.small}</span></p>
              )}
            </div>
          </div>

          {b.status === "requested" && secondsLeft !== null && <p className="mt-3 text-sm text-white/75">Your driver has <span className="num font-semibold text-white">{secondsLeft}s</span> to accept.</p>}
          {b.status === "requested" && secondsLeft === null && v.adminFallback && <p className="mt-3 text-sm text-white/75">Our operator is finding you a driver. We will text you.</p>}
          {b.status === "accepted" && b.is_scheduled && <p className="mt-3 text-sm text-white/75">Pickup {when(b.pickup_time)}. You can track your driver once they set off.</p>}
          {b.status === "arrived" && <p className="mt-3 text-sm text-white/85">Look for the {c?.vehicle_colour} {c?.vehicle_make} {c?.vehicle_model}, reg <b>{c?.vehicle_registration}</b>.</p>}
          {b.status === "unfulfilled" && (
            <div className="mt-3 space-y-3">
              <p className="text-sm text-muted">Sorry. Your card has not been charged. You can book ahead for a later time.</p>
              <Link href={backHref} className="btn-primary w-full" data-testid="book-ahead-link">Book ahead instead <Icon name="arrow" /></Link>
            </div>
          )}
          {b.status === "cancelled" && <p className="mt-2 text-sm text-muted">{b.cancel_reason || "This booking was cancelled."} Any card hold has been released.</p>}
          {msg && <p className={`mt-3 rounded-xl p-2.5 text-sm ${ended ? "bg-danger/10 text-danger" : "bg-white/15 text-white"}`} role="alert">{msg}</p>}

          {stepIdx >= 0 && (
            <ol className="mt-5 flex gap-1.5" aria-label="Trip progress">
              {["Confirmed", "On the way", "Arrived", "On board", "Done"].map((name, i) => (
                <li key={name} className="flex-1">
                  <span className={`block h-1.5 rounded-full transition-colors duration-500 ${i <= stepIdx ? "bg-accent-soft" : "bg-white/20"}`} />
                  <span className={`mt-1.5 block text-[10px] font-semibold ${i === stepIdx ? "text-white" : "text-white/45"}`}>{name}</span>
                </li>
              ))}
            </ol>
          )}
        </div>

        {c && (
          <div className="card animate-rise" data-testid="confirmation">
            <h2 className="sr-only">Your booking confirmation</h2>
            <div className="flex items-center gap-3">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-navy text-xl font-bold text-white">{String(c.driver_name).trim().charAt(0).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <p className="eyebrow">Your driver</p>
                <p className="truncate text-xl font-bold tracking-tight text-navy" data-testid="conf-driver">{c.driver_name}</p>
                <p className="truncate text-sm text-muted">{c.vehicle_colour} {c.vehicle_make} {c.vehicle_model}</p>
              </div>
              <span className="plate" data-testid="conf-reg">{c.vehicle_registration}</span>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line/70 pt-4 text-sm">
              <div><dt className="eyebrow">Pickup time</dt><dd className="mt-0.5 font-semibold text-ink">{when(String(c.pickup_time))}</dd></div>
              <div><dt className="eyebrow">{b.final_fare_pence ? "Fare quoted" : "Fare estimate"}</dt><dd className="num mt-0.5 font-semibold text-ink">{formatPence(Number(c.fare_pence))}</dd></div>
              <div><dt className="eyebrow">PHV driver licence</dt><dd className="mt-0.5 text-ink" data-testid="conf-phv">{c.driver_phv_licence}</dd></div>
              <div><dt className="eyebrow">Operator</dt><dd className="mt-0.5 text-ink" data-testid="conf-operator">{c.operator_name}</dd></div>
              <div className="col-span-2"><dt className="eyebrow">TfL operator licence</dt><dd className="mt-0.5 text-ink" data-testid="conf-oplic">{c.tfl_operator_licence || "Pending (demo)"}</dd></div>
            </dl>
          </div>
        )}

        <div className="card">
          <div className="grid grid-cols-[auto_1fr] gap-x-3">
            <div className="flex flex-col items-center pt-1.5" aria-hidden="true">
              <span className="h-3 w-3 rounded-full bg-success ring-4 ring-success/20" />
              <span className="my-1 w-0.5 flex-1 rounded bg-line" />
              <span className="h-3 w-3 rounded-[4px] bg-navy ring-4 ring-navy/15" />
            </div>
            <div className="space-y-3 text-sm">
              <p><span className="eyebrow block">From</span>{b.pickup_address}</p>
              {b.extra_stop_address && <p><span className="eyebrow block">Via</span>{b.extra_stop_address}</p>}
              <p><span className="eyebrow block">To</span>{b.dropoff_address}</p>
            </div>
          </div>
          <p className="mt-4 flex flex-wrap items-center gap-2 border-t border-line/70 pt-3 text-xs font-semibold text-navy">
            <span className="pill bg-mist"><Icon name="user" size={13} /> {b.passenger_name}</span>
            <span className="pill bg-mist"><Icon name="users" size={13} /> {b.passengers} pax</span>
            <span className="pill bg-mist"><Icon name="bag" size={13} /> {b.luggage} bags</span>
            {!c && <span className="pill bg-accent/25">Fare estimate {formatPence(b.fare_quote_pence)}</span>}
          </p>
        </div>

        {b.status === "completed" && (
          <>
            <div className="card animate-rise" data-testid="receipt-card">
              <div className="flex items-start justify-between">
                <div>
                  <p className="eyebrow">Receipt</p>
                  <p className="num mt-1 text-4xl font-bold text-navy" data-testid="final-fare">{formatPence(b.final_fare_pence ?? b.fare_quote_pence)}</p>
                </div>
                <span className="grid h-11 w-11 place-items-center rounded-full bg-success/15 text-success"><Icon name="check" size={22} /></span>
              </div>
              <p className="mt-1 text-sm text-muted" data-testid="payment-status" data-status={v.payment?.status}>
                {v.payment?.provider === "account" ? "Charged to your business account." : v.payment?.status === "captured" ? "Paid by card. A receipt has been emailed to you." : "Payment pending."}
              </p>
              <Link href={`/receipt/${id}`} className="btn-ghost btn-sm mt-3">View receipt</Link>
            </div>
            <div className="card animate-rise text-center">
              <h2 className="h2">{rated ? "Thanks for your rating" : "How was your trip?"}</h2>
              <div className="mt-3 flex justify-center gap-1.5" role="radiogroup" aria-label="Stars">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} data-testid={`star-${n}`} onClick={() => { setStars(n); setRated(false); }}
                    className={`cursor-pointer transition active:scale-90 ${n <= stars ? "text-accent" : "text-line hover:text-accent/50"}`}>
                    <Icon name="star" size={40} fill="currentColor" strokeWidth={0} />
                  </button>
                ))}
              </div>
              {!rated && (
                <>
                  <textarea className="input mt-3" rows={2} placeholder="Anything to add? (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
                  <button className="btn-navy mt-2 w-full" disabled={!stars || busy} data-testid="submit-rating" onClick={() => act({ action: "rate", stars, comment }, () => setRated(true))}>Send rating</button>
                </>
              )}
            </div>
          </>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          {cancellable && (
            <button className="btn-ghost btn-sm text-danger" disabled={busy} data-testid="cancel-booking" onClick={() => confirm("Cancel this booking?") && act({ action: "cancel", reason: "Cancelled by customer" })}>Cancel booking</button>
          )}
          <Link href={`/help?booking=${id}`} className="btn-ghost btn-sm">Report a problem</Link>
          {live && <Link href={`/help?booking=${id}&kind=lost_property`} className="btn-ghost btn-sm">Lost property</Link>}
          <Link href={backHref} className="btn-ghost btn-sm">{b.status === "completed" || ended ? "Book another ride" : "Back"}</Link>
        </div>
      </div>
    </div>
  );
}
