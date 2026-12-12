// The Vicino mark: a drawn V with one bold stroke and one fine stroke. Also built by scripts/make-brand.mjs.
export function LogoMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="4 6 86 90" className={className} aria-hidden="true">
      <path d="M12 12H30L53.5 68 75.5 12H82L52 90H46Z" fill="currentColor" />
    </svg>
  );
}
