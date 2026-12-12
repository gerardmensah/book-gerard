"use client";
import { useEffect, useState } from "react";

const SHOW_MS = 10_000;
const AGAIN_AT_MS = 120_000;
const KEY = "bg_demo_banner_start";

/** The demo notice. Shows for 10 seconds when the visit starts, once more 2 minutes later, then stays away. */
export function DemoBanner() {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    let start = Number(sessionStorage.getItem(KEY));
    if (!start) {
      start = Date.now();
      sessionStorage.setItem(KEY, String(start));
    }
    const age = Date.now() - start;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, value: boolean) => {
      if (ms > age) timers.push(setTimeout(() => setOpen(value), ms - age));
    };
    const visibleNow = age < SHOW_MS || (age >= AGAIN_AT_MS && age < AGAIN_AT_MS + SHOW_MS);
    timers.push(setTimeout(() => setOpen(visibleNow), 0));
    at(SHOW_MS, false);
    at(AGAIN_AT_MS, true);
    at(AGAIN_AT_MS + SHOW_MS, false);
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <div role="status" data-testid="demo-banner" data-open={open} aria-hidden={!open}
      className={`grid bg-accent text-center text-[12px] font-semibold leading-snug text-accent-ink transition-[grid-template-rows] duration-500 ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
      <div className="overflow-hidden"><p className="px-3 py-1">Demo – not taking bookings yet. No real rides, no card is charged.</p></div>
    </div>
  );
}
