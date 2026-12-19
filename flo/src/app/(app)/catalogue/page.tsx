import { Upload } from "lucide-react";
import Card from "@/components/Card";
import { Notice, inputCls, primaryBtn } from "@/components/ui";
import type { Article } from "@/lib/catalogue";
import { euros } from "@/lib/devis";
import { createClient, getSession } from "@/lib/supabase/server";
import { importCatalogue } from "./actions";

export const metadata = { title: "Catalogue — Homeco Maintenance" };

export default async function Catalogue({ searchParams }: { searchParams: Promise<{ q?: string; erreur?: string; info?: string }> }) {
  const sp = await searchParams;
  const session = (await getSession())!;
  const sb = await createClient();
  const q = (sp.q ?? "").trim().slice(0, 80);
  const [{ count }, { data }] = await Promise.all([
    sb.from("articles").select("id", { count: "exact", head: true }),
    q.length >= 2 ? sb.rpc("search_articles", { p_q: q }) : sb.from("articles").select("*").order("designation").limit(50),
  ]);
  const rows = (data ?? []) as (Article & { id: string })[];
  const prix = (c: number | null) => (c === null ? "—" : euros(c));

  return (
    <main className="space-y-5">
      <Card className="space-y-4">
        <h1 className="text-2xl font-bold">Catalogue</h1>
        <p className="text-sm text-muted">Vos références et vos tarifs, importés de votre fichier Excel. En préparant un devis, tapez quelques lettres (ex. « unité ») : les articles du catalogue sont proposés, avec la désignation et le prix du fichier. {count ? <strong className="text-ink">{count} articles.</strong> : "Aucun article pour l’instant."}</p>
        <Notice erreur={sp.erreur} info={sp.info} />
        {session.role !== "member" && (
          <form action={importCatalogue} className="space-y-3 border border-line p-4">
            <label className="block text-sm font-medium">Fichier Excel (.xlsx) ou CSV
              <input type="file" name="file" required accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" className={`${inputCls} mt-1 file:mr-3 file:rounded file:border-0 file:bg-brand file:px-3 file:py-1 file:text-white`} />
            </label>
            <p className="text-xs text-muted">Première feuille du fichier. Colonnes reconnues par leur titre : <strong>Référence</strong> (ou Code), <strong>Désignation</strong> (ou Libellé), <strong>Marque</strong>, <strong>Prix de vente HT</strong> (ou PV, Tarif), <strong>Prix d’achat HT</strong> (ou PA, Prix net). Seule la désignation est obligatoire. L’import <strong>remplace</strong> tout le catalogue.</p>
            <button className={`${primaryBtn} flex items-center gap-2`}><Upload size={16} aria-hidden /> Importer</button>
          </form>
        )}
      </Card>
      <Card className="space-y-3 p-0">
        <form className="px-5 pt-5"><input name="q" defaultValue={q} placeholder="Rechercher une référence, une désignation, une marque…" aria-label="Rechercher dans le catalogue" className={inputCls} /></form>
        {rows.length === 0 ? <p className="px-5 pb-5 text-sm text-muted">{q ? "Aucun article ne correspond." : "Importez votre fichier pour commencer."}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted"><tr><th className="px-5 py-2 font-medium">Référence</th><th className="px-2 py-2 font-medium">Désignation</th><th className="px-2 py-2 font-medium">Marque</th><th className="px-2 py-2 text-right font-medium">Achat HT</th><th className="px-5 py-2 text-right font-medium">Vente HT</th></tr></thead>
              <tbody className="divide-y divide-line">
                {rows.map((a) => (
                  <tr key={a.id}><td className="px-5 py-2 font-mono text-xs">{a.reference ?? "—"}</td><td className="px-2 py-2">{a.designation}</td><td className="px-2 py-2 text-muted">{a.brand ?? ""}</td>
                    <td className="px-2 py-2 text-right text-muted">{prix(a.cost_cents)}</td><td className="px-5 py-2 text-right font-semibold">{prix(a.unit_cents)}</td></tr>
                ))}
              </tbody>
            </table>
            {!q && (count ?? 0) > rows.length && <p className="px-5 py-3 text-xs text-muted">50 premiers articles sur {count} : utilisez la recherche.</p>}
          </div>
        )}
      </Card>
    </main>
  );
}
