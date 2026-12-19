import Link from "next/link";

// Onglets entre pages sœurs (Planning · Agenda · Tournée ; Devis · Factures) : une seule entrée dans le menu.
const GROUPES = {
  planning: [["/planning", "Semaine"], ["/agenda", "Agenda"], ["/tournee", "Tournée du jour"]],
  devis: [["/devis", "Devis"], ["/factures", "Factures"]],
} as const;

export default function Onglets({ groupe, actif }: { groupe: keyof typeof GROUPES; actif: string }) {
  return (
    <nav aria-label="Onglets" className="flex gap-1 overflow-x-auto border-b border-line">
      {GROUPES[groupe].map(([href, label]) => (
        <Link key={href} href={href} aria-current={href === actif ? "page" : undefined}
          className={`-mb-px shrink-0 border-b-2 px-4 py-2.5 text-sm font-semibold ${href === actif ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink"}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
