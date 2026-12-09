"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

export type Tab = { href: string; label: string; icon: IconName };

/** Phone-only tab bar. One thumb reaches everything. */
export function TabBar({ tabs }: { tabs: Tab[] }) {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" || path.startsWith("/booking") : path === href || path.startsWith(href + "/"));
  const best = [...tabs].sort((a, b) => b.href.length - a.href.length).find((t) => active(t.href))?.href;
  return (
    <nav data-tabbar aria-label="Main" className="glass fixed inset-x-0 bottom-0 z-40 border-t border-line/70 pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="mx-auto flex max-w-md">
        {tabs.map((t) => {
          const on = t.href === best;
          return (
            <li key={t.href} className="flex-1">
              <Link href={t.href} aria-current={on ? "page" : undefined} className={`flex flex-col items-center gap-1 px-1 pt-2.5 pb-2 text-[11px] font-semibold transition ${on ? "text-navy" : "text-muted"}`}>
                <span className={`grid h-8 w-14 place-items-center rounded-full transition ${on ? "bg-navy text-white" : ""}`}><Icon name={t.icon} size={19} /></span>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
