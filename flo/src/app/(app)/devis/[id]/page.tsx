import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarPlus } from "lucide-react";
import Card from "@/components/Card";
import { Entete, SignatureBloc, type Org } from "@/components/Document";
import PrintButton from "@/components/PrintButton";
import SignaturePad from "@/components/SignaturePad";
import { Field, Notice, primaryBtn, secondaryBtn } from "@/components/ui";
import { fmt } from "@/lib/dates";
import { ETAT_DEVIS, euros, totaux, type Devis } from "@/lib/devis";
import { isUuid } from "@/lib/form";
import { createClient, getSession } from "@/lib/supabase/server";
import { setQuoteStatus, signQuote } from "../actions";

const pct = (n: number) => n.toLocaleString("fr-FR");

function StatusButton({ id, status, label }: { id: string; status: Devis["status"]; label: string }) {
  return (
    <form action={setQuoteStatus}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status} />
      <button className={secondaryBtn}>{label}</button>
    </form>
  );
}

export default async function DevisDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string; info?: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const session = (await getSession())!;
  const sb = await createClient();
  const [{ data }, { data: org }] = await Promise.all([
    sb.from("quotes").select("*, customers(first_name, last_name, address, phone, email)").eq("id", id).maybeSingle(),
    sb.from("organizations").select("name, address, siret, trade").eq("id", session.organization!.id).single(),
  ]);
  if (!data || !org) notFound();
  const d = data as Devis & { customers: { first_name: string | null; last_name: string | null; address: string | null; phone: string | null; email: string | null } | null };
  const c = d.customers;
  const nom = [c?.first_name, c?.last_name].filter(Boolean).join(" ");
  const t = totaux(d.lines, d.tva_pct);
  const tz = session.organization!.timezone;

  return (
    <main className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/devis" className="inline-flex items-center gap-1 text-sm font-medium hover:underline"><ArrowLeft size={16} aria-hidden /> Tous les devis</Link>
        <PrintButton />
      </div>
      <div className="print:hidden"><Notice erreur={sp.erreur} info={sp.info} /></div>

      <article className="mx-auto max-w-3xl space-y-6 border border-line bg-white p-6 text-black print:max-w-none print:border-0 print:p-0">
        <Entete org={org as Org} titre={`Devis n° ${d.number}`} sousTitre={`Du ${fmt(d.created_at.slice(0, 10), { day: "numeric", month: "long", year: "numeric" })} · valable jusqu’au ${fmt(d.valid_until, { day: "numeric", month: "long", year: "numeric" })}`} />
        <div className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="font-semibold">Client</p>
            <p>{nom}</p>
            {c?.address && <p>{c.address}</p>}
            {c?.phone && <p>{c.phone}</p>}
            {c?.email && <p>{c.email}</p>}
          </div>
          <div>
            <p className="font-semibold">Objet</p>
            <p>{d.title}</p>
          </div>
        </div>
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-xs text-muted">
            <tr><th className="py-2 font-medium">Désignation</th><th className="py-2 text-right font-medium">Qté</th><th className="py-2 text-right font-medium">Prix unit. HT</th><th className="py-2 text-right font-medium">Total HT</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {d.lines.map((l, i) => (
              <tr key={i}>
                <td className="py-2 pr-2">{l.label}</td>
                <td className="py-2 text-right">{pct(l.qty)}</td>
                <td className="py-2 text-right whitespace-nowrap">{euros(l.unit_cents)}</td>
                <td className="py-2 text-right whitespace-nowrap">{euros(Math.round(l.qty * l.unit_cents))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="ml-auto w-full max-w-xs space-y-1 text-sm">
          <div className="flex justify-between"><dt>Total HT</dt><dd>{euros(t.ht)}</dd></div>
          {d.tva_pct > 0 && <div className="flex justify-between"><dt>TVA {pct(d.tva_pct)} %</dt><dd>{euros(t.tva)}</dd></div>}
          <div className="flex justify-between border-t border-line pt-1 text-base font-bold"><dt>{d.tva_pct > 0 ? "Total TTC" : "Total à payer"}</dt><dd>{euros(t.ttc)}</dd></div>
        </dl>
        {d.tva_pct === 0 && <p className="text-xs">TVA non applicable, art. 293 B du CGI.</p>}
        {d.notes && <p className="whitespace-pre-line text-sm">{d.notes}</p>}
        {d.signature && d.signer_name && d.signed_at ? (
          <SignatureBloc mention="Bon pour accord" nom={d.signer_name} image={d.signature} le={d.signed_at} tz={tz} />
        ) : (
          <div className="hidden h-32 border border-line p-3 text-sm print:block">Date, signature et mention « Bon pour accord » :</div>
        )}
      </article>

      <div className="space-y-5 print:hidden">
        <Card className="flex flex-wrap items-center gap-2">
          <span className="mr-2 text-sm">État : <strong>{ETAT_DEVIS[d.status]}</strong></span>
          {!d.signature && d.status !== "accepted" && <StatusButton id={d.id} status="accepted" label="Accepté (sans signature)" />}
          {!d.signature && d.status !== "refused" && <StatusButton id={d.id} status="refused" label="Refusé" />}
          {!d.signature && d.status !== "pending" && <StatusButton id={d.id} status="pending" label="Remettre en attente" />}
          {d.status === "accepted" && (
            <Link href={`/agenda/nouveau?client=${d.customer_id}&notes=${encodeURIComponent(`Devis n° ${d.number} : ${d.title}`)}`} className={`${primaryBtn} flex items-center gap-2`}>
              <CalendarPlus size={18} aria-hidden /> Planifier les travaux
            </Link>
          )}
        </Card>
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
