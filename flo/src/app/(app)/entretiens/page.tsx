import Link from "next/link";
import { CalendarPlus, MapPin, UserRoundSearch } from "lucide-react";
import Card from "@/components/Card";
import { Notice, secondaryBtn } from "@/components/ui";
import { addDays, todayIn } from "@/lib/dates";
import { createClient, getSession } from "@/lib/supabase/server";
import { Echeance, codePostal, jourCourt, type Equipment } from "./Equipement";

export const metadata = { title: "Entretiens — Homeco Maintenance" };

type Row = Equipment & { customer: { id: string; first_name: string | null; last_name: string | null; address: string | null } | null };

// Tous les équipements suivis, par échéance ou par secteur (code postal), pour planifier les tournées d'entretien.
export default async function Entretiens({ searchParams }: { searchParams: Promise<{ vue?: string; tri?: string; erreur?: string; info?: string }> }) {
  const sp = await searchParams;
  const tous = sp.vue === "tous", secteur = sp.tri === "secteur";
  const today = todayIn((await getSession())!.organization!.timezone);
  const sb = await createClient();
  let q = sb.from("equipments").select("*, customer:customers(id, first_name, last_name, address)").is("archived_at", null);
  if (!tous) q = q.lte("next_due_on", addDays(today, 31));
  const { data } = await q.order("next_due_on", { ascending: true, nullsFirst: false }).limit(500);
  const rows = (data ?? []) as unknown as Row[];
  // Rendez-vous déjà prévus sur ces équipements
  const { data: prevus } = await sb.from("appointments").select("equipment_id, starts_at").in("equipment_id", rows.map((r) => r.id))
    .neq("status", "cancelled").gte("starts_at", new Date().toISOString()).order("starts_at");
  const rdv = new Map<string, string>();
  for (const p of prevus ?? []) if (!rdv.has(p.equipment_id)) rdv.set(p.equipment_id, p.starts_at.slice(0, 10));

  const lieu = (r: Row) => r.site || r.customer?.address || null;
  const groupes = new Map<string, Row[]>();
  for (const r of secteur ? [...rows].sort((a, b) => (codePostal(lieu(a)) ?? "99999").localeCompare(codePostal(lieu(b)) ?? "99999")) : rows) {
    const k = secteur ? codePostal(lieu(r)) ?? "Sans code postal" : "";
    groupes.set(k, [...(groupes.get(k) ?? []), r]);
  }
  const url = (v: string, t: string) => `/entretiens?${new URLSearchParams({ ...(v && { vue: v }), ...(t && { tri: t }) })}`;
  const pill = (on: boolean) => `px-3 py-2 text-sm font-medium ${on ? "bg-brand text-white" : "bg-surface text-muted hover:text-ink"}`;

  return (
    <main className="space-y-5">
      <Card className="space-y-4">
        <h1 className="text-2xl font-bold">Entretiens</h1>
        <p className="text-sm text-muted">Les équipements suivis chez vos clients et leur prochaine échéance. Un mois avant, le client reçoit un rappel (SMS et/ou e-mail) — sauf si un rendez-vous est déjà prévu. Ajoutez un équipement depuis la fiche du client.</p>
        <Notice erreur={sp.erreur} info={sp.info} />
        <div className="flex flex-wrap gap-3">
          <nav className="flex gap-1" aria-label="Période">
            <Link href={url("", sp.tri ?? "")} aria-current={!tous ? "page" : undefined} className={pill(!tous)}>À prévoir (31 jours)</Link>
            <Link href={url("tous", sp.tri ?? "")} aria-current={tous ? "page" : undefined} className={pill(tous)}>Tous</Link>
          </nav>
          <nav className="flex gap-1" aria-label="Tri">
            <Link href={url(sp.vue ?? "", "")} aria-current={!secteur ? "page" : undefined} className={pill(!secteur)}>Par échéance</Link>
            <Link href={url(sp.vue ?? "", "secteur")} aria-current={secteur ? "page" : undefined} className={pill(secteur)}>Par secteur</Link>
          </nav>
        </div>
      </Card>

      {rows.length === 0 && <Card><p className="text-center text-muted">{tous ? "Aucun équipement suivi pour l’instant. Ajoutez-en depuis une fiche client." : "Aucun entretien à prévoir dans les 31 jours."}</p></Card>}
      {[...groupes].map(([k, list]) => (
        <Card key={k || "tous"} className="space-y-2 p-0">
          {k && <h2 className="flex items-center gap-2 px-5 pt-4 font-semibold"><MapPin size={16} aria-hidden className="text-brand" />{k} <span className="text-sm font-normal text-muted">· {list.length}</span></h2>}
          <ul className="divide-y divide-line">
            {list.map((r) => {
              const c = r.customer, nom = [c?.first_name, c?.last_name].filter(Boolean).join(" ") || "Client";
              const plan = `/planifier?${new URLSearchParams({ client: r.customer_id, equipement: r.id })}`;
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                  <Link href={`/entretiens/${r.id}`} className="min-w-0 flex-1 hover:underline">
                    <span className="block font-semibold">{r.name}{r.model && <span className="font-normal text-muted"> · {r.model}</span>}</span>
                    <span className="block truncate text-sm text-muted">{nom}{lieu(r) && ` · ${lieu(r)}`}{r.last_service_on && ` · dernier entretien ${jourCourt(r.last_service_on)}`}</span>
                  </Link>
                  {rdv.has(r.id) ? <span className="bg-surface px-2 py-0.5 text-xs font-semibold">RDV le {jourCourt(rdv.get(r.id)!)}</span> : <Echeance due={r.next_due_on} today={today} />}
                  {!rdv.has(r.id) && (
                    <Link href={plan} className={`${secondaryBtn} flex items-center gap-2 px-3 py-1.5`}><UserRoundSearch size={16} aria-hidden /> Planifier</Link>
                  )}
                  <Link href={`/agenda/nouveau?client=${r.customer_id}&equipement=${r.id}`} aria-label={`Créer le rendez-vous pour ${r.name}`} className="p-2 text-muted hover:text-ink"><CalendarPlus size={18} aria-hidden /></Link>
                </li>
              );
            })}
          </ul>
        </Card>
      ))}
    </main>
  );
}
