"use client";
import Link from "next/link";
import { when } from "@/lib/format";
import { MapView, type MapMarker } from "./MapView";
import { Pill } from "./ui";
import { useLive } from "./useLive";

type Live = {
  drivers: { id: string; display_name: string; status: string; lat: number | null; lng: number | null; updated_at: string | null }[];
  trips: { id: string; reference: string; status: string; passenger_name: string; pickup_address: string; dropoff_address: string; pickup_lat: number; pickup_lng: number; dropoff_lat: number; dropoff_lng: number; pickup_time: string; driver_name: string | null; has_offer: boolean }[];
};

export function AdminLive({ initial }: { initial: Live }) {
  const { data } = useLive<Live>("/api/admin/live", 5000, initial, ["driver_locations", "bookings", "drivers"]);
  const v = data ?? initial;
  const markers: MapMarker[] = [];
  for (const d of v.drivers) if (d.lat !== null && d.lng !== null && d.status !== "offline") markers.push({ id: d.id, lat: d.lat, lng: d.lng, kind: "driver", label: d.display_name });
  for (const t of v.trips) {
    markers.push({ id: `p-${t.id}`, lat: t.pickup_lat, lng: t.pickup_lng, kind: "pickup", label: t.reference });
    if (t.status === "on_board") markers.push({ id: `d-${t.id}`, lat: t.dropoff_lat, lng: t.dropoff_lng, kind: "dropoff" });
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <MapView markers={markers} className="h-[45vh] min-h-72 w-full rounded-2xl border border-line lg:h-[70vh]" />
      <div className="space-y-3">
        <div className="card">
          <h2 className="h2">Drivers</h2>
          <ul className="mt-2 divide-y divide-line text-sm" data-testid="live-drivers">
            {v.drivers.map((d) => (
              <li key={d.id} className="flex items-center justify-between py-2">
                <span className="font-medium">{d.display_name}</span>
                <Pill status={d.status}>{d.status}</Pill>
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <h2 className="h2">Active trips</h2>
          {v.trips.length === 0 && <p className="mt-2 text-sm text-muted">No active trips.</p>}
          <ul className="mt-2 divide-y divide-line text-sm" data-testid="live-trips">
            {v.trips.map((t) => (
              <li key={t.id} className="py-2">
                <div className="flex items-center justify-between gap-2">
                  <Link href={`/admin/bookings/${t.id}`} className="font-semibold underline">{t.reference}</Link>
                  {t.status === "requested" && !t.has_offer ? <span className="pill bg-danger text-white">Needs a driver</span> : <Pill status={t.status} />}
                </div>
                <p className="text-muted">{t.passenger_name} · {t.driver_name ?? "no driver yet"} · {when(t.pickup_time)}</p>
                <p className="text-muted">{t.pickup_address} → {t.dropoff_address}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
