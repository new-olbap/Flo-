import Link from "next/link";
import { Check, CheckCheck, MapPin, UserRoundSearch } from "lucide-react";
import Contacter from "@/components/Contacter";
import { publicUrl } from "@/lib/booking";
import { rappelAuto, rappelsAuto, texteEntretien } from "@/lib/relances";
import Card from "@/components/Card";
import { Notice, secondaryBtn } from "@/components/ui";
import { addDays, fmt, todayIn } from "@/lib/dates";
import { createClient, getSession } from "@/lib/supabase/server";
import { getTeam } from "@/lib/team";
import { markFollowUp } from "../relances/actions";
import { Echeance, codePostal, jourCourt, type Equipment } from "./Equipement";

export const metadata = { title: "Entretiens — Homeco Maintenance" };

type Row = Equipment & { customer: { id: string; first_name: string | null; last_name: string | null; address: string | null; phone: string | null; email: string | null } | null };
const PERIODES = { "": ["À prévoir (31 jours)", 31], "3mois": ["3 mois", 92], tous: ["Tous", null] } as const;
type Periode = keyof typeof PERIODES;

// Les équipements suivis et leur échéance, rangés par mois (ou par secteur), pour rappeler les clients à temps :
// dernier passage et technicien, appel noté (qui, quand), planification.
export default async function Entretiens({ searchParams }: { searchParams: Promise<{ vue?: string; tri?: string; erreur?: string; info?: string }> }) {
  const sp = await searchParams;
  const periode: Periode = sp.vue && sp.vue in PERIODES ? (sp.vue as Periode) : "";
  const secteur = sp.tri === "secteur";
  const org = (await getSession())!.organization!, today = todayIn(org.timezone);
  const formulaire = await publicUrl(`/r/${org.slug}`);
  const sb = await createClient();
  let q = sb.from("equipments").select("*, customer:customers(id, first_name, last_name, address, phone, email)").is("archived_at", null);
  const jours = PERIODES[periode][1];
  if (jours) q = q.lte("next_due_on", addDays(today, jours));
  const { data } = await q.order("next_due_on", { ascending: true, nullsFirst: false }).limit(500);
  const rows = (data ?? []) as unknown as Row[];
  const ids = rows.map((r) => r.id);

  const [autos, { data: passages }, { data: appels }, team] = ids.length ? await Promise.all([
    rappelsAuto(sb, rows),
    sb.from("appointments").select("equipment_id, starts_at, staff_id").in("equipment_id", ids).neq("status", "cancelled").order("starts_at", { ascending: false }),
    sb.from("follow_ups").select("ref_id, done_at, done_by").in("ref_id", ids).order("done_at", { ascending: false }),
    getTeam(sb),
  ]) : [new Map<string, string>(), { data: [] }, { data: [] }, []];
  const nom = new Map(team.map((m) => [m.user_id, m.name]));
  const now = new Date().toISOString();
  const prevu = new Map<string, string>(), dernier = new Map<string, { at: string; qui: string }>();
  for (const p of passages ?? []) {
    if (p.starts_at >= now) prevu.set(p.equipment_id, p.starts_at.slice(0, 10)); // trié du plus tard au plus tôt : reste le plus proche
    else if (!dernier.has(p.equipment_id)) dernier.set(p.equipment_id, { at: p.starts_at.slice(0, 10), qui: nom.get(p.staff_id) ?? "" });
  }
  const appel = new Map<string, { at: string; qui: string }>();
  for (const a of appels ?? []) if (!appel.has(a.ref_id)) appel.set(a.ref_id, { at: a.done_at, qui: (a.done_by && nom.get(a.done_by)) || "l’équipe" });

  const lieu = (r: Row) => r.site || r.customer?.address || null;
  const cle = (r: Row) => secteur ? codePostal(lieu(r)) ?? "Sans code postal"
    : !r.next_due_on ? "Sans échéance" : r.next_due_on < today ? "En retard" : fmt(r.next_due_on.slice(0, 7) + "-01", { month: "long", year: "numeric" });
  const groupes = new Map<string, Row[]>();
  for (const r of secteur ? [...rows].sort((a, b) => (codePostal(lieu(a)) ?? "99999").localeCompare(codePostal(lieu(b)) ?? "99999")) : rows)
    groupes.set(cle(r), [...(groupes.get(cle(r)) ?? []), r]);
  if (!secteur && groupes.has("En retard")) { const r = groupes.get("En retard")!; groupes.delete("En retard"); groupes.set("En retard", r); }
  const ordre = secteur ? [...groupes] : [...groupes].sort(([a], [b]) => (a === "En retard" ? -1 : b === "En retard" ? 1 : 0));

  const ici = `/entretiens?${new URLSearchParams({ ...(periode && { vue: periode }), ...(secteur && { tri: "secteur" }) })}`;
  const url = (v: string, t: string) => `/entretiens?${new URLSearchParams({ ...(v && { vue: v }), ...(t && { tri: t }) })}`;
  const pill = (on: boolean) => `px-3 py-2 text-sm font-medium ${on ? "bg-brand text-white" : "bg-surface text-muted hover:text-ink"}`;
  const aAppeler = rows.filter((r) => r.next_due_on && r.next_due_on <= addDays(today, 31) && !prevu.has(r.id)).length;

  return (
    <main className="space-y-5">
      <Card className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold">Entretiens</h1>
          <p className="text-sm text-muted">
            {aAppeler ? `${aAppeler} ${aAppeler > 1 ? "clients à rappeler" : "client à rappeler"} : échéance dans le mois et aucun rendez-vous prévu.` : "Aucun client à rappeler ce mois-ci."}{" "}
            Un mois avant l’échéance, le client reçoit aussi un SMS et un e-mail automatiques.
          </p>
        </div>
        <Notice erreur={sp.erreur} info={sp.info} />
        <div className="flex flex-wrap gap-3">
          <nav className="flex flex-wrap gap-1" aria-label="Période">
            {(Object.keys(PERIODES) as Periode[]).map((p) => (
              <Link key={p} href={url(p, secteur ? "secteur" : "")} aria-current={periode === p ? "page" : undefined} className={pill(periode === p)}>{PERIODES[p][0]}</Link>
            ))}
          </nav>
          <nav className="flex gap-1" aria-label="Tri">
            <Link href={url(periode, "")} aria-current={!secteur ? "page" : undefined} className={pill(!secteur)}>Par mois</Link>
            <Link href={url(periode, "secteur")} aria-current={secteur ? "page" : undefined} className={pill(secteur)}>Par secteur</Link>
          </nav>
        </div>
      </Card>

      {rows.length === 0 && <Card><p className="text-center text-muted">{periode === "tous" ? "Aucun équipement suivi pour l’instant. Ajoutez-en depuis une fiche client ou en signant un bon d’intervention." : "Aucune échéance sur cette période."}</p></Card>}
      {ordre.map(([k, list]) => (
        <Card key={k} className="space-y-2 p-0">
          <h2 className={`flex items-center gap-2 px-5 pt-4 font-semibold first-letter:uppercase ${k === "En retard" ? "text-accent-2" : ""}`}>
            {secteur && <MapPin size={16} aria-hidden className="text-brand" />}{k} <span className="text-sm font-normal text-muted">· {list.length}</span>
          </h2>
          <ul className="divide-y divide-line">
            {list.map((r) => {
              const c = r.customer, client = [c?.first_name, c?.last_name].filter(Boolean).join(" ") || "Client";
              const d = dernier.get(r.id), a = appel.get(r.id), auto = rappelAuto(autos.get(r.id), c);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <Link href={`/entretiens/${r.id}`} className="block font-semibold hover:underline">{r.name}{r.model && <span className="font-normal text-muted"> · {r.model}</span>}</Link>
                    <span className="block truncate text-sm text-muted"><Link href={`/clients/${r.customer_id}`} className="text-ink hover:underline">{client}</Link>{lieu(r) && ` · ${lieu(r)}`}</span>
                    <span className="block text-sm text-muted">
                      {d ? `Dernier passage le ${jourCourt(d.at)}${d.qui ? ` (${d.qui})` : ""}` : r.last_service_on ? `Dernier entretien le ${jourCourt(r.last_service_on)}` : "Aucun passage enregistré"}
                    </span>
                    {auto && <span className="block text-sm text-muted">{auto}</span>}
                    {a && <span className="flex items-center gap-1 text-sm font-medium text-brand"><CheckCheck size={14} aria-hidden />Relancé le {fmt(a.at.slice(0, 10), { day: "numeric", month: "short" })} par {a.qui}</span>}
                  </div>
                  {prevu.has(r.id) ? <span className="rounded-lg bg-brand px-2 py-0.5 text-xs font-semibold text-white">RDV le {jourCourt(prevu.get(r.id)!)}</span> : <Echeance due={r.next_due_on} today={today} />}
                  <div className="flex flex-wrap gap-2">
                    {c && r.next_due_on && !prevu.has(r.id) && <Contacter email={c.email} phone={c.phone} subject={`Votre entretien — ${org.name}`} text={texteEntretien(c, r.name, r.next_due_on, formulaire, org.name)} />}
                    {!prevu.has(r.id) && c && (
                      <form action={markFollowUp}>
                        <input type="hidden" name="kind" value="equipment" /><input type="hidden" name="ref" value={r.id} />
                        <input type="hidden" name="customer" value={c.id} /><input type="hidden" name="back" value={ici} />
                        <button className={`${secondaryBtn} flex items-center gap-2 px-3 py-1.5 text-sm`}><Check size={16} aria-hidden /> Relancé</button>
                      </form>
                    )}
                    {!prevu.has(r.id) && <Link href={`/planifier?${new URLSearchParams({ client: r.customer_id, equipement: r.id })}`} className={`${secondaryBtn} flex items-center gap-2 px-3 py-1.5 text-sm`}><UserRoundSearch size={16} aria-hidden /> Planifier</Link>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      ))}
    </main>
  );
}
