"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatPence, miles, mins, when } from "@/lib/format";
import type { Quote } from "@/lib/services/bookings";
import { Icon } from "./icons";
import { MapView, type MapMarker } from "./MapView";
import { PayStep } from "./PayStep";
import { PlaceInput, type PlaceValue } from "./PlaceInput";
import { api, useLive } from "./useLive";

type Status = { status: "available" | "busy" | "offline"; drivers: { lat: number; lng: number; status: string }[]; live: boolean; mode: string };
type AddonOpt = { code: string; name: string; description: string; price_pence: number };
type Draft = { pickup: PlaceValue | null; dropoff: PlaceValue | null; extraStop: PlaceValue | null; later: boolean; at: string; passengers: number; luggage: number; notes: string; addons: string[] };

const DRAFT_KEY = "bg_booking_draft";
const STATUS_TEXT = { available: "Available now", busy: "Busy on a trip", offline: "Offline" } as const;
const STATUS_DOT = { available: "bg-success", busy: "bg-[#c58a2b]", offline: "bg-muted" } as const;

function defaultLater(): string {
  const d = new Date(Date.now() + 2 * 3600_000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function BookingForm({ signedIn, mode, driverName, community, priceBeat, addons, saved, stripeKey, cards, profile, onAccountAllowed, initialStatus }: {
  signedIn: boolean;
  mode: "customer" | "business";
  driverName: string;
  community?: string;
  priceBeat?: { pct: number; reader: boolean } | null;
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
  const [d, setD] = useState<Draft>({ pickup: null, dropoff: null, extraStop: null, later: mode === "customer", at: defaultLater(), passengers: 1, luggage: 0, notes: "", addons: [] });
  const [guest, setGuest] = useState({ name: mode === "business" ? "" : profile.name, phone: mode === "business" ? "" : profile.phone, email: "" });
  const [payBy, setPayBy] = useState<"card" | "account">(mode === "business" && onAccountAllowed ? "account" : "card");
  const [cardId, setCardId] = useState<string>(cards[0]?.id ?? "");
  const [fetchedQuote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pay, setPay] = useState<{ id: string; clientSecret: string } | null>(null);
  const [editGuest, setEditGuest] = useState(false);
  const [match, setMatch] = useState<{ id: string; competitorPence: number } | null>(null);
  const [matchBusy, setMatchBusy] = useState(false);
  const [matchError, setMatchError] = useState("");
  const [typed, setTyped] = useState("");
  const [readNote, setReadNote] = useState("");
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

  const quoteKey = JSON.stringify([d.pickup, d.dropoff, wantsStop ? d.extraStop : null, scheduledFor, d.addons, match?.id]);
  useEffect(() => {
    if (!d.pickup || !d.dropoff) return;
    let dead = false;
    const t = setTimeout(async () => {
      try {
        const q = await api<Quote>("/api/quote", { pickup: d.pickup, dropoff: d.dropoff, extraStop: wantsStop ? d.extraStop : null, scheduledFor, addons: d.addons, priceMatchId: match?.id ?? null });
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

  // Price beat: send a screenshot (shrunk in the browser first) or a typed price.
  const sendMatch = async (body: unknown) => {
    setMatchBusy(true);
    setMatchError("");
    try {
      const res = await api<{ id: string; competitorPence: number; pickup: Draft["pickup"]; dropoff: Draft["dropoff"] }>("/api/price-match", body);
      setMatch({ id: res.id, competitorPence: res.competitorPence });
      setTyped("");
      setD((cur) => ({ ...cur, pickup: cur.pickup ?? res.pickup, dropoff: cur.dropoff ?? res.dropoff }));
    } catch (e) {
      setMatchError(e instanceof Error ? e.message : "Could not check that price.");
    } finally {
      setMatchBusy(false);
    }
  };
  const sendScreenshot = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 1568 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * scale);
      c.height = Math.round(bmp.height * scale);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      if (priceBeat?.reader) return await sendMatch({ image: c.toDataURL("image/jpeg", 0.85).split(",")[1], mediaType: "image/jpeg" });
      // No reading service set up: read the price on this phone, then let the person confirm it.
      setMatchBusy(true);
      setMatchError("");
      setReadNote("");
      try {
        const { readPriceFromImage } = await import("@/lib/ocr");
        const pence = await readPriceFromImage(c);
        if (pence === null) return setMatchError("We could not find a price in that picture. Try a clearer screenshot, or type the price in.");
        setTyped((pence / 100).toFixed(2));
        setReadNote(`We read ${formatPence(pence)} from your screenshot. Is that right? Change it if not, then tap Check.`);
      } finally {
        setMatchBusy(false);
      }
    } catch {
      setMatchError("We could not open that picture. Try another one, or type the price in.");
    }
  };
  const sendTyped = () => {
    const pounds = Number(typed.replace(/[£,\s]/g, ""));
    if (!Number.isFinite(pounds) || pounds <= 0) return setMatchError("Type the price in pounds, like 23.50.");
    void sendMatch({ pricePence: Math.round(pounds * 100) });
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await api<{ id: string; clientSecret: string | null }>("/api/bookings", {
        pickup: d.pickup, dropoff: d.dropoff, extraStop: wantsStop ? d.extraStop : null, scheduledFor, addons: d.addons, priceMatchId: match?.id ?? null,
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
      <div className="card mx-auto mt-4 max-w-md animate-rise">
        <p className="eyebrow">Last step</p>
        <h2 className="h1 mb-3">Card details</h2>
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

  const free = st.drivers.filter((x) => x.status === "available").length;
  const ready = !!(d.pickup && d.dropoff && quote && guest.name.trim().length >= 2 && (!wantsStop || d.extraStop));
  const pricing = !!(d.pickup && d.dropoff) && !quote && !quoteError;
  const toggleAddon = (code: string, on: boolean) => set({ addons: on ? [...d.addons, code] : d.addons.filter((c) => c !== code) });
  const knownGuest = mode === "customer" && profile.name.trim().length >= 2 && !editGuest;
  return (
    <div className="lg:grid lg:grid-cols-[440px_minmax(0,1fr)] lg:gap-5 lg:pt-5">
      {/* Map: full width on phones, a tall panel on the right on desktop */}
      <div className="map-lift relative -mx-4 lg:order-2 lg:mx-0">
        <MapView markers={markers} route={quote?.geometry} padBottom={24} className="h-[38vh] min-h-64 w-full lg:sticky lg:top-[4.75rem] lg:h-[calc(100vh-6.5rem)] lg:rounded-3xl lg:border lg:border-line/70 lg:shadow-soft" />
        <div className="glass absolute left-4 top-4 flex items-center gap-2 rounded-full py-1.5 pl-2.5 pr-3.5 text-[13px] font-semibold text-navy shadow-soft" data-testid="driver-status" data-status={st.status}>
          <span className="relative grid h-2.5 w-2.5 place-items-center">
            {st.status === "available" && <span className="absolute h-2.5 w-2.5 animate-radar rounded-full bg-success" />}
            <span className={`relative h-2.5 w-2.5 rounded-full ${STATUS_DOT[st.status]}`} />
          </span>
          {st.mode === "single" ? `${driverName}: ${STATUS_TEXT[st.status]}` : st.status === "available" ? `${free} local driver${free === 1 ? "" : "s"} free now` : "Book ahead · local drivers"}
        </div>
      </div>

      {/* Sheet */}
      <div className="relative z-10 -mt-7 space-y-3 lg:order-1 lg:mt-0">
        <div className="card animate-rise rounded-[1.75rem] p-4">
          <h1 className="px-1 pb-3 text-[1.45rem] font-bold leading-tight tracking-tight text-navy">{mode === "business" ? "Book a ride for a guest" : "Where to?"}</h1>
          {mode === "customer" && community && <p className="-mt-2 px-1 pb-3 text-sm text-muted">Licensed drivers who live in {community}. Book ahead and a neighbour drives you.</p>}
          <div className="grid grid-cols-[auto_1fr] gap-x-3 rounded-2xl bg-mist px-3.5">
            <div className="flex flex-col items-center py-5" aria-hidden="true">
              <span className="h-3 w-3 rounded-full bg-success ring-4 ring-success/20" />
              <span className="my-1.5 w-0.5 flex-1 rounded bg-navy/15" />
              <span className="h-3 w-3 rounded-[4px] bg-navy ring-4 ring-navy/15" />
            </div>
            <div className="divide-y divide-navy/10">
              <PlaceInput bare id="pickup" label="Pickup" placeholder="Pickup: address, station, hotel…" value={d.pickup} onChange={(p) => set({ pickup: p })} allowLocate saved={saved} />
              <PlaceInput bare id="dropoff" label="Drop-off" placeholder="Where are you going?" value={d.dropoff} onChange={(p) => set({ dropoff: p })} saved={d.pickup ? saved : []} />
            </div>
          </div>

          <div className="relative mt-3 grid grid-cols-2 rounded-2xl bg-mist p-1" role="group" aria-label="When">
            <span className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-xl bg-white shadow-soft transition-transform duration-300 ease-out ${later ? "" : "translate-x-full"}`} aria-hidden="true" />
            <button type="button" aria-pressed={later} onClick={() => set({ later: true })} className={`relative z-10 flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl text-[15px] font-semibold transition ${later ? "text-navy" : "text-muted"}`} data-testid="book-ahead"><Icon name="calendar" size={17} /> Book ahead</button>
            <button type="button" disabled={offline} aria-pressed={!later} onClick={() => set({ later: false })} className={`relative z-10 flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl text-[15px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${!later ? "text-navy" : "text-muted"}`} data-testid="ride-now"><Icon name="bolt" size={17} /> Ride now</button>
          </div>
          {offline && <p className="mt-2 px-1 text-sm text-muted" data-testid="offline-note">{st.mode === "single" ? (st.status === "busy" ? "Your driver is on a trip." : "Your driver is offline.") : "No local driver is free this minute."} You can book ahead for a later time.</p>}
          {later && (
            <div className="mt-3 animate-rise">
              <label className="label" htmlFor="at">Pickup date and time</label>
              <input id="at" type="datetime-local" className="input" value={d.at} onChange={(e) => set({ at: e.target.value })} />
            </div>
          )}
        </div>

        {mode === "customer" && priceBeat && (
          <div className="card animate-rise p-4" data-testid="price-beat">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-accent/20 text-navy"><Icon name="bolt" size={20} /></span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[15px] font-bold text-navy">Seen a lower price?</h2>
                <p className="text-sm text-muted">Show us. If we can, we will beat it by {priceBeat.pct}%.</p>
              </div>
            </div>
            {!signedIn ? (
              <a href="/login" className="btn-ghost mt-3 w-full">Sign in to check a price</a>
            ) : match ? (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-mist px-3.5 py-2.5 text-sm">
                <span className="font-semibold text-ink" data-testid="price-beat-their">Their price: {formatPence(match.competitorPence)}</span>
                <button type="button" className="cursor-pointer font-semibold text-navy underline underline-offset-4" onClick={() => setMatch(null)}>Remove</button>
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                <label className={`btn-ghost w-full cursor-pointer ${matchBusy ? "pointer-events-none opacity-60" : ""}`}>
                    <Icon name="plus" size={17} /> {matchBusy ? "Reading your screenshot…" : "Send a screenshot"}
                    <input type="file" accept="image/*" className="sr-only" data-testid="price-beat-file" disabled={matchBusy} onChange={(e) => { void sendScreenshot(e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                <div className="flex gap-2">
                  <label className="sr-only" htmlFor="their-price">Their price in pounds</label>
                  <input id="their-price" inputMode="decimal" className="input flex-1" placeholder="Or type their price, like 23.50" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") sendTyped(); }} data-testid="price-beat-input" />
                  <button type="button" className="btn-ghost shrink-0" disabled={matchBusy || !typed.trim()} onClick={sendTyped} data-testid="price-beat-go">Check</button>
                </div>
              </div>
            )}
            {readNote && !match && !matchError && <p className="mt-2 text-sm font-medium text-ink" role="status" data-testid="price-beat-read">{readNote}</p>}
            {matchError && <p className="mt-2 text-sm text-danger" role="alert" data-testid="price-beat-error">{matchError}</p>}
          </div>
        )}

        {pricing && (
          <div className="panel" aria-busy="true" aria-label="Working out your fare">
            <div className="skeleton h-3 w-20 opacity-30" />
            <div className="skeleton mt-3 h-10 w-36 opacity-30" />
            <div className="skeleton mt-4 h-3 w-48 opacity-30" />
          </div>
        )}

        {quote && (
          <div className="panel animate-rise" data-testid="quote">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">Fare estimate</p>
                <p className="num mt-1 text-[2.75rem] font-bold leading-none" data-testid="fare">{formatPence(quote.totalPence)}</p>
              </div>
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10 text-accent-soft"><Icon name="car" size={26} /></span>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 text-[13px] font-semibold">
              <span className="pill bg-white/12 text-white"><Icon name="nav" size={13} /> {miles(quote.distanceM)}</span>
              <span className="pill bg-white/12 text-white"><Icon name="clock" size={13} /> {mins(quote.durationS)}</span>
              {later && <span className="pill bg-accent text-accent-ink"><Icon name="calendar" size={13} /> {when(quote.pickupTime)}</span>}
            </div>
            {!later && quote.driver && (
              <p className="mt-3 flex items-center gap-2 text-sm text-white/85" data-testid="driver-eta">
                <span className="h-2 w-2 rounded-full bg-success" />
                Driver {miles(quote.driver.distanceM)} away · {mins(quote.driver.etaSeconds)} to pickup
              </p>
            )}
            {quote.priceMatch && (
              <p className="mt-3 rounded-2xl bg-white/10 px-3.5 py-2.5 text-sm font-medium text-white" data-testid="price-beat-result" data-status={quote.priceMatch.status}>
                {quote.priceMatch.status === "beaten" && <>Price beaten. Their price {formatPence(quote.priceMatch.competitorPence)}. <span className="text-accent-soft">You save {formatPence(quote.priceMatch.competitorPence - (quote.totalPence - quote.fare.addon_lines.reduce((n, l) => n + l.pence, 0)))}.</span></>}
                {quote.priceMatch.status === "already_cheaper" && <>Good news: we are already cheaper than {formatPence(quote.priceMatch.competitorPence)}.</>}
                {quote.priceMatch.status === "cannot_beat" && <>Sorry, we cannot beat {formatPence(quote.priceMatch.competitorPence)} for this trip. This is our best price.</>}
                {quote.priceMatch.status === "expired" && <>That price check has run out. Please check the price again.</>}
              </p>
            )}
            <details className="mt-3 text-sm text-white/70">
              <summary className="cursor-pointer font-medium text-white/85 underline-offset-4 hover:underline">How this is worked out</summary>
              <ul className="mt-2 space-y-1">
                <li>Base fare {formatPence(quote.fare.base_pence)} + distance {formatPence(quote.fare.distance_pence)} + time {formatPence(quote.fare.time_pence)}</li>
                {quote.fare.night_applied && <li>Night rate +{formatPence(quote.fare.night_uplift_pence)}</li>}
                {quote.fare.minimum_adjustment_pence > 0 && <li>Minimum fare applies</li>}
                {[...quote.fare.airport_lines, ...quote.fare.addon_lines].map((l) => <li key={l.code}>{l.label} {formatPence(l.pence)}</li>)}
                {quote.priceMatch?.status === "beaten" && <li>Price beat −{formatPence(quote.priceMatch.discountPence)}</li>}
                <li>Waiting time and extra stops, if any, are added at the end.</li>
                {quote.approximate && <li>Demo distances are rough (no Mapbox token set).</li>}
              </ul>
            </details>
          </div>
        )}
        {quoteError && <p className="card border-danger/30 bg-danger/5 text-sm text-danger">{quoteError}</p>}

        <div className="card space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Stepper id="passengers" icon="users" label="Passengers" value={d.passengers} min={1} max={4} onChange={(n) => set({ passengers: n })} />
            <Stepper id="luggage" icon="bag" label="Bags" value={d.luggage} min={0} max={4} onChange={(n) => set({ luggage: n })} />
          </div>
          <fieldset>
            <legend className="label">Extras</legend>
            <div className="space-y-2">
              {addons.map((a) => {
                const on = d.addons.includes(a.code);
                return (
                  <label key={a.code} className={`relative flex cursor-pointer items-center gap-3 rounded-2xl border p-3.5 transition ${on ? "border-navy bg-navy/4" : "border-line hover:border-navy/30"}`}>
                    <input type="checkbox" className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0" checked={on} data-testid={`addon-${a.code}`} onChange={(e) => toggleAddon(a.code, e.target.checked)} />
                    <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg border-2 transition peer-focus-visible:ring-4 peer-focus-visible:ring-navy/20 ${on ? "border-navy bg-navy text-white" : "border-line text-transparent"}`}><Icon name="check" size={15} /></span>
                    <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-ink">{a.name}</span><span className="block text-xs text-muted">{a.description}</span></span>
                    <span className="num text-sm font-semibold text-navy">+{formatPence(a.price_pence)}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          {wantsStop && <PlaceInput id="extra-stop" label="Extra stop address" value={d.extraStop} onChange={(p) => set({ extraStop: p })} />}
          <div>
            <label className="label" htmlFor="notes">Notes for the driver (optional)</label>
            <textarea id="notes" className="input" rows={2} maxLength={500} value={d.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Flight number, door colour, access needs…" />
          </div>
        </div>

        <div className="card space-y-3">
          {knownGuest ? (
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-navy text-base font-bold text-white">{guest.name.trim().charAt(0).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <p className="eyebrow">Passenger</p>
                <p className="truncate text-[15px] font-semibold text-ink">{guest.name}{guest.phone ? ` · ${guest.phone}` : ""}</p>
              </div>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setEditGuest(true)}>Change</button>
            </div>
          ) : (
            <>
              <h2 className="h2">{mode === "business" ? "Guest details" : "Passenger"}</h2>
              <div>
                <label className="label" htmlFor="pname">{mode === "business" ? "Guest name" : "Name"}</label>
                <input id="pname" data-testid="passenger-name" className="input" value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} autoComplete="name" />
              </div>
              <div>
                <label className="label" htmlFor="pphone">{mode === "business" ? "Guest mobile (for the booking confirmation)" : "Mobile"}</label>
                <input id="pphone" data-testid="passenger-phone" className="input" type="tel" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} autoComplete="tel" />
              </div>
            </>
          )}
          {mode === "business" && (
            <div>
              <label className="label" htmlFor="pemail">Guest email (optional)</label>
              <input id="pemail" className="input" type="email" value={guest.email} onChange={(e) => setGuest({ ...guest, email: e.target.value })} />
            </div>
          )}
          {mode === "business" && onAccountAllowed && (
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Payment">
              <button type="button" className={payBy === "account" ? "btn-navy" : "btn-ghost"} onClick={() => setPayBy("account")} data-testid="pay-account"><Icon name="building" size={18} /> On account</button>
              <button type="button" className={payBy === "card" ? "btn-navy" : "btn-ghost"} onClick={() => setPayBy("card")} data-testid="pay-card"><Icon name="card" size={18} /> Pay by card</button>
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
          {error && <p className="rounded-2xl bg-danger/10 p-3 text-sm text-danger" role="alert" data-testid="booking-error">{error}</p>}
          {signedIn ? (
            <button className={`btn-primary btn-xl w-full justify-between px-6 ${ready ? "sticky bottom-[5.5rem] z-10 md:bottom-4" : ""}`} disabled={!ready || busy} onClick={submit} data-testid="request-ride">
              <span>{busy ? "Requesting…" : later ? `Book for ${d.at ? when(new Date(d.at)) : "later"}` : "Request ride now"}{quote && !busy ? ` · ${formatPence(quote.totalPence)}` : ""}</span>
              <Icon name="arrow" />
            </button>
          ) : (
            <Link href="/login?next=/" className="btn-primary btn-xl w-full justify-between px-6"><span>Sign in to book</span><Icon name="arrow" /></Link>
          )}
          {!ready && signedIn && !busy && <p className="text-center text-xs font-medium text-muted">{!d.pickup ? "Add a pickup to see your fare." : !d.dropoff ? "Add a drop-off to see your fare." : guest.name.trim().length < 2 ? "Add the passenger name." : wantsStop && !d.extraStop ? "Add the extra stop address." : ""}</p>}
          <p className="flex items-start gap-2 text-xs leading-relaxed text-muted">
            <Icon name="shield" size={15} className="mt-0.5 shrink-0 text-success" />
            <span>
              {payBy === "card" ? "Your card is held now and charged when the trip ends." : "This ride goes on your monthly account invoice."}
              {!st.live && " Demo mode: this is not a real booking."}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

function Stepper({ id, icon, label, value, min, max, onChange }: { id: string; icon: "users" | "bag"; label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div>
      <span className="label" id={`${id}-label`}>{label}</span>
      <div className="flex items-center justify-between rounded-2xl bg-mist p-1" role="group" aria-labelledby={`${id}-label`}>
        <button type="button" className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl bg-white text-navy shadow-soft transition active:scale-95 disabled:opacity-35" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`Fewer ${label.toLowerCase()}`}><Icon name="minus" size={16} /></button>
        <span className="num flex items-center gap-1.5 text-base font-bold text-navy" id={id} aria-live="polite"><Icon name={icon} size={16} className="text-muted" />{value}</span>
        <button type="button" className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl bg-white text-navy shadow-soft transition active:scale-95 disabled:opacity-35" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`More ${label.toLowerCase()}`}><Icon name="plus" size={16} /></button>
      </div>
    </div>
  );
}
