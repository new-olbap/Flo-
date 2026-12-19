import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, MessageCircle, MessageSquare } from "lucide-react";
import Card from "@/components/Card";
import CopyButton from "@/components/CopyButton";
import { jour } from "@/components/DevisDocument";
import { quand } from "@/components/Document";
import FactureDocument, { type Facture as F } from "@/components/FactureDocument";
import PrintButton from "@/components/PrintButton";
import { Field, Notice, primaryBtn, secondaryBtn } from "@/components/ui";
import { publicUrl } from "@/lib/booking";
import { todayIn } from "@/lib/dates";
import { texteFacture } from "@/lib/devis";
import { isUuid } from "@/lib/form";
import { whatsappLink } from "@/lib/notify";
import { createClient, getSession } from "@/lib/supabase/server";
import { creditInvoice, sendInvoice, setPaid } from "../actions";

type Row = F & { id: string; quote_id: string | null; appointment_id?: string | null; client_token?: string; sent_at?: string | null; credit_for?: string | null; customers: { email: string | null; phone: string | null } | null };
type Ref = { id: string; number: number; issued_on: string } | null;

function SendButton({ id, canal, children }: { id: string; canal: "email" | "sms"; children: React.ReactNode }) {
  return (
    <form action={sendInvoice}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="canal" value={canal} />
      <button className={`${secondaryBtn} flex items-center gap-2`}>{children}</button>
    </form>
  );
}

export default async function Facture({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string; info?: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const session = (await getSession())!;
  const tz = session.organization!.timezone;
  const sb = await createClient();
  const { data } = await sb.from("invoices").select("*, customers(email, phone)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const f = data as Row;
  const [{ data: origine }, { data: avoir }] = await Promise.all([
    f.credit_for ? sb.from("invoices").select("id, number, issued_on").eq("id", f.credit_for).maybeSingle() : Promise.resolve({ data: null }),
    sb.from("invoices").select("id, number, issued_on").eq("credit_for", id).maybeSingle(), // null avant la migration 0022
  ]) as [{ data: Ref }, { data: Ref }];
  const lien = f.client_token ? await publicUrl(`/f/${f.client_token}`) : null;
  const wa = lien && whatsappLink(f.customers?.phone, texteFacture({ ...f, org: session.organization!.name, avoir: !!f.credit_for }, lien));
  const facture = !f.credit_for && !avoir; // facture en cours (ni avoir, ni annulée)

  return (
    <main className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/factures" className="inline-flex items-center gap-1 text-sm font-medium hover:underline"><ArrowLeft size={16} aria-hidden /> Toutes les factures</Link>
        <PrintButton />
      </div>
      <div className="print:hidden"><Notice erreur={sp.erreur} info={sp.info} /></div>

      <FactureDocument f={f} tz={tz} creditFor={origine} creditedBy={avoir} />

      <div className="space-y-5 print:hidden">
        {lien && (
          <Card className="space-y-3">
            <h2 className="font-semibold">Envoyer au client</h2>
            <p className="text-sm text-muted">Le client ouvre le lien, voit {f.credit_for ? "l’avoir" : "la facture"} et peut l’enregistrer en PDF.{f.sent_at && <> Envoyée le {quand(f.sent_at, tz)}.</>}</p>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={lien} />
              {f.customers?.email && <SendButton id={f.id} canal="email"><Mail size={16} aria-hidden /> Par e-mail</SendButton>}
              {f.customers?.phone && <SendButton id={f.id} canal="sms"><MessageSquare size={16} aria-hidden /> Par SMS</SendButton>}
              {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className={`${secondaryBtn} flex items-center gap-2`}><MessageCircle size={16} aria-hidden /> WhatsApp</a>}
            </div>
          </Card>
        )}

        {facture && (
          <Card className="space-y-3">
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
          </Card>
        )}

        <Card className="space-y-3">
          {f.quote_id && <Link href={`/devis/${f.quote_id}`} className="block text-sm underline">Voir le devis d’origine</Link>}
          {f.appointment_id && <Link href={`/agenda/${f.appointment_id}`} className="block text-sm underline">Voir l’intervention</Link>}
          {origine && <Link href={`/factures/${origine.id}`} className="block text-sm underline">Voir la facture annulée (n° {origine.number})</Link>}
          {avoir && <Link href={`/factures/${avoir.id}`} className="block text-sm underline">Voir l’avoir n° {avoir.number}</Link>}
          {facture && f.client_token && (
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-accent-2">Une erreur ? Annuler cette facture par un avoir</summary>
              <form action={creditInvoice} className="mt-3 space-y-3">
                <input type="hidden" name="id" value={f.id} />
                <p className="text-sm text-muted">Un avoir annule toute la facture (c’est la seule façon légale de corriger une facture émise). Ensuite, refaites la facture depuis le devis.</p>
                <div className="w-64"><Field label="Tapez ANNULER pour confirmer" name="confirm" autoComplete="off" required pattern="ANNULER" /></div>
                <button className={`${secondaryBtn} border-accent-2 text-accent-2`}>Émettre l’avoir</button>
              </form>
            </details>
          )}
          <p className="text-xs text-muted">Une facture émise ne se modifie pas et ne se supprime pas.</p>
        </Card>
      </div>
    </main>
  );
}
