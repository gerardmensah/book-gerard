"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "./useLive";

export type PlaceValue = { address: string; lat: number; lng: number };
type Suggestion = { label: string; address: string; lat: number; lng: number };

export function PlaceInput({ id, label, value, onChange, allowLocate, saved = [], placeholder }: {
  id: string;
  label: string;
  value: PlaceValue | null;
  onChange: (p: PlaceValue | null) => void;
  allowLocate?: boolean;
  saved?: { label: string; address: string; lat: number; lng: number }[];
  placeholder?: string;
}) {
  const [text, setText] = useState(value?.address ?? "");
  const [list, setList] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastValue = useRef(value?.address);

  useEffect(() => {
    if (value?.address !== lastValue.current) {
      lastValue.current = value?.address;
      setText(value?.address ?? "");
    }
  }, [value]);

  const search = (q: string) => {
    setText(q);
    if (value) onChange(null);
    clearTimeout(timer.current);
    if (q.trim().length < 3) return setList([]);
    timer.current = setTimeout(async () => {
      try {
        const { places } = await api<{ places: Suggestion[] }>(`/api/geocode?q=${encodeURIComponent(q)}`);
        setList(places);
        setOpen(true);
        setNote(places.length ? "" : "No match. Try a street name, station, hotel or postcode.");
      } catch {
        setNote("Search is not working right now.");
      }
    }, 250);
  };

  const pick = (p: Suggestion) => {
    lastValue.current = p.address;
    setText(p.address);
    setOpen(false);
    setList([]);
    setNote("");
    onChange({ address: p.address, lat: p.lat, lng: p.lng });
  };

  const locate = () => {
    if (!navigator.geolocation) return setNote("Your browser cannot share location.");
    setNote("Finding you…");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { place } = await api<{ place: Suggestion | null }>(`/api/geocode?reverse=1&lat=${pos.coords.latitude}&lng=${pos.coords.longitude}`);
          if (place) pick(place);
          else setNote("Could not find an address here. Type it instead.");
        } catch {
          setNote("Could not look up your location. Type the address instead.");
        }
      },
      () => setNote("Location is blocked. Type the address instead."),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="relative">
      <label htmlFor={id} className="label">{label}</label>
      <div className="flex gap-2">
        <input
          id={id}
          data-testid={id}
          className="input"
          autoComplete="off"
          placeholder={placeholder ?? "Search address, station, hotel…"}
          value={text}
          onChange={(e) => search(e.target.value)}
          onFocus={() => list.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          role="combobox"
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-expanded={open}
        />
        {allowLocate && (
          <button type="button" onClick={locate} className="btn-ghost shrink-0 px-3" title="Use my location" aria-label="Use my location">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle cx="12" cy="12" r="8" /></svg>
          </button>
        )}
      </div>
      {open && list.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-line bg-white shadow-lg" role="listbox" id={`${id}-list`}>
          {list.map((p, i) => (
            <li key={i}>
              <button type="button" role="option" aria-selected={false} data-testid={`${id}-option`} className="block w-full px-3 py-2 text-left hover:bg-mist cursor-pointer" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}>
                <span className="block text-sm font-semibold">{p.label}</span>
                <span className="block text-xs text-muted">{p.address}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {saved.length > 0 && !value && (
        <div className="mt-2 flex flex-wrap gap-2">
          {saved.map((s) => (
            <button key={s.label + s.address} type="button" className="pill bg-navy/10 text-navy cursor-pointer" onClick={() => pick(s)}>{s.label}</button>
          ))}
        </div>
      )}
      {note && <p className="mt-1 text-xs text-muted">{note}</p>}
    </div>
  );
}
