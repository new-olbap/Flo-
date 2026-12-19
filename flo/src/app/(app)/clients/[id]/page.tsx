import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Archive, ArchiveRestore, Download, Mail, Phone, Plus, Trash2, UserRoundSearch } from "lucide-react";
import Card from "@/components/Card";
import { Notice, primaryBtn, secondaryBtn } from "@/components/ui";
import { isUuid } from "@/lib/form";
import { createClient, getSession } from "@/lib/supabase/server";
import { deleteCustomer, setCustomerArchived, updateCustomer } from "../actions";
import { fmt, todayIn } from "@/lib/dates";
import { saveEquipment } from "../../entretiens/actions";
import { Echeance, EquipmentFields, jourCourt, type Equipment } from "../../entretiens/Equipement";
import { STATUS_CLS, STATUS_LABEL, type AgendaRow } from "../../agenda/types";
import CustomerFields, { fullName, type Customer } from "../CustomerFields";

export default async function ClientDetail({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string; info?: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sb = await createClient();
  const { data } = await sb.from("customers").select("*").eq("id", id).maybeSingle(); // RLS : uniquement les fiches de l'entreprise
  if (!data) notFound();
  const c = data as Customer;
  const session = await getSession();
  const canDelete = session?.role !== "member";
  const [{ data: rdv }, { data: eq }] = await Promise.all([
    sb.rpc("agenda", { p_customer: id }),
    sb.from("equipments").select("*").eq("customer_id", id).is("archived_at", null).order("next_due_on", { ascending: true, nullsFirst: false }),
  ]);
  const equipements = (eq ?? []) as Equipment[];
  const today = todayIn(session!.organization!.timezone);
  const history = ((rdv ?? []) as AgendaRow[]).reverse(); // plus récents d'abord
  const ids = history.map((a) => a.id);
  const [{ data: liens }, { data: bons }] = ids.length ? await Promise.all([
    sb.from("appointments").select("id, equipment_id").in("id", ids).not("equipment_id", "is", null),
    sb.from("interventions").select("appointment_id, report").in("appointment_id", ids),
  ]) : [{ data: [] }, { data: [] }];
  const nomEq = new Map(equipements.map((e) => [e.id, e.name]));
  const eqDe = new Map((liens ?? []).map((l) => [l.id, nomEq.get(l.equipment_id!) ?? "Équipement archivé"]));
  const bonDe = new Map((bons ?? []).map((b) => [b.appointment_id, b.report as string]));

  return (
    <main className="space-y-5">
      <Link href="/clients" className="inline-flex items-center gap-1 text-sm font-medium text-accent-ink hover:underline">
        <ArrowLeft size={16} aria-hidden /> Tous les clients
      </Link>
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{fullName(c)}</h1>
            <p className="text-sm text-muted">{c.kind === "prospect" ? "Prospect" : "Client"}{c.archived_at && " · archivé"}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className={`${secondaryBtn} flex items-center gap-2`}><Phone size={16} aria-hidden /> Appeler</a>}
            {c.email && <a href={`mailto:${c.email}`} className={`${secondaryBtn} flex items-center gap-2`}><Mail size={16} aria-hidden /> E-mail</a>}
          </div>
        </div>
        {(c.address || c.phone || c.email) && <p className="text-sm text-muted">{[c.address, c.phone, c.email].filter(Boolean).join(" · ")}</p>}
        <Notice {...await searchParams} />
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">Équipements et sites ({equipements.length})</h2>
        {equipements.length === 0 && <p className="text-sm text-muted">Aucun équipement suivi. Ajoutez-en un pour suivre ses entretiens et envoyer le rappel un mois avant l’échéance.</p>}
        <ul className="space-y-2">
          {equipements.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-surface px-4 py-3">
              <Link href={`/entretiens/${e.id}`} className="min-w-0 flex-1 hover:underline">
                <span className="block font-semibold">{e.name}{e.model && <span className="font-normal text-muted"> · {e.model}</span>}</span>
                <span className="block text-sm text-muted">{e.site || c.address || "Adresse du client"}{e.last_service_on && ` · dernier entretien ${jourCourt(e.last_service_on)}`}</span>
              </Link>
              <Echeance due={e.next_due_on} today={today} />
              <Link href={`/planifier?${new URLSearchParams({ client: c.id, equipement: e.id })}`} className={`${secondaryBtn} flex items-center gap-2 px-3 py-1.5`}><UserRoundSearch size={16} aria-hidden /> Planifier</Link>
            </li>
          ))}
        </ul>
        <details className="border border-line">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Ajouter un équipement</summary>
          <form action={saveEquipment} className="space-y-4 border-t border-line p-4">
            <input type="hidden" name="client" value={c.id} /><input type="hidden" name="back" value="client" />
            <EquipmentFields />
            <button className={primaryBtn}>Ajouter l’équipement</button>
          </form>
        </details>
      </Card>

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Interventions et rendez-vous ({history.length})</h2>
          <span className="flex flex-wrap gap-2">
            <Link href={`/devis/nouveau?client=${c.id}`} className={`${secondaryBtn} flex items-center gap-2`}><Plus size={16} aria-hidden /> Devis</Link>
            <Link href={`/agenda/nouveau?client=${c.id}`} className={`${secondaryBtn} flex items-center gap-2`}><Plus size={16} aria-hidden /> Nouveau rendez-vous</Link>
          </span>
        </div>
        {history.length === 0 ? <p className="text-sm text-muted">Aucun rendez-vous pour l’instant.</p> : (
          <ul className="space-y-1">
            {history.map((a) => (
              <li key={a.id}>
                <Link href={`/agenda/${a.id}`} className={`block px-3 py-2 text-sm hover:bg-black/5 ${STATUS_CLS[a.status]}`}>
                  <span className="flex flex-wrap gap-x-3">
                    <span className="font-semibold first-letter:uppercase">{fmt(a.day, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · {a.start_time}</span>
                    <span>{[a.service_name ?? "Sans prestation", eqDe.get(a.id)].filter(Boolean).join(" · ")}</span>
                    <span className="text-muted">{a.staff_name} · {bonDe.has(a.id) ? "bon signé" : STATUS_LABEL[a.status]}</span>
                  </span>
                  {bonDe.has(a.id) && <span className="mt-0.5 line-clamp-2 block text-muted">{bonDe.get(a.id)}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <details className="border border-line bg-white">
        <summary className="cursor-pointer px-5 py-4 font-semibold">Modifier la fiche</summary>
        <form action={updateCustomer} className="space-y-4 border-t border-line p-5">
          <input type="hidden" name="id" value={c.id} />
          <CustomerFields c={c} />
          <button className={primaryBtn}>Enregistrer les modifications</button>
        </form>
      </details>

      <form action={setCustomerArchived}>
        <input type="hidden" name="id" value={c.id} />
        <input type="hidden" name="archive" value={c.archived_at ? "0" : "1"} />
        <button className={`${secondaryBtn} flex items-center gap-2`}>
          {c.archived_at ? <><ArchiveRestore size={16} aria-hidden /> Restaurer la fiche</> : <><Archive size={16} aria-hidden /> Archiver la fiche</>}
        </button>
      </form>
      <Card className="space-y-3">
        <h2 className="font-semibold">Données personnelles (RGPD)</h2>
        <p className="text-sm text-muted">Si ce client vous demande ses données ou leur suppression, vous pouvez y répondre ici.</p>
        <a href={`/clients/${c.id}/export`} download className={`${secondaryBtn} inline-flex items-center gap-2`}><Download size={16} aria-hidden /> Exporter ses données</a>
        {canDelete && (
          <details className="border border-line p-3">
            <summary className="cursor-pointer text-sm font-semibold text-accent-2">Supprimer définitivement ce client</summary>
            <form action={deleteCustomer} className="mt-3 space-y-3">
              <input type="hidden" name="id" value={c.id} />
              <p className="text-sm text-muted">La fiche, les équipements et les demandes de ce client sont effacés. Ses rendez-vous restent dans l’agenda, sans nom ni notes. C’est irréversible.</p>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirm" required className="h-4 w-4 accent-[var(--ink)]" /> Je confirme la suppression définitive</label>
              <button className={`${secondaryBtn} flex items-center gap-2 border-accent-2 text-accent-2`}><Trash2 size={16} aria-hidden /> Supprimer définitivement</button>
            </form>
          </details>
        )}
      </Card>
    </main>
  );
}
