import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, FileSignature, MapPin, MessageCircle, Phone, Receipt, RotateCcw, X } from "lucide-react";
import Card from "@/components/Card";
import SignaturePad from "@/components/SignaturePad";
import { quand } from "@/components/Document";
import { Field, Notice, Select, TextArea, primaryBtn, secondaryBtn } from "@/components/ui";
import { fmt, plusMonths } from "@/lib/dates";
import { isUuid } from "@/lib/form";
import { whatsappLink } from "@/lib/notify";
import { createClient, getSession } from "@/lib/supabase/server";
import { getTeam } from "@/lib/team";
import { saveIntervention, setAppointmentStatus, setNoInvoice } from "../actions";
import AppointmentForm from "../AppointmentForm";
import { formOptions } from "../options";
import { STATUS_LABEL, type AgendaRow, type Status } from "../types";

type SP = { erreur?: string; info?: string };

function StatusButton({ id, status, label, icon }: { id: string; status: Status; label: string; icon: React.ReactNode }) {
  return (
    <form action={setAppointmentStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button className={`${secondaryBtn} flex items-center gap-2`}>{icon}{label}</button>
    </form>
  );
}

export default async function RdvDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const sb = await createClient();
  const { data } = await sb.rpc("agenda", { p_id: id });
  const a = (data as AgendaRow[] | null)?.[0];
  if (!a) notFound();
  const [opts, team, { data: bon }, session] = await Promise.all([
    formOptions(sb), getTeam(sb),
    sb.from("interventions").select("signer_name, signed_at").eq("appointment_id", id).maybeSingle(),
    getSession(),
  ]);
  const { data: lien } = await sb.from("appointments").select("equipment:equipments(id, name, interval_months), quote:quotes(id, number, title)").eq("id", id).maybeSingle();
  const eq = (lien?.equipment ?? null) as unknown as { id: string; name: string; interval_months: number | null } | null;
  const devis = (lien?.quote ?? null) as unknown as { id: string; number: number; title: string } | null;
  const { data: facture } = devis ? await sb.from("invoices").select("id, number").eq("quote_id", devis.id).maybeSingle() : { data: null };
  // Sans devis (SAV) : facture du rendez-vous ou « pas à facturer » (migration 0025 ; sans elle, rien ne s'affiche).
  const [{ data: factureSav }, { data: sansFacture }] = !devis && a.customer_id ? await Promise.all([
    sb.from("invoices").select("id, number").eq("appointment_id", id).maybeSingle(),
    sb.from("appointments").select("no_invoice").eq("id", id).maybeSingle(),
  ]) : [{ data: null }, { data: null }];
  const fait = !!bon || Date.parse(`${a.day}T${a.end_time}`) < Date.now(); // heure locale approximée : seulement pour proposer la facture
  // Client ou prestation archivés depuis : on les garde dans les listes pour ce rendez-vous.
  if (a.customer_id && !opts.customers.some(([v]) => v === a.customer_id)) opts.customers.push([a.customer_id, `${a.customer_name} (archivé)`]);
  if (a.service_id && !opts.services.some(([v]) => v === a.service_id)) opts.services.push([a.service_id, `${a.service_name} (archivée)`]);
  const values = {
    client: a.customer_id ?? "", service: a.service_id ?? "", staff: a.staff_id,
    date: a.day, time: a.start_time, duration: String(a.duration_minutes), notes: a.notes ?? "",
  };

  return (
    <main className="space-y-5">
      <Link href={`/agenda?vue=jour&date=${a.day}`} className="inline-flex items-center gap-1 text-sm font-medium hover:underline">
        <ArrowLeft size={16} aria-hidden /> Retour à l’agenda
      </Link>
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-muted">{fmt(a.day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
            <h1 className={`mt-1 text-3xl font-black ${a.status === "cancelled" ? "text-muted line-through" : ""}`}>{a.start_time} – {a.end_time}</h1>
            <p className="mt-1 text-lg font-semibold">
              {a.customer_id ? <Link href={`/clients/${a.customer_id}`} className="hover:underline">{a.customer_name}</Link> : "Sans client"}
              {a.service_name && <span className="font-normal text-muted"> · {a.service_name}</span>}
            </p>
            <p className="text-sm text-muted">Avec {a.staff_name || "—"}</p>
          </div>
          <span className={`px-2 py-1 text-xs font-semibold ${a.status === "pending" ? "bg-accent-2 text-white" : a.status === "confirmed" ? "bg-brand text-white" : "bg-surface text-muted"}`}>
            {STATUS_LABEL[a.status]}
          </span>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          {a.customer_phone && <a href={`tel:${a.customer_phone.replace(/[^\d+]/g, "")}`} className={`${secondaryBtn} flex items-center gap-2`}><Phone size={16} aria-hidden />{a.customer_phone}</a>}
          {whatsappLink(a.customer_phone) && <a href={whatsappLink(a.customer_phone)!} target="_blank" rel="noopener noreferrer" className={`${secondaryBtn} flex items-center gap-2`}><MessageCircle size={16} aria-hidden />WhatsApp</a>}
          {a.customer_address && (
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.customer_address)}`} target="_blank" rel="noopener noreferrer" className={`${secondaryBtn} flex items-center gap-2`}>
              <MapPin size={16} aria-hidden />{a.customer_address}
            </a>
          )}
        </div>
        <Notice erreur={sp.erreur} info={sp.info} />
        <div className="flex flex-wrap gap-2">
          {a.status === "pending" && <StatusButton id={a.id} status="confirmed" label="Confirmer" icon={<Check size={16} aria-hidden />} />}
          {a.status !== "cancelled" && <StatusButton id={a.id} status="cancelled" label="Annuler le rendez-vous" icon={<X size={16} aria-hidden />} />}
          {a.status === "cancelled" && <StatusButton id={a.id} status="confirmed" label="Rétablir" icon={<RotateCcw size={16} aria-hidden />} />}
        </div>
      </Card>

      {(bon || a.status !== "cancelled") && (
        <Card className="space-y-4">
          <h2 className="flex items-center gap-2 font-semibold"><FileSignature size={18} aria-hidden /> Bon d’intervention</h2>
          {bon ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm">Signé par {bon.signer_name}, le {quand(bon.signed_at, session!.organization!.timezone)}.</p>
              <Link href={`/agenda/${a.id}/bon`} className={secondaryBtn}>Voir et imprimer le bon</Link>
            </div>
          ) : (
            <form action={saveIntervention} className="space-y-4">
              <input type="hidden" name="id" value={a.id} />
              <TextArea label="Travaux réalisés" name="report" rows={4} maxLength={4000} required placeholder="Ex. Remplacement du groupe de sécurité, contrôle de l’étanchéité, essais OK." />
              <Field label="Nom de la personne qui signe" name="signer" defaultValue={a.customer_name ?? ""} maxLength={120} required />
              <SignaturePad name="signature" />
              {eq && (
                <fieldset className="space-y-3 bg-brand/5 p-4">
                  <input type="hidden" name="equipment" value={eq.id} /><input type="hidden" name="day" value={a.day} />
                  <label className="flex items-start gap-2 text-sm font-medium">
                    <input type="checkbox" name="entretien" defaultChecked={!!eq.interval_months} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--brand)]" />
                    Entretien réalisé sur « {eq.name} » : noter ce passage et la prochaine échéance
                  </label>
                  <Field label="Prochaine échéance" name="next_due" type="date" defaultValue={eq.interval_months ? plusMonths(a.day, eq.interval_months) : ""} />
                </fieldset>
              )}
              {!eq && a.customer_id && (
                <details className="bg-brand/5 p-4">
                  <summary className="cursor-pointer text-sm font-medium">Suivre l’entretien d’un équipement de ce client (rappel avant l’échéance)</summary>
                  <div className="mt-3 space-y-3">
                    <input type="hidden" name="day" value={a.day} />
                    <label className="flex items-center gap-2 text-sm font-medium">
                      <input type="checkbox" name="suivre" className="h-4 w-4 accent-[var(--brand)]" /> Ajouter cet équipement aux entretiens suivis
                    </label>
                    <Field label="Équipement" name="eq_name" maxLength={120} placeholder="Ex. Chaudière gaz, pompe à chaleur air-eau" />
                    <Select label="Entretien tous les" name="eq_interval" defaultValue="12" options={[["6", "6 mois"], ["12", "12 mois"], ["24", "24 mois"], ["", "Pas d’entretien périodique"]]} />
                    <Field label="Prochaine échéance (vide = calculée)" name="next_due" type="date" />
                  </div>
                </details>
              )}
              <p className="text-xs text-muted">Une fois enregistré, le bon ne peut plus être modifié.</p>
              <button className={primaryBtn}>Enregistrer le bon signé</button>
            </form>
          )}
        </Card>
      )}

      {devis && a.status !== "cancelled" && (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-semibold"><Receipt size={18} aria-hidden /> Devis et facture</h2>
            <Link href={`/devis/${devis.id}`} className="text-sm text-brand hover:underline">Devis signé n° {devis.number} : {devis.title}</Link>
          </div>
          {facture ? <Link href={`/factures/${facture.id}`} className={secondaryBtn}>Voir la facture n° {facture.number}</Link>
            : fait ? <Link href={`/devis/${devis.id}?travaux=${a.day}#facture`} className={primaryBtn}>Créer la facture</Link>
            : <p className="text-sm text-muted">La facture se crée une fois l’intervention faite.</p>}
        </Card>
      )}

      {!devis && sansFacture && a.status !== "cancelled" && (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-semibold"><Receipt size={18} aria-hidden /> Facture</h2>
            <p className="text-sm text-muted">{factureSav ? "Intervention facturée." : sansFacture.no_invoice ? "Pas de facture pour cette intervention (contrat, garantie…)." : fait ? "Intervention sans devis : saisissez les lignes à facturer." : "La facture se crée une fois l’intervention faite."}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {factureSav ? <Link href={`/factures/${factureSav.id}`} className={secondaryBtn}>Voir la facture n° {factureSav.number}</Link>
              : fait && !sansFacture.no_invoice && <Link href={`/agenda/${a.id}/facture`} className={primaryBtn}>Créer la facture</Link>}
            {!factureSav && fait && (
              <form action={setNoInvoice}>
                <input type="hidden" name="id" value={a.id} /><input type="hidden" name="on" value={sansFacture.no_invoice ? "0" : "1"} />
                <button className={secondaryBtn}>{sansFacture.no_invoice ? "Finalement, à facturer" : "Pas à facturer"}</button>
              </form>
            )}
          </div>
        </Card>
      )}

      <details className="glass">
        <summary className="cursor-pointer px-5 py-4 font-semibold">Déplacer ou modifier le rendez-vous</summary>
        <div className="border-t border-line p-5">
          <AppointmentForm id={a.id} values={values} team={team} {...opts} cancelHref={`/agenda/${a.id}`} />
        </div>
      </details>
    </main>
  );
}
