import Link from "next/link";
import { notFound } from "next/navigation";
import { Archive, ArchiveRestore, ArrowLeft, UserRoundSearch } from "lucide-react";
import Card from "@/components/Card";
import { Notice, primaryBtn, secondaryBtn } from "@/components/ui";
import { todayIn } from "@/lib/dates";
import { isUuid } from "@/lib/form";
import { createClient, getSession } from "@/lib/supabase/server";
import { STATUS_LABEL, type Status } from "../../agenda/types";
import { saveEquipment, setEquipmentArchived } from "../actions";
import { Echeance, EquipmentFields, jourCourt, type Equipment } from "../Equipement";

export default async function EquipementDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string; info?: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sb = await createClient();
  const { data } = await sb.from("equipments").select("*, customer:customers(id, first_name, last_name, address)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const e = data as Equipment & { customer: { id: string; first_name: string | null; last_name: string | null; address: string | null } };
  const today = todayIn((await getSession())!.organization!.timezone);
  const { data: hist } = await sb.from("appointments").select("id, starts_at, status").eq("equipment_id", id).order("starts_at", { ascending: false }).limit(50);
  const nom = [e.customer.first_name, e.customer.last_name].filter(Boolean).join(" ") || "Client";

  return (
    <main className="space-y-5">
      <Link href={`/clients/${e.customer.id}`} className="inline-flex items-center gap-1 text-sm font-medium text-accent-ink hover:underline"><ArrowLeft size={16} aria-hidden /> {nom}</Link>
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{e.name}</h1>
            <p className="text-sm text-muted">{nom} · {e.site || e.customer.address || "adresse non renseignée"}{e.archived_at && " · archivé"}</p>
          </div>
          <Echeance due={e.next_due_on} today={today} />
        </div>
        <Notice {...await searchParams} />
        <Link href={`/planifier?${new URLSearchParams({ client: e.customer.id, equipement: e.id })}`} className={`${primaryBtn} inline-flex items-center gap-2`}><UserRoundSearch size={18} aria-hidden /> Trouver le bon technicien</Link>
        <form action={saveEquipment} className="space-y-4 border-t border-line pt-4">
          <input type="hidden" name="id" value={e.id} />
          <EquipmentFields e={e} />
          <button className={secondaryBtn}>Enregistrer</button>
        </form>
      </Card>
      <Card className="space-y-2">
        <h2 className="font-semibold">Interventions sur cet équipement</h2>
        {(hist ?? []).length === 0 ? <p className="text-sm text-muted">Aucun rendez-vous enregistré sur cet équipement dans l’outil.{e.last_service_on && ` Dernier entretien connu : ${jourCourt(e.last_service_on)}.`}</p> : (
          <ul className="space-y-1">
            {(hist ?? []).map((a) => (
              <li key={a.id}><Link href={`/agenda/${a.id}`} className="flex gap-3 bg-surface px-3 py-2 text-sm hover:bg-black/5">
                <span className="font-semibold">{jourCourt(a.starts_at.slice(0, 10))}</span><span className="text-muted">{STATUS_LABEL[a.status as Status]}</span>
              </Link></li>
            ))}
          </ul>
        )}
      </Card>
      <form action={setEquipmentArchived}>
        <input type="hidden" name="id" value={e.id} />
        <input type="hidden" name="archive" value={e.archived_at ? "0" : "1"} />
        <button className={`${secondaryBtn} flex items-center gap-2`}>{e.archived_at ? <><ArchiveRestore size={16} aria-hidden /> Restaurer</> : <><Archive size={16} aria-hidden /> Archiver (plus de rappel)</>}</button>
      </form>
    </main>
  );
}
