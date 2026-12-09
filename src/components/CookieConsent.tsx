"use client";
import Link from "next/link";
import { useSyncExternalStore } from "react";

const KEY = "bg_cookie_ok";
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** We only use cookies that are needed to sign in and pay. This notice records that the visitor has seen that. */
export function CookieConsent() {
  const seen = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) === "1", () => true);
  if (seen) return null;
  const ok = () => {
    localStorage.setItem(KEY, "1");
    listeners.forEach((l) => l());
  };
  return (
    <div className="glass fixed inset-x-3 bottom-24 z-50 rounded-3xl border border-line/70 p-4 shadow-lift md:inset-x-auto md:right-6 md:bottom-6 md:max-w-md" role="dialog" aria-label="Cookies">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 text-sm">
        <p className="flex-1 text-ink">
          We use essential cookies only: to keep you signed in and to take payment. No ads, no tracking.{" "}
          <Link href="/legal/privacy" className="underline">Privacy policy</Link>
        </p>
        <button onClick={ok} className="btn-navy btn-sm">OK</button>
      </div>
    </div>
  );
}
