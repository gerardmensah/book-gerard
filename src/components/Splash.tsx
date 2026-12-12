import { LogoMark } from "./LogoMark";

// Opening screen. Pure CSS, so it also works before any script has loaded. It fades away by itself.
export function Splash({ name, line }: { name: string; line: string }) {
  return (
    <div className="splash" aria-hidden="true" data-testid="splash">
      <LogoMark className="splash-mark h-24 w-24" />
      <span className="splash-word mt-5 text-4xl font-extrabold tracking-[-0.04em]">{name}</span>
      <span className="splash-line mt-4 h-1 w-10 rounded-full bg-accent" />
      <span className="splash-line mt-4 text-sm font-medium text-white/60">{line}</span>
    </div>
  );
}
