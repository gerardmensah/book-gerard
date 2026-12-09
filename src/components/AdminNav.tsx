"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function AdminNav({ items }: { items: [string, string][] }) {
  const path = usePathname();
  const on = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));
  return (
    <nav className="sticky top-14 z-20 border-b border-line/70 bg-white/90 backdrop-blur" aria-label="Admin sections">
      <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 py-2 text-sm [scrollbar-width:none]">
        {items.map(([href, label]) => (
          <Link key={href} href={href} aria-current={on(href) ? "page" : undefined} className={`whitespace-nowrap rounded-full px-3.5 py-1.5 font-semibold transition ${on(href) ? "bg-navy text-white" : "text-muted hover:bg-mist hover:text-navy"}`}>{label}</Link>
        ))}
      </div>
    </nav>
  );
}
