import Link from "next/link";
import Onglets from "@/components/Onglets";
import { Plus } from "lucide-react";
import Card from "@/components/Card";
import { Notice, primaryBtn } from "@/components/ui";
import { fmt } from "@/lib/dates";
import { ETAT_DEVIS, euros, totaux, type Devis } from "@/lib/devis";
import { createClient } from "@/lib/supabase/server";

type Row = Devis & { customers: { first_name: string | null; last_name: string | null } | null };
const BADGE = { pending: "bg-accent-2 text-white", accepted: "bg-brand text-white", refused: "bg-surface text-muted" };

export default async function DevisListe({ searchParams }: { searchParams: Promise<{ erreur?: string; info?: string }> }) {
  const sp = await searchParams;
  const sb = await createClient();
  const { data } = await sb.from("quotes").select("*, customers(first_name, last_name)").order("number", { ascending: false }).limit(200);
  const devis = (data ?? []) as Row[];

  return (
    <main className="space-y-5">
      <Onglets groupe="devis" actif="/devis" />
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">Devis</h1>
          <Link href="/devis/nouveau" className={`${primaryBtn} flex items-center gap-2`}><Plus size={18} aria-hidden /> Nouveau devis</Link>
        </div>
        <Notice erreur={sp.erreur} info={sp.info} />
      </Card>
      {devis.length === 0 ? (
        <Card><p className="text-muted">Aucun devis pour l’instant. Créez-en un, faites-le signer sur le téléphone ou envoyez-le en PDF.</p></Card>
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {devis.map((d) => (
              <li key={d.id}>
                <Link href={`/devis/${d.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-black/[0.03]">
                  <span className="w-16 font-mono text-sm text-muted">N° {d.number}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{d.title}</span>
                    <span className="block text-sm text-muted">{[d.customers?.first_name, d.customers?.last_name].filter(Boolean).join(" ")} · {fmt(d.created_at.slice(0, 10), { day: "numeric", month: "short", year: "numeric" })}</span>
                  </span>
                  <span className="font-semibold">{euros(totaux(d.lines, d.tva_pct).ttc)}</span>
                  <span className={`px-2 py-0.5 text-xs font-semibold ${BADGE[d.status]}`}>{ETAT_DEVIS[d.status]}{d.signature ? " · signé" : ""}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </main>
  );
}
