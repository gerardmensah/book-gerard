"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatPence, miles, mins, when } from "@/lib/format";
import type { Quote } from "@/lib/services/bookings";
import { MapView, type MapMarker } from "./MapView";
import { PayStep } from "./PayStep";
import { PlaceInput, type PlaceValue } from "./PlaceInput";
import { api, useLive } from "./useLive";

type Status = { status: "available" | "busy" | "offline"; drivers: { lat: number; lng: number; status: string }[]; live: boolean; mode: string };
type AddonOpt = { code: string; name: string; description: string; price_pence: number };
type Draft = { pickup: PlaceValue | null; dropoff: PlaceValue | null; extraStop: PlaceValue | null; later: boolean; at: string; passengers: number; luggage: number; notes: string; addons: string[] };

const DRAFT_KEY = "bg_booking_draft";
const STATUS_TEXT = { available: "Available now", busy: "Busy on a trip", offline: "Offline" } as const;
const STATUS_DOT = { available: "bg-success", busy: "bg-accent", offline: "bg-muted" } as const;

function defaultLater(): string {
  const d = new Date(Date.now() + 2 * 3600_000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function BookingForm({ signedIn, mode, driverName, addons, saved, stripeKey, cards, profile, onAccountAllowed, initialStatus }: {
  signedIn: boolean;
  mode: "customer" | "business";
  driverName: string;
  addons: AddonOpt[];
  saved: { label: string; address: string; lat: number; lng: number }[];
  stripeKey: string;
  cards: { id: string; brand: string; last4: string; exp: string }[];
  profile: { name: string; phone: string; email: string };
  onAccountAllowed?: boolean;
  initialStatus: Status;
}) {
  const router = useRouter();
  const { data: live } = useLive<Status>("/api/public/status", 5000, initialStatus, ["driver_locations", "drivers"]);
  const st = live ?? initialStatus;
  const [d, setD] = useState<Draft>({ pickup: null, dropoff: null, extraStop: null, later: false, at: defaultLater(), passengers: 1, luggage: 0, notes: "", addons: [] });
  const [guest, setGuest] = useState({ name: mode === "business" ? "" : profile.name, phone: mode === "business" ? "" : profile.phone, email: "" });
  const [payBy, setPayBy] = useState<"card" | "account">(mode === "business" && onAccountAllowed ? "account" : "card");
  const [cardId, setCardId] = useState<string>(cards[0]?.id ?? "");
  const [fetchedQuote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pay, setPay] = useState<{ id: string; clientSecret: string } | null>(null);
  const set = (patch: Partial<Draft>) => setD((cur) => ({ ...cur, ...patch }));

  // Keep the draft through sign-in.
  const restored = useRef(false);
  useEffect(() => {
    const t = setTimeout(() => {
      if (restored.current) return;
      restored.current = true;
      try {
        const raw = sessionStorage.getItem(DRAFT_KEY);
        if (raw) setD((cur) => ({ ...cur, ...(JSON.parse(raw) as Draft) }));
      } catch { /* ignore */ }
    }, 0);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (restored.current) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  }, [d]);

  const offline = st.status !== "available";
  const later = d.later || offline;
  const scheduledFor = later && d.at ? new Date(d.at).toISOString() : null;
  const wantsStop = d.addons.includes("extra_stop");

  const quoteKey = JSON.stringify([d.pickup, d.dropoff, wantsStop ? d.extraStop : null, scheduledFor, d.addons]);
  useEffect(() => {
    if (!d.pickup || !d.dropoff) return;
    let dead = false;
    const t = setTimeout(async () => {
      try {
        const q = await api<Quote>("/api/quote", { pickup: d.pickup, dropoff: d.dropoff, extraStop: wantsStop ? d.extraStop : null, scheduledFor, addons: d.addons });
        if (!dead) { setQuote(q); setQuoteError(""); }
      } catch (e) {
        if (!dead) { setQuote(null); setQuoteError(e instanceof Error ? e.message : "Could not get a price."); }
      }
    }, 200);
    return () => { dead = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteKey]);

  const quote = d.pickup && d.dropoff ? fetchedQuote : null;

  const markers = useMemo<MapMarker[]>(() => {
    const m: MapMarker[] = st.drivers.map((dr, i) => ({ id: `driver-${i}`, lat: dr.lat, lng: dr.lng, kind: "driver", label: st.mode === "single" ? driverName : undefined }));
    if (d.pickup) m.push({ id: "pickup", ...d.pickup, kind: "pickup" });
    if (d.dropoff) m.push({ id: "dropoff", ...d.dropoff, kind: "dropoff" });
    return m;
  }, [st, d.pickup, d.dropoff, driverName]);

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await api<{ id: string; clientSecret: string | null }>("/api/bookings", {
        pickup: d.pickup, dropoff: d.dropoff, extraStop: wantsStop ? d.extraStop : null, scheduledFor, addons: d.addons,
        passengers: d.passengers, luggage: d.luggage, notes: d.notes,
        passengerName: guest.name, passengerPhone: guest.phone, passengerEmail: guest.email,
        paymentMethod: payBy, cardId: payBy === "card" && cardId ? cardId : null,
      });
      sessionStorage.removeItem(DRAFT_KEY);
      if (res.clientSecret && stripeKey) setPay({ id: res.id, clientSecret: res.clientSecret });
      else router.push(`/booking/${res.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not make the booking.");
    } finally {
      setBusy(false);
    }
  };

  if (pay) {
    return (
      <div className="card mx-auto max-w-md">
        <h2 className="h2 mb-2">Card details</h2>
        <PayStep
          publishableKey={stripeKey}
          clientSecret={pay.clientSecret}
          returnUrl={`${window.location.origin}/booking/${pay.id}`}
          holdLabel={quote ? formatPence(Math.round(quote.totalPence * 1.25)) : "the fare"}
          onDone={async () => {
            await api(`/api/bookings/${pay.id}`, { action: "confirm-payment" }).catch(() => {});
            router.push(`/booking/${pay.id}`);
          }}
        />
      </div>
    );
  }

  const ready = !!(d.pickup && d.dropoff && quote && guest.name.trim().length >= 2 && (!wantsStop || d.extraStop));
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="relative order-1 lg:order-none">
        <MapView markers={markers} route={quote?.geometry} className="h-[38vh] min-h-64 w-full rounded-2xl border border-line lg:sticky lg:top-4 lg:h-[calc(100vh-9rem)]" />
        <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-semibold shadow" data-testid="driver-status" data-status={st.status}>
          <span className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT[st.status]}`} />
          {st.mode === "single" ? `${driverName}: ` : ""}{STATUS_TEXT[st.status]}
        </div>
      </div>

      <div className="space-y-3">
        <div className="card space-y-3">
          <PlaceInput id="pickup" label="Pickup" value={d.pickup} onChange={(p) => set({ pickup: p })} allowLocate saved={saved} />
          <PlaceInput id="dropoff" label="Drop-off" value={d.dropoff} onChange={(p) => set({ dropoff: p })} saved={saved} />
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="When">
            <button type="button" disabled={offline} onClick={() => set({ later: false })} className={!later ? "btn-navy" : "btn-ghost"} data-testid="ride-now">Ride now</button>
            <button type="button" onClick={() => set({ later: true })} className={later ? "btn-navy" : "btn-ghost"} data-testid="book-ahead">Book ahead</button>
          </div>
          {offline && <p className="text-sm text-muted" data-testid="offline-note">{st.status === "busy" ? "Your driver is on a trip." : "Your driver is offline."} You can book ahead for a later time.</p>}
          {later && (
            <div>
              <label className="label" htmlFor="at">Pickup date and time</label>
              <input id="at" type="datetime-local" className="input" value={d.at} onChange={(e) => set({ at: e.target.value })} />
            </div>
          )}
        </div>

        {quote && (
          <div className="card" data-testid="quote">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-sm text-muted">Fare estimate</p>
                <p className="text-3xl font-bold text-navy" data-testid="fare">{formatPence(quote.totalPence)}</p>
              </div>
              <div className="text-right text-sm">
                <p><b>{miles(quote.distanceM)}</b> · <b>{mins(quote.durationS)}</b></p>
                {!later && quote.driver && <p className="text-muted" data-testid="driver-eta">Driver {miles(quote.driver.distanceM)} away · {mins(quote.driver.etaSeconds)} to pickup</p>}
                {later && <p className="text-muted">Pickup {when(quote.pickupTime)}</p>}
              </div>
            </div>
            <details className="mt-2 text-sm text-muted">
              <summary className="cursor-pointer">How this is worked out</summary>
              <ul className="mt-1 space-y-0.5">
                <li>Base fare {formatPence(quote.fare.base_pence)} + distance {formatPence(quote.fare.distance_pence)} + time {formatPence(quote.fare.time_pence)}</li>
                {quote.fare.night_applied && <li>Night rate +{formatPence(quote.fare.night_uplift_pence)}</li>}
                {quote.fare.minimum_adjustment_pence > 0 && <li>Minimum fare applies</li>}
                {[...quote.fare.airport_lines, ...quote.fare.addon_lines].map((l) => <li key={l.code}>{l.label} {formatPence(l.pence)}</li>)}
                <li>Waiting time and extra stops, if any, are added at the end.</li>
                {quote.approximate && <li>Demo distances are rough (no Mapbox token set).</li>}
              </ul>
            </details>
          </div>
        )}
        {quoteError && <p className="card text-sm text-danger">{quoteError}</p>}

        <div className="card space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="passengers">Passengers</label>
              <select id="passengers" className="input" value={d.passengers} onChange={(e) => set({ passengers: Number(e.target.value) })}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select>
            </div>
            <div>
              <label className="label" htmlFor="luggage">Bags</label>
              <select id="luggage" className="input" value={d.luggage} onChange={(e) => set({ luggage: Number(e.target.value) })}>{[0, 1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select>
            </div>
          </div>
          <fieldset>
            <legend className="label">Extras</legend>
            <div className="space-y-2">
              {addons.map((a) => (
                <label key={a.code} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3">
                  <input type="checkbox" className="mt-1 h-5 w-5 accent-[var(--navy)]" checked={d.addons.includes(a.code)} data-testid={`addon-${a.code}`}
                    onChange={(e) => set({ addons: e.target.checked ? [...d.addons, a.code] : d.addons.filter((c) => c !== a.code) })} />
                  <span className="flex-1"><span className="block font-medium">{a.name}</span><span className="block text-xs text-muted">{a.description}</span></span>
                  <span className="font-semibold">{formatPence(a.price_pence)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {wantsStop && <PlaceInput id="extra-stop" label="Extra stop address" value={d.extraStop} onChange={(p) => set({ extraStop: p })} />}
          <div>
            <label className="label" htmlFor="notes">Notes for the driver (optional)</label>
            <textarea id="notes" className="input" rows={2} maxLength={500} value={d.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Flight number, door colour, access needs…" />
          </div>
        </div>

        <div className="card space-y-3">
          <h2 className="h2">{mode === "business" ? "Guest details" : "Passenger"}</h2>
          <div>
            <label className="label" htmlFor="pname">{mode === "business" ? "Guest name" : "Name"}</label>
            <input id="pname" data-testid="passenger-name" className="input" value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} autoComplete="name" />
          </div>
          <div>
            <label className="label" htmlFor="pphone">{mode === "business" ? "Guest mobile (for the booking confirmation)" : "Mobile"}</label>
            <input id="pphone" data-testid="passenger-phone" className="input" type="tel" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} autoComplete="tel" />
          </div>
          {mode === "business" && (
            <div>
              <label className="label" htmlFor="pemail">Guest email (optional)</label>
              <input id="pemail" className="input" type="email" value={guest.email} onChange={(e) => setGuest({ ...guest, email: e.target.value })} />
            </div>
          )}
          {mode === "business" && onAccountAllowed && (
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Payment">
              <button type="button" className={payBy === "account" ? "btn-navy" : "btn-ghost"} onClick={() => setPayBy("account")} data-testid="pay-account">On account</button>
              <button type="button" className={payBy === "card" ? "btn-navy" : "btn-ghost"} onClick={() => setPayBy("card")} data-testid="pay-card">Pay now by card</button>
            </div>
          )}
          {payBy === "card" && signedIn && cards.length > 0 && (
            <div>
              <label className="label" htmlFor="card">Card</label>
              <select id="card" className="input" value={cardId} onChange={(e) => setCardId(e.target.value)}>
                {cards.map((c) => <option key={c.id} value={c.id}>{c.brand} •••• {c.last4} ({c.exp})</option>)}
                <option value="">Use a new card</option>
              </select>
            </div>
          )}
          {error && <p className="rounded-xl bg-danger/10 p-3 text-sm text-danger" role="alert" data-testid="booking-error">{error}</p>}
          {signedIn ? (
            <button className="btn-primary w-full text-lg" disabled={!ready || busy} onClick={submit} data-testid="request-ride">
              {busy ? "Requesting…" : later ? `Book for ${d.at ? when(new Date(d.at)) : "later"}` : "Request ride now"}
              {quote && !busy ? ` · ${formatPence(quote.totalPence)}` : ""}
            </button>
          ) : (
            <Link href="/login?next=/" className="btn-primary w-full text-lg">Sign in to book</Link>
          )}
          <p className="text-xs text-muted">
            {payBy === "card" ? "Your card is held now and charged when the trip ends." : "This ride goes on your monthly account invoice."}
            {!st.live && " Demo mode: this is not a real booking."}
          </p>
        </div>
      </div>
    </div>
  );
}
