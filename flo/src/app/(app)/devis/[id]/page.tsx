import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarPlus, Mail, MessageCircle, MessageSquare, Receipt } from "lucide-react";
import Card from "@/components/Card";
import CopyButton from "@/components/CopyButton";
import DevisDocument, { jour, type Client } from "@/components/DevisDocument";
import { quand, type Org } from "@/components/Document";
import PrintButton from "@/components/PrintButton";
import SignaturePad from "@/components/SignaturePad";
import { Field, Notice, Select, primaryBtn, secondaryBtn } from "@/components/ui";
import { publicUrl } from "@/lib/booking";
import { isIsoDate, todayIn } from "@/lib/dates";
import { ETAT_DEVIS, texteDevis, type Devis } from "@/lib/devis";
import { isUuid } from "@/lib/form";
import { whatsappLink } from "@/lib/notify";
import { createClient, getSession } from "@/lib/supabase/server";
import { createInvoice, sendQuote, setQuoteStatus, signQuote } from "../actions";

function StatusButton({ id, status, label }: { id: string; status: Devis["status"]; label: string }) {
  return (
    <form action={setQuoteStatus}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status} />
      <button className={secondaryBtn}>{label}</button>
    </form>
  );
}

function SendButton({ id, canal, children }: { id: string; canal: "email" | "sms"; children: React.ReactNode }) {
  return (
    <form action={sendQuote}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="canal" value={canal} />
      <button className={`${secondaryBtn} flex items-center gap-2`}>{children}</button>
    </form>
  );
}

export default async function DevisDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string; info?: string; travaux?: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const session = (await getSession())!;
  const tz = session.organization!.timezone;
  const sb = await createClient();
  const [{ data }, { data: org }, { data: facture }, { data: rdvs }] = await Promise.all([
    sb.from("quotes").select("*, customers(first_name, last_name, address, phone, email)").eq("id", id).maybeSingle(),
    sb.from("organizations").select("*").eq("id", session.organization!.id).single(), // « * » : marche avant comme après la migration 0021
    sb.from("invoices").select("id, number").eq("quote_id", id).maybeSingle(), // null avant la migration 0021
    sb.from("appointments").select("id, starts_at, status").eq("quote_id", id).neq("status", "cancelled").order("starts_at"), // migration 0024
  ]);
  const interventions = rdvs ?? [];
  if (!data || !org) notFound();
  const d = data as Devis & { client_token?: string; sent_at?: string | null; customers: Client | null };
  const c = d.customers;
  const nom = [c?.first_name, c?.last_name].filter(Boolean).join(" ");
  const lien = d.client_token ? await publicUrl(`/d/${d.client_token}`) : null;
  const wa = lien && whatsappLink(c?.phone, texteDevis({ ...d, org: org.name }, lien));
  const dates = `Du ${jour(d.created_at)} · valable jusqu’au ${jour(d.valid_until)}`;

  return (
    <main className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/devis" className="inline-flex items-center gap-1 text-sm font-medium hover:underline"><ArrowLeft size={16} aria-hidden /> Tous les devis</Link>
        <PrintButton />
      </div>
      <div className="print:hidden"><Notice erreur={sp.erreur} info={sp.info} /></div>

      <DevisDocument d={d} org={org as Org} client={c} tz={tz} titre={`Devis n° ${d.number}`} dates={dates}
        pied={!d.signature && <div className="hidden h-32 border border-line p-3 text-sm print:block">Date, signature et mention « Bon pour accord » :</div>} />

      <div className="space-y-5 print:hidden">
        <Card className="flex flex-wrap items-center gap-2">
          <span className="mr-2 text-sm">État : <strong>{ETAT_DEVIS[d.status]}</strong>{d.sent_at && <span className="text-muted"> · envoyé le {quand(d.sent_at, tz)}</span>}</span>
          {!d.signature && d.status !== "accepted" && <StatusButton id={d.id} status="accepted" label="Accepté (sans signature)" />}
          {!d.signature && d.status !== "refused" && <StatusButton id={d.id} status="refused" label="Refusé" />}
          {!d.signature && d.status !== "pending" && <StatusButton id={d.id} status="pending" label="Remettre en attente" />}
          {d.status === "accepted" && !facture && (
            <Link href={`/planifier?client=${d.customer_id}&devis=${d.id}`} className={`${interventions.length ? secondaryBtn : primaryBtn} flex items-center gap-2`}>
              <CalendarPlus size={18} aria-hidden /> {interventions.length ? "Planifier un autre passage" : "Planifier l’intervention"}
            </Link>
          )}
          {interventions.map((a) => (
            <Link key={a.id} href={`/agenda/${a.id}`} className="w-full text-sm font-medium text-brand hover:underline">
              Intervention {Date.parse(a.starts_at) < Date.now() ? "faite" : "prévue"} le {quand(a.starts_at, tz)}
            </Link>
          ))}
        </Card>

        {d.status === "pending" && lien && (
          <Card className="space-y-3">
            <h2 className="font-semibold">Envoyer au client pour signature en ligne</h2>
            <p className="text-sm text-muted">Le client ouvre le lien, lit le devis et signe « Bon pour accord » sur son téléphone. Vous le voyez ici dès qu’il a signé.</p>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={lien} />
              {c?.email && <SendButton id={d.id} canal="email"><Mail size={16} aria-hidden /> Par e-mail</SendButton>}
              {c?.phone && <SendButton id={d.id} canal="sms"><MessageSquare size={16} aria-hidden /> Par SMS</SendButton>}
              {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className={`${secondaryBtn} flex items-center gap-2`}><MessageCircle size={16} aria-hidden /> WhatsApp</a>}
            </div>
          </Card>
        )}

        {d.status === "accepted" && (
          <Card className="space-y-3">
            <h2 id="facture" className="scroll-mt-24 flex items-center gap-2 font-semibold"><Receipt size={18} aria-hidden /> Facture</h2>
            {facture ? (
              <Link href={`/factures/${facture.id}`} className={secondaryBtn}>Voir la facture n° {facture.number}</Link>
            ) : (
              <form action={createInvoice} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <input type="hidden" name="id" value={d.id} />
                <Field label="Date des travaux" name="service_date" type="date" required defaultValue={isIsoDate(sp.travaux) ? sp.travaux : todayIn(tz)} />
                <Select label="Paiement" name="delai" defaultValue="0" options={[["0", "À réception"], ["15", "Sous 15 jours"], ["30", "Sous 30 jours"], ["45", "Sous 45 jours"]]} />
                <button className={primaryBtn}>Créer la facture</button>
              </form>
            )}
            {!facture && <p className="text-xs text-muted">Une facture émise ne se modifie plus et ne se supprime pas : vérifiez le devis avant.</p>}
          </Card>
        )}

        {d.status === "pending" && (
          <Card className="space-y-4">
            <h2 className="font-semibold">Faire signer sur place (bon pour accord)</h2>
            <form action={signQuote} className="space-y-4">
              <input type="hidden" name="id" value={d.id} />
              <Field label="Nom de la personne qui signe" name="signer" defaultValue={nom} maxLength={120} required />
              <SignaturePad name="signature" />
              <p className="text-xs text-muted">Une fois signé, le devis ne peut plus être modifié.</p>
              <button className={primaryBtn}>Valider la signature</button>
            </form>
          </Card>
        )}
      </div>
    </main>
  );
}
