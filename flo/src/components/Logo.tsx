// Symbole Homeco : une maison dont les murs et la traverse dessinent un « H ».
export function HomecoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className={className} aria-hidden>
      <rect width="40" height="40" rx="9" fill="var(--brand)" />
      <path d="M8 19 20 9l12 10M12 17v14M28 17v14M12 24h16" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Symbole + nom. `sub` : ligne discrète sous le nom (ex. nom de l'entreprise).
export default function Logo({ size = 32, sub }: { size?: number; sub?: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <HomecoMark size={size} className="shrink-0" />
      <span className="min-w-0 leading-none">
        <span className="block font-bold tracking-tight text-brand-ink" style={{ fontSize: size * 0.56 }}>Homeco</span>
        <span className="mt-0.5 block truncate text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-brand">{sub ?? "Maintenance"}</span>
      </span>
    </span>
  );
}
