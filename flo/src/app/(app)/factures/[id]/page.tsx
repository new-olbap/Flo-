import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Card from "@/components/Card";
import DevisDocument, { jour } from "@/components/DevisDocument";
import type { Org } from "@/components/Document";
import PrintButton from "@/components/PrintButton";
import { Field, Notice, primaryBtn, secondaryBtn } from "@/components/ui";
import { todayIn } from "@/lib/dates";
import type { Ligne } from "@/lib/devis";
import { isUuid } from "@/lib/form";
import { createClient, getSession } from "@/lib/supabase/server";
import { setPaid } from "../actions";

type F = {
  id: string; number: number; quote_id: string | null; seller: Org; buyer: { name: string | null; address: string | null };
  title: string; lines: Ligne[]; tva_pct: number; issued_on: string; service_date: string; due_on: string; paid_on: string | null;
};

export default async function Facture({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string; info?: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const tz = (await getSession())!.organization!.timezone;
  const sb = await createClient();
  const { data } = await sb.from("invoices").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const f = data as F;
  const echeance = f.due_on === f.issued_on ? "à réception de la facture" : `au plus tard le ${jour(f.due_on)}`;

  return (
    <main className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/factures" className="inline-flex items-center gap-1 text-sm font-medium hover:underline"><ArrowLeft size={16} aria-hidden /> Toutes les factures</Link>
        <PrintButton />
      </div>
      <div className="print:hidden"><Notice erreur={sp.erreur} info={sp.info} /></div>

      <DevisDocument tz={tz} org={f.seller} client={{ first_name: null, last_name: f.buyer.name, address: f.buyer.address }}
        d={{ title: f.title, lines: f.lines, tva_pct: f.tva_pct, notes: null, signer_name: null, signature: null, signed_at: null }}
        titre={`Facture n° ${f.number}`} dates={`Émise le ${jour(f.issued_on)} · travaux du ${jour(f.service_date)}`}
        pied={
          <div className="space-y-1 border-t border-line pt-3 text-xs">
            <p><strong>Paiement {echeance}.</strong>{f.paid_on && <> Acquittée le {jour(f.paid_on)}.</>}</p>
            <p>En cas de retard de paiement : pénalités au taux de trois fois le taux d’intérêt légal, et, pour les clients professionnels, indemnité forfaitaire pour frais de recouvrement de 40 €. Pas d’escompte pour paiement anticipé.</p>
          </div>
        } />

      <Card className="space-y-3 print:hidden">
        <h2 className="font-semibold">Paiement</h2>
        {f.paid_on ? (
          <form action={setPaid} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="id" value={f.id} /><input type="hidden" name="paid_on" value="" />
            <p className="text-sm">Payée le {jour(f.paid_on)}.</p>
            <button className={secondaryBtn}>Annuler : pas encore payée</button>
          </form>
        ) : (
          <form action={setPaid} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="id" value={f.id} />
            <div className="w-48"><Field label="Payée le" name="paid_on" type="date" required defaultValue={todayIn(tz)} /></div>
            <button className={primaryBtn}>Noter le paiement</button>
          </form>
        )}
        {f.quote_id && <Link href={`/devis/${f.quote_id}`} className="block text-sm underline">Voir le devis d’origine</Link>}
        <p className="text-xs text-muted">Une facture émise ne se modifie pas et ne se supprime pas. En cas d’erreur, il faut une facture d’avoir (pas encore dans Flo : faites-la à part).</p>
      </Card>
    </main>
  );
}
