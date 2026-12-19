import { Field, TextArea } from "@/components/ui";
import { fmt } from "@/lib/dates";

export type Equipment = {
  id: string; customer_id: string; name: string; model: string | null; serial: string | null; site: string | null;
  installed_on: string | null; last_service_on: string | null; interval_months: number | null; next_due_on: string | null;
  notes: string | null; archived_at: string | null;
};

export const jourCourt = (d: string) => fmt(d, { day: "numeric", month: "short", year: "numeric" });
// Code postal d'une adresse (« 33600 Pessac » → 33600), pour ranger par secteur.
export const codePostal = (adresse: string | null | undefined) => adresse?.match(/\b(\d{5})\b/)?.[1] ?? null;

// Pastille d'échéance : en retard, bientôt (30 jours), ou simple date.
export function Echeance({ due, today }: { due: string | null; today: string }) {
  if (!due) return <span className="text-xs text-muted">Pas d’échéance</span>;
  const jours = Math.round((Date.parse(due) - Date.parse(today)) / 864e5);
  const cls = jours < 0 ? "bg-accent-2 text-white" : jours <= 31 ? "bg-brand/10 text-brand" : "bg-surface text-muted";
  return <span className={`px-2 py-0.5 text-xs font-semibold ${cls}`}>{jours < 0 ? `En retard · ${jourCourt(due)}` : `Échéance ${jourCourt(due)}`}</span>;
}

// Champs d'un équipement (ajout depuis la fiche client, modification depuis sa page).
export function EquipmentFields({ e }: { e?: Partial<Equipment> }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Équipement" name="name" required minLength={2} maxLength={120} defaultValue={e?.name ?? ""} placeholder="Ex. Pompe à chaleur air-eau" />
      <Field label="Marque et modèle" name="model" maxLength={120} defaultValue={e?.model ?? ""} placeholder="Ex. Daikin Altherma 3" />
      <Field label="N° de série (facultatif)" name="serial" maxLength={80} defaultValue={e?.serial ?? ""} />
      <Field label="Installé le" name="installed_on" type="date" defaultValue={e?.installed_on ?? ""} />
      <div className="sm:col-span-2">
        <Field label="Adresse du site (si différente de celle du client)" name="site" maxLength={300} defaultValue={e?.site ?? ""} autoComplete="street-address" />
      </div>
      <Field label="Dernier entretien" name="last_service_on" type="date" defaultValue={e?.last_service_on ?? ""} />
      <Field label="Entretien tous les … mois (vide : pas d’entretien régulier)" name="interval_months" type="number" min={1} max={120} defaultValue={e?.interval_months ?? ""} placeholder="12" />
      <div className="sm:col-span-2">
        <Field label="Prochaine échéance" name="next_due_on" type="date" defaultValue={e?.next_due_on ?? ""} />
        <p className="mt-1 text-xs text-muted">Laissez vide pour la calculer : dernier entretien + périodicité. Le client reçoit un rappel un mois avant (SMS et/ou e-mail).</p>
      </div>
      <div className="sm:col-span-2"><TextArea label="Notes (accès, contrat, pièces…)" name="notes" maxLength={2000} defaultValue={e?.notes ?? ""} /></div>
    </div>
  );
}
