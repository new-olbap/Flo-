// Devis signés : à planifier (aucune intervention, pas de facture) ou à facturer (interventions toutes passées, pas de facture).
export type DevisSigne = { id: string };
export type Passage = { id: string; quote_id: string; ends_at: string };

export function suiteDevis<Q extends DevisSigne>(devis: Q[], passages: Passage[], factures: Set<string>, now = Date.now()) {
  const aPlanifier: Q[] = [], aFacturer: { devis: Q; rdv: string }[] = [];
  for (const q of devis) {
    if (factures.has(q.id)) continue;
    const p = passages.filter((x) => x.quote_id === q.id).sort((x, y) => x.ends_at.localeCompare(y.ends_at));
    if (!p.length) aPlanifier.push(q);
    else if (Date.parse(p[p.length - 1].ends_at) < now) aFacturer.push({ devis: q, rdv: p[p.length - 1].id });
  }
  return { aPlanifier, aFacturer };
}
