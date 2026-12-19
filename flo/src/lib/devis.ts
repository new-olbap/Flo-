import type { SupabaseClient } from "@supabase/supabase-js";
import { parsePrice } from "./form";

export type Ligne = { label: string; qty: number; unit_cents: number };
export type Devis = {
  id: string; number: number; customer_id: string; title: string; lines: Ligne[]; tva_pct: number; valid_until: string;
  notes: string | null; status: "pending" | "accepted" | "refused"; signer_name: string | null; signature: string | null;
  signed_at: string | null; created_at: string;
};
export const ETAT_DEVIS = { pending: "En attente", accepted: "Accepté", refused: "Refusé" } as const;
export const NB_LIGNES = 8;
export const TVA_OPTIONS: [string, string][] = [
  ["0", "Pas de TVA (micro-entreprise, art. 293 B du CGI)"], ["5.5", "5,5 %"], ["10", "10 % (travaux dans un logement de plus de 2 ans)"], ["20", "20 %"],
];

// TVA proposée par défaut : celle de la dernière facture (ou du dernier devis), sinon le taux normal (20 %).
// Évite qu'une entreprise assujettie émette par mégarde une facture « sans TVA ».
export async function tvaHabituelle(sb: SupabaseClient) {
  const [{ data: f }, { data: q }] = await Promise.all([
    sb.from("invoices").select("tva_pct").is("credit_for", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("quotes").select("tva_pct").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const t = String(f?.tva_pct ?? q?.tva_pct ?? 20);
  return TVA_OPTIONS.some(([v]) => v === t) ? t : "20";
}

export const euros = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

export function totaux(lines: Ligne[], tva_pct: number) {
  const ht = Math.round(lines.reduce((s, l) => s + l.qty * l.unit_cents, 0));
  const tva = Math.round((ht * tva_pct) / 100);
  return { ht, tva, ttc: ht + tva };
}

// Lignes du formulaire (label_0, qty_0, price_0…) ; lignes sans désignation ignorées ; texte d'erreur si une ligne est invalide.
export function lireLignes(get: (k: string) => string): Ligne[] | string {
  const out: Ligne[] = [];
  for (let i = 0; i < NB_LIGNES; i++) {
    const label = get(`label_${i}`).trim().slice(0, 300);
    if (!label) continue;
    const qty = Number(get(`qty_${i}`).replace(",", ".") || "1");
    const unit = parsePrice(get(`price_${i}`));
    if (!(qty > 0 && qty <= 100000) || Math.round(qty * 100) !== qty * 100) return `Ligne ${i + 1} : quantité invalide.`;
    if (unit === null || Number.isNaN(unit)) return `Ligne ${i + 1} : prix invalide.`;
    out.push({ label, qty, unit_cents: unit });
  }
  return out.length ? out : "Ajoutez au moins une ligne.";
}

// Message envoyé au client (e-mail, SMS, WhatsApp) avec le lien pour lire et signer son devis en ligne.
export const texteDevis = (d: { number: number; title: string; lines: Ligne[]; tva_pct: number; org: string }, lien: string) =>
  `Bonjour, voici le devis n° ${d.number} de ${d.org} (${d.title}, ${euros(totaux(d.lines, d.tva_pct).ttc)}). Vous pouvez le lire et le signer en ligne : ${lien}`;

// Message envoyé au client avec le lien de sa facture (ou de son avoir).
export const texteFacture = (f: { number: number; lines: Ligne[]; tva_pct: number; org: string; avoir: boolean }, lien: string) =>
  `Bonjour, voici ${f.avoir ? "l'avoir" : "la facture"} n° ${f.number} de ${f.org} (${euros(totaux(f.lines, f.tva_pct).ttc)}). Vous pouvez ${f.avoir ? "le" : "la"} consulter et l'enregistrer en PDF : ${lien}`;
