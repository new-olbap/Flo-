import DevisDocument, { jour } from "@/components/DevisDocument";
import type { Org } from "@/components/Document";
import type { Ligne } from "@/lib/devis";

type Ref = { number: number; issued_on: string } | null;
export type Facture = {
  number: number; seller: Org; buyer: { name: string | null; address: string | null }; title: string; lines: Ligne[]; tva_pct: number;
  issued_on: string; service_date: string; due_on: string; paid_on: string | null;
};

// Facture ou avoir, tels qu'émis (côté artisan, côté client et à l'impression).
export default function FactureDocument({ f, tz, creditFor, creditedBy }: { f: Facture; tz: string; creditFor: Ref; creditedBy: Ref }) {
  const echeance = f.due_on === f.issued_on ? "à réception de la facture" : `au plus tard le ${jour(f.due_on)}`;
  return (
    <DevisDocument tz={tz} org={f.seller} client={{ first_name: null, last_name: f.buyer.name, address: f.buyer.address }}
      d={{ title: f.title, lines: f.lines, tva_pct: f.tva_pct, notes: null, signer_name: null, signature: null, signed_at: null }}
      titre={`${creditFor ? "Avoir" : "Facture"} n° ${f.number}`} dates={`Émis${creditFor ? "" : "e"} le ${jour(f.issued_on)} · travaux du ${jour(f.service_date)}`}
      pied={
        <div className="space-y-1 border-t border-line pt-3 text-xs">
          {creditFor ? (
            <p><strong>Avoir annulant la facture n° {creditFor.number} du {jour(creditFor.issued_on)}</strong> : ce montant est à déduire, rien n’est à payer.</p>
          ) : (
            <>
              {creditedBy && <p className="text-sm font-bold">Facture annulée par l’avoir n° {creditedBy.number} du {jour(creditedBy.issued_on)}.</p>}
              <p><strong>Paiement {echeance}.</strong>{f.paid_on && <> Acquittée le {jour(f.paid_on)}.</>}</p>
              <p>En cas de retard de paiement : pénalités au taux de trois fois le taux d’intérêt légal, et, pour les clients professionnels, indemnité forfaitaire pour frais de recouvrement de 40 €. Pas d’escompte pour paiement anticipé.</p>
            </>
          )}
        </div>
      } />
  );
}
