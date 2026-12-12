import { LogoMark } from "./LogoMark";

// Opening screen. Pure CSS, so it also works before any script has loaded. It fades away by itself.
export function Splash({ name, line }: { name: string; line: string }) {
  return (
    <div className="splash" aria-hidden="true" data-testid="splash">
      <LogoMark className="splash-mark h-24 w-24" />
      <span className="splash-word font-display mt-6 text-2xl uppercase tracking-[0.42em]">{name}</span>
      <span className="splash-line mt-3 text-[11px] uppercase tracking-[0.3em] text-white/55">{line}</span>
    </div>
  );
}
