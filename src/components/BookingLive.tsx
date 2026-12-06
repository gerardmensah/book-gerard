"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatPence, mins, STATUS_LABEL, when } from "@/lib/format";
import type { BookingView } from "@/lib/services/bookings";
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

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
      <MapView markers={markers} className="h-[34vh] min-h-56 w-full rounded-2xl border border-line lg:h-[calc(100vh-10rem)]" />
      <div className="space-y-3">
        <div className="card" data-testid="booking-status" data-status={b.status}>
          {b.is_demo && <span className="pill mb-2 bg-accent/30 text-accent-ink">Demo booking – not a real ride</span>}
          <p className="text-xs uppercase tracking-wide text-muted">Booking {b.reference}</p>
          <h1 className="h1 mt-1">{HEADLINE[b.status] ?? STATUS_LABEL[b.status]}</h1>
          {b.status === "requested" && secondsLeft !== null && <p className="mt-1 text-sm text-muted">Your driver has {secondsLeft}s to accept.</p>}
          {b.status === "requested" && secondsLeft === null && v.adminFallback && <p className="mt-1 text-sm text-muted">Our operator is finding you a driver. We will text you.</p>}
          {b.status === "accepted" && b.is_scheduled && <p className="mt-1 text-sm text-muted">Pickup {when(b.pickup_time)}. You can track your driver once they set off.</p>}
          {["accepted", "en_route"].includes(b.status) && v.etaSeconds !== null && !(b.status === "accepted" && b.is_scheduled) && (
            <p className="mt-1 text-lg font-semibold" data-testid="eta">About {mins(v.etaSeconds)} away</p>
          )}
          {b.status === "on_board" && v.etaSeconds !== null && <p className="mt-1 text-lg font-semibold">About {mins(v.etaSeconds)} to your drop-off</p>}
          {b.status === "arrived" && <p className="mt-1 text-sm text-muted">Look for the {c?.vehicle_colour} {c?.vehicle_make} {c?.vehicle_model}, reg <b>{c?.vehicle_registration}</b>.</p>}
          {b.status === "unfulfilled" && (
            <div className="mt-3 space-y-2">
              <p className="text-sm text-muted">Sorry. Your card has not been charged. You can book ahead for a later time.</p>
              <Link href={backHref} className="btn-primary w-full" data-testid="book-ahead-link">Book ahead instead</Link>
            </div>
          )}
          {b.status === "cancelled" && <p className="mt-1 text-sm text-muted">{b.cancel_reason || "This booking was cancelled."} Any card hold has been released.</p>}
          {msg && <p className="mt-2 text-sm text-danger" role="alert">{msg}</p>}
        </div>

        {c && (
          <div className="card" data-testid="confirmation">
            <h2 className="h2">Your booking confirmation</h2>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted">Driver</dt><dd className="font-semibold" data-testid="conf-driver">{c.driver_name}</dd>
              <dt className="text-muted">PHV driver licence</dt><dd data-testid="conf-phv">{c.driver_phv_licence}</dd>
              <dt className="text-muted">Vehicle</dt><dd>{c.vehicle_colour} {c.vehicle_make} {c.vehicle_model}</dd>
              <dt className="text-muted">Registration</dt><dd className="font-semibold" data-testid="conf-reg">{c.vehicle_registration}</dd>
              <dt className="text-muted">Pickup time</dt><dd>{when(String(c.pickup_time))}</dd>
              <dt className="text-muted">{b.final_fare_pence ? "Fare quoted" : "Fare estimate"}</dt><dd>{formatPence(Number(c.fare_pence))}</dd>
              <dt className="text-muted">Operator</dt><dd data-testid="conf-operator">{c.operator_name}</dd>
              <dt className="text-muted">TfL operator licence</dt><dd data-testid="conf-oplic">{c.tfl_operator_licence || "Pending (demo)"}</dd>
            </dl>
          </div>
        )}

        <div className="card text-sm">
          <p><span className="text-muted">From</span> {b.pickup_address}</p>
          {b.extra_stop_address && <p className="mt-1"><span className="text-muted">Via</span> {b.extra_stop_address}</p>}
          <p className="mt-1"><span className="text-muted">To</span> {b.dropoff_address}</p>
          <p className="mt-1"><span className="text-muted">Passenger</span> {b.passenger_name} · {b.passengers} pax · {b.luggage} bags</p>
          {!c && <p className="mt-1"><span className="text-muted">Fare estimate</span> <b>{formatPence(b.fare_quote_pence)}</b></p>}
        </div>

        {b.status === "completed" && (
          <>
            <div className="card" data-testid="receipt-card">
              <h2 className="h2">Receipt</h2>
              <p className="mt-1 text-3xl font-bold text-navy" data-testid="final-fare">{formatPence(b.final_fare_pence ?? b.fare_quote_pence)}</p>
              <p className="text-sm text-muted" data-testid="payment-status" data-status={v.payment?.status}>
                {v.payment?.provider === "account" ? "Charged to your business account." : v.payment?.status === "captured" ? "Paid by card. A receipt has been emailed to you." : "Payment pending."}
              </p>
              <Link href={`/receipt/${id}`} className="btn-ghost btn-sm mt-3">View receipt</Link>
            </div>
            <div className="card">
              <h2 className="h2">{rated ? "Thanks for your rating" : "Rate your trip"}</h2>
              <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Stars">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} data-testid={`star-${n}`} onClick={() => { setStars(n); setRated(false); }}
                    className={`cursor-pointer text-4xl leading-none ${n <= stars ? "text-accent" : "text-line"}`}>★</button>
                ))}
              </div>
              {!rated && (
                <>
                  <textarea className="input mt-2" rows={2} placeholder="Anything to add? (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
                  <button className="btn-navy mt-2 w-full" disabled={!stars || busy} data-testid="submit-rating" onClick={() => act({ action: "rate", stars, comment }, () => setRated(true))}>Send rating</button>
                </>
              )}
            </div>
          </>
        )}

        <div className="flex flex-wrap gap-2">
          {cancellable && (
            <button className="btn-ghost btn-sm text-danger" disabled={busy} data-testid="cancel-booking" onClick={() => confirm("Cancel this booking?") && act({ action: "cancel", reason: "Cancelled by customer" })}>Cancel booking</button>
          )}
          <Link href={`/help?booking=${id}`} className="btn-ghost btn-sm">Report a problem</Link>
          {live && <Link href={`/help?booking=${id}&kind=lost_property`} className="btn-ghost btn-sm">Lost property</Link>}
          <Link href={backHref} className="btn-ghost btn-sm">Back</Link>
        </div>
      </div>
    </div>
  );
}
