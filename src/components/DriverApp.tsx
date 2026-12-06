"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatPence, miles, mins, when } from "@/lib/format";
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

const NEXT_STEP = {
  accepted: { step: "en_route", label: "On my way" },
  en_route: { step: "arrived", label: "Arrived" },
  arrived: { step: "on_board", label: "Passenger on board" },
  on_board: { step: "complete", label: "Trip complete" },
} as const;

function navLinks(lat: number, lng: number) {
  const ll = `${lat},${lng}`;
  return [
    ["Google Maps", `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=driving`],
    ["Waze", `https://waze.com/ul?ll=${ll}&navigate=yes`],
    ["Apple Maps", `https://maps.apple.com/?daddr=${ll}&dirflg=d`],
  ];
}

type BatteryLike = { level: number; charging: boolean };

/** Sends GPS to the server while the driver is available or on a trip. Throttled and battery-aware. */
function useLocationSender(active: boolean, onTrip: boolean) {
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsError, setGpsError] = useState("");
  const latest = useRef<GeolocationPosition | null>(null);
  const lastSent = useRef<{ t: number; lat: number; lng: number } | null>(null);
  const onTripRef = useRef(onTrip);
  useEffect(() => {
    onTripRef.current = onTrip;
  }, [onTrip]);

  useEffect(() => {
    if (!active) return;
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
        setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude });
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
  const online = s.driver.status !== "offline";
  const { gps, gpsError } = useLocationSender(online, !!s.active && s.active.status !== "accepted");

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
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

  const t = s.active;
  const target = t ? (t.status === "on_board" ? { lat: t.dropoff_lat, lng: t.dropoff_lng } : { lat: t.pickup_lat, lng: t.pickup_lng }) : null;
  const markers: MapMarker[] = [];
  if (gps) markers.push({ id: "me", ...gps, kind: "driver", label: "You" });
  if (t) markers.push({ id: "pickup", lat: t.pickup_lat, lng: t.pickup_lng, kind: "pickup" }, { id: "dropoff", lat: t.dropoff_lat, lng: t.dropoff_lng, kind: "dropoff" });
  const waited = t?.status === "arrived" && t.arrived_at ? Math.max(0, Math.floor((now - new Date(t.arrived_at).getTime()) / 1000)) : null;
  const offerLeft = s.offer ? Math.max(0, Math.round((new Date(s.offer.expires_at).getTime() - now) / 1000)) : 0;

  return (
    <div className="mx-auto max-w-xl space-y-3">
      <div className="card flex items-center gap-3" data-testid="driver-toggle-card">
        <div className="flex-1">
          <p className="text-xs uppercase tracking-wide text-muted">{s.driver.display_name}{s.vehicle ? ` · ${s.vehicle.registration}` : ""}</p>
          <p className="text-xl font-bold text-navy" data-testid="driver-state" data-status={s.driver.status}>
            {s.driver.status === "available" ? "You are available" : s.driver.status === "busy" ? "On a job" : "You are offline"}
          </p>
        </div>
        {s.driver.status === "offline" ? (
          <button className="btn-primary" disabled={busy || !s.eligibility.ok} onClick={() => act({ action: "status", available: true })} data-testid="go-available">Go available</button>
        ) : (
          <button className="btn-ghost" disabled={busy || s.driver.status === "busy"} onClick={() => act({ action: "status", available: false })} data-testid="go-offline">Go offline</button>
        )}
      </div>

      {!s.eligibility.ok && (
        <div className="card border-danger/40 bg-danger/5" data-testid="eligibility-block">
          <h2 className="h2 text-danger">You cannot go available yet</h2>
          <ul className="mt-1 list-disc pl-5 text-sm">{s.eligibility.problems.map((p) => <li key={p}>{p}</li>)}</ul>
          <Link href="/driver/documents" className="btn-navy btn-sm mt-3">Open my documents</Link>
        </div>
      )}
      {msg && <p className="card bg-danger/5 text-sm text-danger" role="alert">{msg}</p>}
      {netError && <p className="text-center text-xs text-muted">Connection problem. Retrying…</p>}
      {online && gpsError && <p className="card text-sm text-danger">{gpsError}</p>}

      {s.offer && (
        <div className="card border-2 border-accent" data-testid="offer-card">
          <div className="flex items-center justify-between">
            <h2 className="h2">New job {s.offer.is_scheduled ? "(scheduled)" : ""}</h2>
            <span className="pill bg-navy text-white" data-testid="offer-countdown">{offerLeft > 90 ? mins(offerLeft) : `${offerLeft}s`}</span>
          </div>
          <p className="mt-2 text-3xl font-bold text-navy">{formatPence(s.offer.fare_quote_pence)}</p>
          <p className="text-sm text-muted">{miles(s.offer.distance_m)} · {mins(s.offer.duration_s)} · {s.offer.passengers} pax · {s.offer.luggage} bags</p>
          <p className="mt-2 text-sm"><span className="text-muted">Pickup</span> {s.offer.pickup_address}</p>
          <p className="text-sm"><span className="text-muted">Drop-off</span> {s.offer.dropoff_address}</p>
          <p className="text-sm"><span className="text-muted">When</span> {s.offer.is_scheduled ? when(s.offer.pickup_time) : "Now"}</p>
          {s.offer.notes && <p className="mt-1 text-sm"><span className="text-muted">Notes</span> {s.offer.notes}</p>}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button className="btn-ghost" disabled={busy} onClick={() => act({ action: "offer", offerId: s.offer!.id, accept: false })} data-testid="decline-offer">Decline</button>
            <button className="btn-primary" disabled={busy} onClick={() => act({ action: "offer", offerId: s.offer!.id, accept: true })} data-testid="accept-offer">Accept</button>
          </div>
        </div>
      )}

      {t && (
        <div className="card" data-testid="trip-card" data-status={t.status}>
          <div className="flex items-center justify-between">
            <h2 className="h2">{t.passenger_name}</h2>
            <span className="text-xs text-muted">{t.reference}</span>
          </div>
          {t.passenger_phone && <a href={`tel:${t.passenger_phone}`} className="text-sm underline">{t.passenger_phone}</a>}
          <p className="mt-2 text-sm"><span className="text-muted">Pickup</span> {t.pickup_address} {t.is_scheduled && t.status === "accepted" ? `· ${when(t.pickup_time)}` : ""}</p>
          <p className="text-sm"><span className="text-muted">Drop-off</span> {t.dropoff_address}</p>
          <p className="text-sm"><span className="text-muted">Fare</span> {formatPence(t.fare_quote_pence)} · {t.payment_method === "account" ? "on account" : "card (in app)"} · {t.passengers} pax · {t.luggage} bags</p>
          {t.addons?.length > 0 && <p className="text-sm"><span className="text-muted">Extras</span> {t.addons.map((a) => a.name).join(", ")}</p>}
          {t.notes && <p className="text-sm"><span className="text-muted">Notes</span> {t.notes}</p>}
          {waited !== null && (
            <p className="mt-2 rounded-xl bg-mist p-2 text-center text-lg font-semibold tabular-nums" data-testid="waiting-timer">
              Waiting {Math.floor(waited / 60)}:{String(waited % 60).padStart(2, "0")}
            </p>
          )}
          {target && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {navLinks(target.lat, target.lng).map(([name, href]) => (
                <a key={name} href={href} target="_blank" rel="noreferrer" className="btn-ghost btn-sm" data-testid={`nav-${name.split(" ")[0].toLowerCase()}`}>{name}</a>
              ))}
            </div>
          )}
          {t.status === "on_board" && (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-line p-2 text-sm">
              <span>Extra stops made</span>
              <span className="flex items-center gap-2">
                <button className="btn-ghost btn-sm" onClick={() => setExtraStops(Math.max(0, extraStops - 1))} aria-label="Fewer stops">−</button>
                <b className="w-4 text-center">{extraStops}</b>
                <button className="btn-ghost btn-sm" onClick={() => setExtraStops(Math.min(5, extraStops + 1))} aria-label="More stops">+</button>
              </span>
            </div>
          )}
          <button
            className="btn-primary mt-3 w-full py-4 text-lg"
            disabled={busy}
            data-testid={`step-${NEXT_STEP[t.status].step}`}
            onClick={async () => {
              await act({ action: "trip", bookingId: t.id, step: NEXT_STEP[t.status].step, extraStops });
              if (t.status === "on_board") setExtraStops(0);
            }}
          >
            {NEXT_STEP[t.status].label}
          </button>
        </div>
      )}

      {(online || t) && <MapView markers={markers} className="h-56 w-full rounded-2xl border border-line" />}

      {!s.offer && !t && online && <p className="card text-center text-sm text-muted" data-testid="waiting-for-jobs">Waiting for jobs. Keep this screen open so your location stays live.</p>}

      {s.upcoming.length > 0 && (
        <div className="card">
          <h2 className="h2">Coming up</h2>
          <ul className="mt-2 divide-y divide-line text-sm">
            {s.upcoming.map((u) => (
              <li key={u.id} className="py-2">
                <b>{when(u.pickup_time)}</b> · {u.passenger_name}<br />
                <span className="text-muted">{u.pickup_address} → {u.dropoff_address}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
