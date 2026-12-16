import Link from "next/link";
import Card from "@/components/Card";
import { Notice } from "@/components/ui";
import { fmt, todayIn } from "@/lib/dates";
import { euros, totaux, type Ligne } from "@/lib/devis";
import { createClient, getSession } from "@/lib/supabase/server";

type Row = { id: string; number: number; title: string; lines: Ligne[]; tva_pct: number; buyer: { name: string | null }; issued_on: string; due_on: string; paid_on: string | null };

export default async function Factures({ searchParams }: { searchParams: Promise<{ erreur?: string; info?: string }> }) {
  const sp = await searchParams;
  const today = todayIn((await getSession())!.organization!.timezone);
  const sb = await createClient();
  const { data } = await sb.from("invoices").select("id, number, title, lines, tva_pct, buyer, issued_on, due_on, paid_on").order("number", { ascending: false }).limit(300);
  const rows = (data ?? []) as Row[];
  const du = rows.filter((f) => !f.paid_on).reduce((s, f) => s + totaux(f.lines, f.tva_pct).ttc, 0);

  return (
    <main className="space-y-5">
      <Card className="space-y-3">
        <h1 className="text-2xl font-bold">Factures</h1>
        <p className="text-sm text-muted">Une facture se crée depuis un devis accepté (bouton « Créer la facture » sur le devis).{du > 0 && <> Reste à encaisser : <strong className="text-ink">{euros(du)}</strong>.</>}</p>
        <Notice erreur={sp.erreur} info={sp.info} />
      </Card>
      {rows.length === 0 ? (
        <Card><p className="text-muted">Aucune facture pour l’instant.</p></Card>
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {rows.map((f) => {
              const retard = !f.paid_on && f.due_on < today;
              return (
                <li key={f.id}>
                  <Link href={`/factures/${f.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-black/[0.03]">
                    <span className="w-16 font-mono text-sm text-muted">N° {f.number}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{f.title}</span>
                      <span className="block text-sm text-muted">{f.buyer.name ?? "—"} · {fmt(f.issued_on, { day: "numeric", month: "short", year: "numeric" })}</span>
                    </span>
                    <span className="font-semibold">{euros(totaux(f.lines, f.tva_pct).ttc)}</span>
                    <span className={`px-2 py-0.5 text-xs font-semibold ${f.paid_on ? "bg-ink text-bg" : retard ? "bg-accent-2 text-white" : "bg-surface text-muted"}`}>
                      {f.paid_on ? "Payée" : retard ? "En retard" : "À payer"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </main>
  );
}
