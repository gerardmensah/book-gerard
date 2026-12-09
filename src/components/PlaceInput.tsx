"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { api } from "./useLive";

export type PlaceValue = { address: string; lat: number; lng: number };
type Suggestion = { label: string; address: string; lat: number; lng: number };

export function PlaceInput({ id, label, value, onChange, allowLocate, saved = [], placeholder, bare }: {
  id: string;
  label: string;
  value: PlaceValue | null;
  onChange: (p: PlaceValue | null) => void;
  allowLocate?: boolean;
  saved?: { label: string; address: string; lat: number; lng: number }[];
  placeholder?: string;
  /** No box of its own: for use inside the journey card. */
  bare?: boolean;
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
      <label htmlFor={id} className={bare ? "sr-only" : "label"}>{label}</label>
      <div className="flex items-center gap-1">
        <input
          id={id}
          data-testid={id}
          className={bare ? "w-full bg-transparent py-3.5 text-[17px] font-medium text-ink outline-none placeholder:font-normal placeholder:text-muted/80" : "input"}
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
        {text && (
          <button type="button" onClick={() => { setText(""); setList([]); setNote(""); lastValue.current = undefined; onChange(null); }} className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted hover:bg-mist hover:text-ink" aria-label={`Clear ${label.toLowerCase()}`}>
            <Icon name="x" size={16} />
          </button>
        )}
        {allowLocate && !text && (
          <button type="button" onClick={locate} className="grid h-9 shrink-0 cursor-pointer place-items-center rounded-full bg-navy/8 px-3 text-xs font-semibold text-navy hover:bg-navy/15" title="Use my location" aria-label="Use my location">
            <span className="flex items-center gap-1.5"><Icon name="locate" size={15} /> Here</span>
          </button>
        )}
      </div>
      {open && list.length > 0 && (
        <ul className="absolute inset-x-0 z-20 mt-1 max-h-72 overflow-auto rounded-2xl border border-line/70 bg-white p-1.5 shadow-lift" role="listbox" id={`${id}-list`}>
          {list.map((p, i) => (
            <li key={i}>
              <button type="button" role="option" aria-selected={false} data-testid={`${id}-option`} className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 text-left hover:bg-mist" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-mist text-navy"><Icon name="pin" size={17} /></span>
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold text-ink">{p.label}</span>
                  <span className="block truncate text-xs text-muted">{p.address}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {saved.length > 0 && !value && !text && (
        <div className="flex flex-wrap gap-2 pb-2">
          {saved.map((s) => (
            <button key={s.label + s.address} type="button" className="pill cursor-pointer bg-navy/8 text-navy hover:bg-navy/15" onClick={() => pick(s)}>{s.label}</button>
          ))}
        </div>
      )}
      {note && <p className="pb-2 text-xs text-muted">{note}</p>}
    </div>
  );
}
