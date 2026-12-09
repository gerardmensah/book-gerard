"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { haversineM } from "@/lib/fare";
import { formatPence, miles, mins, when } from "@/lib/format";
import type { NavRoute } from "@/lib/maps/types";
import { Icon } from "./icons";
import { MapView, type MapMarker } from "./MapView";
import { api, useLive } from "./useLive";

type Trip = {
  id: string; reference: string; status: "accepted" | "en_route" | "arrived" | "on_board"; passenger_name: string; passenger_phone: string;
  pickup_address: string; pickup_lat: number; pickup_lng: number; dropoff_address: string; dropoff_lat: number; dropoff_lng: number;
  pickup_time: string; is_scheduled: boolean; fare_quote_pence: number; passengers: number; luggage: number; notes: string;
  addons: { name: string }[]; arrived_at: string | null; payment_method: string;
};
type Offer = {
  id: string; expires_at: string; booking_id: string; reference: string; pickup_address: string; dropoff_address: string; fare_quote_pence: number;
  pickup_time: string; is_scheduled: boolean; passengers: number; luggage: number; notes: string; distance_m: number; duration_s: number;
};
type State = {
  driver: { id: string; display_name: string; status: "offline" | "available" | "busy"; approval: string };
  vehicle: { make: string; model: string; colour: string; registration: string } | null;
  offer: Offer | null; active: Trip | null; upcoming: Trip[]; eligibility: { ok: boolean; problems: string[] }; now: string;
};
type Gps = { lat: number; lng: number; heading: number | null };

// Each stage of a job: what the driver is doing now, and the one button that moves it on.
const STAGE = {
  accepted: { n: 0, title: "Job accepted", hint: "Tap the button when you set off. Your passenger will see you coming.", step: "en_route", label: "Start driving to pickup", to: "pickup" },
  en_route: { n: 1, title: "Driving to pickup", hint: "Follow the route. Tap when you are outside.", step: "arrived", label: "I have arrived", to: "pickup" },
  arrived: { n: 2, title: "Waiting for passenger", hint: "Your passenger has been told you are here.", step: "on_board", label: "Passenger on board", to: "pickup" },
  on_board: { n: 3, title: "On the trip", hint: "Follow the route to the drop-off.", step: "complete", label: "End trip", to: "dropoff" },
} as const;
const STAGE_NAMES = ["Accepted", "To pickup", "Arrived", "On trip"];

function navLinks(lat: number, lng: number) {
  const ll = `${lat},${lng}`;
  return [
    ["Google Maps", `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=driving`],
    ["Waze", `https://waze.com/ul?ll=${ll}&navigate=yes`],
    ["Apple Maps", `https://maps.apple.com/?daddr=${ll}&dirflg=d`],
  ];
}

const TURN: Record<string, number> = { left: -90, right: 90, "slight left": -45, "slight right": 45, "sharp left": -135, "sharp right": 135, uturn: 180, straight: 0 };

/** Distance in metres from a point to the nearest part of a route line. */
function offRouteM(p: { lat: number; lng: number }, line: [number, number][]): number {
  let best = Infinity;
  const kx = 111_320 * Math.cos((p.lat * Math.PI) / 180);
  const ky = 110_540;
  for (let i = 1; i < line.length; i++) {
    const ax = (line[i - 1][0] - p.lng) * kx, ay = (line[i - 1][1] - p.lat) * ky;
    const bx = (line[i][0] - p.lng) * kx, by = (line[i][1] - p.lat) * ky;
    const dx = bx - ax, dy = by - ay;
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/**
 * In-app directions. Fetches a route from the driver's position to the target, tracks the next turn,
 * re-routes when the driver leaves the route, and can read instructions aloud.
 */
function useNavigation(gps: Gps | null, target: { lat: number; lng: number } | null, voice: boolean) {
  const [nav, setNav] = useState<{ key: string; route: NavRoute; at: number } | null>(null);
  const loading = useRef(false);
  const strikes = useRef(0);
  const key = target ? `${target.lat.toFixed(5)},${target.lng.toFixed(5)}` : "";

  useEffect(() => {
    if (!gps || !target || loading.current) return;
    const current = nav && nav.key === key ? nav : null;
    let need = !current;
    if (current) {
      const off = offRouteM(gps, current.route.geometry);
      strikes.current = off > 70 ? strikes.current + 1 : 0;
      if (strikes.current >= 2 && Date.now() - current.at > 8000) need = true; // left the route: re-route
      if (Date.now() - current.at > 120_000) need = true; // refresh for traffic
    }
    if (!need) return;
    loading.current = true;
    api<NavRoute>("/api/driver", { action: "navigate", from: { lat: gps.lat, lng: gps.lng }, to: target })
      .then((route) => { strikes.current = 0; setNav({ key, route, at: Date.now() }); })
      .catch(() => {})
      .finally(() => { loading.current = false; });
  }, [gps, target, key, nav]);

  const route = nav && nav.key === key ? nav.route : null;
  // Where each instruction sits along the route line.
  const stepAt = useMemo(() => {
    if (!route) return [] as number[];
    const g = route.geometry;
    let from = 0;
    return route.steps.map((st) => {
      let best = from, bestD = Infinity;
      for (let i = from; i < g.length; i++) {
        const d = Math.hypot((g[i][0] - st.at[0]) * 69_000, (g[i][1] - st.at[1]) * 111_000);
        if (d < bestD) { bestD = d; best = i; }
      }
      from = best;
      return best;
    });
  }, [route]);

  // The next turn is the first instruction that is still ahead of the car.
  let nextIdx = -1;
  if (route && gps) {
    const g = route.geometry;
    let here = 0, hereD = Infinity;
    for (let i = 0; i < g.length; i++) {
      const d = Math.hypot((g[i][0] - gps.lng) * 69_000, (g[i][1] - gps.lat) * 111_000);
      if (d < hereD) { hereD = d; here = i; }
    }
    nextIdx = route.steps.findIndex((_, i) => i > 0 && stepAt[i] > here);
    if (nextIdx === -1) nextIdx = route.steps.length - 1;
  }
  const steps = route?.steps ?? [];
  const next = nextIdx >= 0 ? steps[nextIdx] : null;
  const toNextM = gps && next ? Math.round(haversineM(gps, { lat: next.at[1], lng: next.at[0] })) : null;
  const after = nextIdx >= 0 ? steps.slice(nextIdx) : [];
  const remainingM = route ? (toNextM ?? 0) + after.reduce((n, st) => n + st.distanceM, 0) : null;
  const cur = nextIdx > 0 ? steps[nextIdx - 1] : null;
  const remainingS = route ? Math.round((cur && cur.distanceM > 0 && toNextM !== null ? Math.min(1, toNextM / cur.distanceM) * cur.durationS : 0) + after.reduce((n, st) => n + st.durationS, 0)) : null;

  const said = useRef("");
  useEffect(() => {
    if (!voice || !next || typeof speechSynthesis === "undefined") return;
    const id = `${key}:${nextIdx}`;
    if (said.current === id) return;
    said.current = id;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(next.instruction);
    u.lang = "en-GB";
    speechSynthesis.speak(u);
  }, [voice, next, nextIdx, key]);

  return { route, next, toNextM, remainingM, remainingS };
}

const metres = (m: number) => (m >= 1000 ? miles(m) : `${Math.max(10, Math.round(m / 10) * 10)} m`);

type BatteryLike = { level: number; charging: boolean };

/** Sends GPS to the server while the driver is available or on a trip. Throttled and battery-aware. */
function useLocationSender(active: boolean, onTrip: boolean) {
  const [gps, setGps] = useState<{ lat: number; lng: number; heading: number | null } | null>(null);
  const [gpsError, setGpsError] = useState("");
  const latest = useRef<GeolocationPosition | null>(null);
  const lastSent = useRef<{ t: number; lat: number; lng: number } | null>(null);
  const onTripRef = useRef(onTrip);
  useEffect(() => {
    onTripRef.current = onTrip;
  }, [onTrip]);

  useEffect(() => {
    if (!active) return;
    lastSent.current = null; // just came online: send the position straight away
    if (!navigator.geolocation) {
      const t = setTimeout(() => setGpsError("This device cannot share location."), 0);
      return () => clearTimeout(t);
    }
    let battery: BatteryLike | null = null;
    (navigator as Navigator & { getBattery?: () => Promise<BatteryLike> }).getBattery?.().then((b) => (battery = b)).catch(() => {});
    let wake: { release: () => Promise<void> } | null = null;
    const keepAwake = () =>
      (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen").then((w) => (wake = w)).catch(() => {});
    keepAwake();
    const onVisible = () => document.visibilityState === "visible" && keepAwake();
    document.addEventListener("visibilitychange", onVisible);

    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        latest.current = pos;
        setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude, heading: pos.coords.speed && pos.coords.speed > 1 ? pos.coords.heading : null });
        setGpsError("");
      },
      (err) => setGpsError(err.code === err.PERMISSION_DENIED ? "Location is blocked. Allow it in your browser settings." : "Waiting for GPS signal…"),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );

    const send = async () => {
      const pos = latest.current;
      if (!pos) return;
      const { latitude: lat, longitude: lng } = pos.coords;
      const last = lastSent.current;
      // Every 5s as standard. Slower when the battery is low, or when parked with no trip.
      let gap = 5000;
      if (battery && !battery.charging && battery.level < 0.2) gap = 15000;
      const moved = last ? Math.hypot((lat - last.lat) * 111_000, (lng - last.lng) * 69_000) : Infinity;
      if (!onTripRef.current && moved < 15) gap = Math.max(gap, 20000);
      if (last && Date.now() - last.t < gap - 250) return;
      lastSent.current = { t: Date.now(), lat, lng };
      await api("/api/driver", { action: "location", position: { lat, lng, heading: pos.coords.heading, speed: pos.coords.speed, accuracy: pos.coords.accuracy } }).catch(() => {});
    };
    const first = setTimeout(send, 800);
    const timer = setInterval(send, 5000);
    return () => {
      navigator.geolocation.clearWatch(watch);
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      wake?.release().catch(() => {});
    };
  }, [active]);
  return { gps, gpsError };
}

export function DriverApp({ initial }: { initial: State }) {
  const { data, refresh, error: netError } = useLive<State>("/api/driver/state", 3000, initial, ["booking_offers", "bookings"]);
  const s = data ?? initial;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [extraStops, setExtraStops] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [voice, setVoice] = useState(false);
  const [overview, setOverview] = useState(false);
  const online = s.driver.status !== "offline";
  const t = s.active;
  const { gps, gpsError } = useLocationSender(online, !!t && t.status !== "accepted");

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const offerId = s.offer?.id;
  useEffect(() => {
    if (offerId) navigator.vibrate?.([300, 150, 300]);
  }, [offerId]);

  const act = useCallback(async (body: object) => {
    setBusy(true);
    setMsg("");
    try {
      const r = await api<{ message?: string; ok?: boolean }>("/api/driver", body);
      if (r.ok === false && r.message) setMsg(r.message);
      await refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  const stage = t ? STAGE[t.status] : null;
  const targetLat = t ? (stage!.to === "dropoff" ? t.dropoff_lat : t.pickup_lat) : null;
  const targetLng = t ? (stage!.to === "dropoff" ? t.dropoff_lng : t.pickup_lng) : null;
  const target = useMemo(() => (targetLat !== null && targetLng !== null ? { lat: targetLat, lng: targetLng } : null), [targetLat, targetLng]);
  // Directions run while driving: to the pickup, then to the drop-off.
  const guiding = !!t && (t.status === "en_route" || t.status === "on_board" || t.status === "accepted");
  const nav = useNavigation(guiding ? gps : null, guiding ? target : null, voice);

  const markers: MapMarker[] = [];
  if (gps) markers.push({ id: "me", lat: gps.lat, lng: gps.lng, kind: "driver", label: "You" });
  if (t) markers.push({ id: "pickup", lat: t.pickup_lat, lng: t.pickup_lng, kind: "pickup" }, { id: "dropoff", lat: t.dropoff_lat, lng: t.dropoff_lng, kind: "dropoff" });
  const waited = t?.status === "arrived" && t.arrived_at ? Math.max(0, Math.floor((now - new Date(t.arrived_at).getTime()) / 1000)) : null;
  const offerLeft = s.offer ? Math.max(0, Math.round((new Date(s.offer.expires_at).getTime() - now) / 1000)) : 0;
  const offerTotal = 60;
  const driving = !!t && (t.status === "en_route" || t.status === "on_board");
  const toggleVoice = () => {
    const on = !voice;
    setVoice(on);
    if (on && typeof speechSynthesis !== "undefined") {
      const u = new SpeechSynthesisUtterance(nav.next?.instruction ?? "Voice directions are on");
      u.lang = "en-GB";
      speechSynthesis.speak(u);
    } else if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  };

  return (
    <div className="mx-auto max-w-xl space-y-3">
      {/* New job offer */}
      {s.offer && (
        <div className="card animate-rise border-2 border-accent shadow-lift" data-testid="offer-card">
          <div className="flex items-center gap-4">
            <div className="relative grid h-16 w-16 shrink-0 place-items-center">
              <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
                <circle cx="18" cy="18" r="16" fill="none" stroke="var(--line)" strokeWidth="3" />
                <circle cx="18" cy="18" r="16" fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" pathLength={100} strokeDasharray={`${Math.min(100, (offerLeft / offerTotal) * 100)} 100`} className="transition-[stroke-dasharray] duration-1000 ease-linear" />
              </svg>
              <span className="num text-sm font-bold text-navy" data-testid="offer-countdown">{offerLeft > 90 ? mins(offerLeft) : `${offerLeft}s`}</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="eyebrow">New job{s.offer.is_scheduled ? " · scheduled" : ""}</p>
              <p className="num text-4xl font-bold text-navy">{formatPence(s.offer.fare_quote_pence)}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold text-navy">
            <span className="pill bg-mist"><Icon name="nav" size={13} /> {miles(s.offer.distance_m)}</span>
            <span className="pill bg-mist"><Icon name="clock" size={13} /> {mins(s.offer.duration_s)}</span>
            <span className="pill bg-mist"><Icon name="users" size={13} /> {s.offer.passengers} pax</span>
            <span className="pill bg-mist"><Icon name="bag" size={13} /> {s.offer.luggage} bags</span>
            <span className="pill bg-accent/25">{s.offer.is_scheduled ? when(s.offer.pickup_time) : "Now"}</span>
          </div>
          <Rail from={s.offer.pickup_address} to={s.offer.dropoff_address} className="mt-4" />
          {s.offer.notes && <p className="mt-3 rounded-2xl bg-mist p-3 text-sm"><span className="font-semibold">Note:</span> {s.offer.notes}</p>}
          <div className="mt-4 grid grid-cols-[1fr_2fr] gap-2">
            <button className="btn-ghost btn-xl" disabled={busy} onClick={() => act({ action: "offer", offerId: s.offer!.id, accept: false })} data-testid="decline-offer">Decline</button>
            <button className="btn-primary btn-xl" disabled={busy} onClick={() => act({ action: "offer", offerId: s.offer!.id, accept: true })} data-testid="accept-offer"><Icon name="check" /> Accept</button>
          </div>
        </div>
      )}

      {/* Status */}
      {!t && (
        <div className="panel animate-rise" data-testid="driver-toggle-card">
          <div className="flex items-center gap-2">
            <span className={`relative grid h-3 w-3 place-items-center rounded-full ${s.driver.status === "available" ? "bg-success" : "bg-white/35"}`}>
              {s.driver.status === "available" && <span className="absolute h-3 w-3 animate-radar rounded-full bg-success" />}
            </span>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/65">{s.driver.display_name}</p>
            {s.vehicle && <span className="plate ml-auto text-xs">{s.vehicle.registration}</span>}
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight" data-testid="driver-state" data-status={s.driver.status}>
            {s.driver.status === "available" ? "You are available" : s.driver.status === "busy" ? "On a job" : "You are offline"}
          </p>
          <p className="mt-1 text-sm text-white/65">
            {s.driver.status === "available" ? "Customers can see you and send you jobs." : "Go available when you are ready to take jobs."}
          </p>
          {s.driver.status === "offline" ? (
            <button className="btn-primary btn-xl mt-5 w-full" disabled={busy || !s.eligibility.ok} onClick={() => act({ action: "status", available: true })} data-testid="go-available">
              <Icon name="bolt" /> Go available
            </button>
          ) : (
            <button className="btn btn-xl mt-5 w-full bg-white/12 text-white hover:bg-white/20" disabled={busy || s.driver.status === "busy"} onClick={() => act({ action: "status", available: false })} data-testid="go-offline">Go offline</button>
          )}
        </div>
      )}

      {!s.eligibility.ok && (
        <div className="card border-danger/40 bg-danger/5" data-testid="eligibility-block">
          <h2 className="h2 text-danger">You cannot go available yet</h2>
          <ul className="mt-1 list-disc pl-5 text-sm">{s.eligibility.problems.map((p) => <li key={p}>{p}</li>)}</ul>
          <Link href="/driver/documents" className="btn-navy btn-sm mt-3">Open my documents</Link>
        </div>
      )}
      {msg && <p className="card border-danger/30 bg-danger/5 text-sm text-danger" role="alert">{msg}</p>}
      {netError && <p className="text-center text-xs text-muted">Connection problem. Retrying…</p>}
      {online && gpsError && <p className="card text-sm text-danger">{gpsError}</p>}

      {/* Active job */}
      {t && stage && (
        <div className="space-y-3" data-testid="trip-card" data-status={t.status}>
          <span className="sr-only" data-testid="driver-state" data-status={s.driver.status}>On a job</span>
          <ol className="flex items-center gap-1.5" aria-label="Job progress">
            {STAGE_NAMES.map((name, i) => (
              <li key={name} className="flex-1">
                <span className={`block h-1.5 rounded-full transition-colors duration-500 ${i <= stage.n ? "bg-navy" : "bg-line"}`} />
                <span className={`mt-1.5 block text-[11px] font-semibold ${i === stage.n ? "text-navy" : "text-muted"}`}>{name}</span>
              </li>
            ))}
          </ol>

          {/* Map with in-app directions */}
          <div className="relative overflow-hidden rounded-3xl border border-line/70 shadow-soft">
            <MapView
              markers={markers}
              route={nav.route?.geometry ?? null}
              follow={driving && !overview && gps ? gps : null}
              padBottom={driving ? 140 : 0}
              look="drive"
              className={`w-full ${driving ? "h-[52vh] min-h-80" : "h-64"}`}
            />
            {guiding && nav.next && (
              <div className="panel absolute inset-x-3 top-3 flex items-center gap-3 rounded-2xl p-3.5" data-testid="nav-banner">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-accent text-accent-ink">
                  {nav.next.type === "arrive" ? <Icon name="pin" size={24} /> : <Icon name="arrow" size={26} style={{ transform: `rotate(${(TURN[nav.next.modifier] ?? 0) - 90}deg)` }} />}
                </span>
                <span className="min-w-0 flex-1">
                  {nav.toNextM !== null && <span className="num block text-2xl font-bold leading-none">{metres(nav.toNextM)}</span>}
                  <span className="mt-1 block truncate text-sm text-white/80">{nav.next.instruction}</span>
                </span>
              </div>
            )}
            <div className="absolute inset-x-3 bottom-9 flex items-end gap-2">
              {nav.remainingS !== null && nav.remainingM !== null && guiding && (
                <div className="glass rounded-2xl px-3.5 py-2 shadow-soft" data-testid="nav-eta">
                  <span className="num block text-lg font-bold leading-tight text-navy">{mins(nav.remainingS)}</span>
                  <span className="block text-[11px] font-semibold text-muted">{miles(nav.remainingM)} to {stage.to === "dropoff" ? "drop-off" : "pickup"}</span>
                </div>
              )}
              <span className="ml-auto flex gap-2">
                {driving && <button type="button" onClick={() => setOverview(!overview)} className="glass grid h-11 min-w-11 place-items-center rounded-2xl px-3 text-xs font-bold text-navy shadow-soft cursor-pointer" aria-pressed={overview}>{overview ? "Follow me" : "Whole route"}</button>}
                {guiding && <button type="button" onClick={toggleVoice} className={`grid h-11 place-items-center rounded-2xl px-3 text-xs font-bold shadow-soft cursor-pointer ${voice ? "bg-navy text-white" : "glass text-navy"}`} aria-pressed={voice} data-testid="nav-voice">{voice ? "Voice on" : "Voice off"}</button>}
              </span>
            </div>
          </div>

          <div className="card">
            <p className="eyebrow">{stage.title}</p>
            <div className="mt-1 flex items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-navy text-base font-bold text-white">{t.passenger_name.trim().charAt(0).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-xl font-bold tracking-tight text-navy">{t.passenger_name}</h2>
                <p className="text-xs text-muted">{t.reference} · {t.passengers} pax · {t.luggage} bags</p>
              </div>
              {t.passenger_phone && <a href={`tel:${t.passenger_phone}`} className="btn-ghost h-11 w-11 min-h-0 rounded-full p-0" aria-label={`Call ${t.passenger_name} on ${t.passenger_phone}`}><Icon name="phone" /></a>}
            </div>
            <Rail from={t.pickup_address + (t.is_scheduled && t.status === "accepted" ? ` · ${when(t.pickup_time)}` : "")} to={t.dropoff_address} active={stage.to} className="mt-4" />
            <p className="mt-3 text-sm text-muted"><span className="num font-semibold text-navy">{formatPence(t.fare_quote_pence)}</span> · {t.payment_method === "account" ? "on account" : "card (in app)"}{t.addons?.length > 0 ? ` · ${t.addons.map((a) => a.name).join(", ")}` : ""}</p>
            {t.notes && <p className="mt-2 rounded-2xl bg-mist p-3 text-sm"><span className="font-semibold">Note:</span> {t.notes}</p>}
            {waited !== null && (
              <p className="num mt-3 rounded-2xl bg-accent/20 p-3 text-center text-2xl font-bold text-navy" data-testid="waiting-timer">
                <span className="mr-2 text-sm font-semibold text-muted">Waiting</span>{Math.floor(waited / 60)}:{String(waited % 60).padStart(2, "0")}
              </p>
            )}
            {t.status === "on_board" && (
              <div className="mt-3 flex items-center justify-between rounded-2xl bg-mist p-2 pl-4 text-sm font-medium">
                <span>Extra stops made</span>
                <span className="flex items-center gap-1">
                  <button className="btn-ghost btn-sm h-10 w-10 p-0" onClick={() => setExtraStops(Math.max(0, extraStops - 1))} aria-label="Fewer stops"><Icon name="minus" size={16} /></button>
                  <b className="num w-6 text-center text-base">{extraStops}</b>
                  <button className="btn-ghost btn-sm h-10 w-10 p-0" onClick={() => setExtraStops(Math.min(5, extraStops + 1))} aria-label="More stops"><Icon name="plus" size={16} /></button>
                </span>
              </div>
            )}
            <p className="mt-4 text-sm text-muted">{stage.hint}</p>
            <button
              className="btn-primary btn-xl sticky bottom-[5.5rem] z-10 mt-2 w-full md:bottom-4"
              disabled={busy}
              data-testid={`step-${stage.step}`}
              onClick={async () => {
                await act({ action: "trip", bookingId: t.id, step: stage.step, extraStops });
                if (t.status === "on_board") setExtraStops(0);
                setOverview(false);
              }}
            >
              {stage.label} <Icon name="arrow" />
            </button>
            {target && (
              <div className="mt-3 flex items-center gap-2 text-xs text-muted">
                <span>Or open in</span>
                {navLinks(target.lat, target.lng).map(([name, href]) => (
                  <a key={name} href={href} target="_blank" rel="noreferrer" className="rounded-full bg-mist px-2.5 py-1 font-semibold text-navy hover:bg-line" data-testid={`nav-${name.split(" ")[0].toLowerCase()}`}>{name}</a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {!t && online && <MapView markers={markers} className="h-56 w-full rounded-3xl border border-line/70 shadow-soft" />}

      {!s.offer && !t && online && (
        <p className="flex items-center justify-center gap-2 py-2 text-center text-sm text-muted" data-testid="waiting-for-jobs">
          <span className="h-2 w-2 animate-pulse rounded-full bg-success" /> Waiting for jobs. Keep this screen open so your location stays live.
        </p>
      )}

      {s.upcoming.length > 0 && (
        <div className="card">
          <h2 className="h2">Coming up</h2>
          <ul className="mt-2 divide-y divide-line/70 text-sm">
            {s.upcoming.map((u) => (
              <li key={u.id} className="py-3">
                <p className="font-semibold text-navy">{when(u.pickup_time)} · {u.passenger_name}</p>
                <p className="mt-0.5 text-muted">{u.pickup_address} → {u.dropoff_address}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Pickup and drop-off joined by a line. */
function Rail({ from, to, active, className = "" }: { from: string; to: string; active?: "pickup" | "dropoff"; className?: string }) {
  return (
    <div className={`grid grid-cols-[auto_1fr] gap-x-3 ${className}`}>
      <div className="flex flex-col items-center pt-1.5">
        <span className="h-3 w-3 rounded-full bg-success ring-4 ring-success/20" />
        <span className="my-1 w-0.5 flex-1 rounded bg-line" />
        <span className="h-3 w-3 rounded-[4px] bg-navy ring-4 ring-navy/15" />
      </div>
      <div className="space-y-3 text-sm">
        <p className={active === "pickup" ? "font-semibold text-navy" : ""}><span className="eyebrow block">Pickup</span>{from}</p>
        <p className={active === "dropoff" ? "font-semibold text-navy" : ""}><span className="eyebrow block">Drop-off</span>{to}</p>
      </div>
    </div>
  );
}
