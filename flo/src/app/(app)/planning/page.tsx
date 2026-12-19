import Link from "next/link";
import Onglets from "@/components/Onglets";
import { ChevronLeft, ChevronRight, MapPin, Phone, Route } from "lucide-react";
import Card from "@/components/Card";
import { secondaryBtn } from "@/components/ui";
import { addDays, fmt, isIsoDate, startOfWeek, todayIn, weekday } from "@/lib/dates";
import { createClient, getSession } from "@/lib/supabase/server";
import { getTeam } from "@/lib/team";
import { STATUS_LABEL, type AgendaRow } from "../agenda/types";

export const metadata = { title: "Planning — Homeco Maintenance" };

type Rdv = AgendaRow & { equipement: string | null; lieu: string | null };
type Absence = { user_id: string; starts_on: string; ends_on: string; reason: string | null };

// « 4 allée des Pins, 33600 Pessac » → « Pessac »
const ville = (a: string | null) => a?.match(/\b\d{5}\s+([^,(]+)/)?.[1]?.trim() ?? null;
const duree = (min: number) => min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}` : `${min} min`;

// La semaine de l'équipe (une ligne par technicien) ou « Mon planning » (mes interventions jour par jour).
export default async function Planning({ searchParams }: { searchParams: Promise<{ semaine?: string; vue?: string }> }) {
  const sp = await searchParams;
  const session = (await getSession())!;
  const today = todayIn(session.organization!.timezone);
  const lundi = startOfWeek(isIsoDate(sp.semaine) ? sp.semaine : today);
  const dimanche = addDays(lundi, 6);
  // Les techniciens arrivent sur leur planning ; le bureau sur celui de l'équipe.
  const moi = sp.vue ? sp.vue === "moi" : session.role === "member";

  const sb = await createClient();
  const [{ data }, team, { data: regles }, { data: absences }] = await Promise.all([
    sb.rpc("agenda", { p_from: lundi, p_to: dimanche }),
    getTeam(sb),
    sb.from("availability_rules").select("user_id, weekday"),
    sb.from("time_off").select("user_id, starts_on, ends_on, reason").lte("starts_on", dimanche).gte("ends_on", lundi),
  ]);
  const rows = ((data ?? []) as AgendaRow[]).filter((a) => a.status !== "cancelled" && (!moi || a.staff_id === session.user.id));
  const { data: eqs } = rows.length
    ? await sb.from("appointments").select("id, equipment:equipments(name, site)").in("id", rows.map((a) => a.id)).not("equipment_id", "is", null)
    : { data: [] };
  const eq = new Map((eqs ?? []).map((x) => [x.id as string, x.equipment as unknown as { name: string; site: string | null } | null]));
  const rdv: Rdv[] = rows.map((a) => ({ ...a, equipement: eq.get(a.id)?.name ?? null, lieu: eq.get(a.id)?.site || a.customer_address }));

  const travaille = new Set((regles ?? []).map((r) => `${r.user_id}|${r.weekday}`));
  // Une ligne par personne qui intervient (des horaires) ou qui a une intervention cette semaine.
  const techs = team.filter((m) => (moi ? m.user_id === session.user.id : (regles ?? []).some((r) => r.user_id === m.user_id) || rdv.some((a) => a.staff_id === m.user_id)))
    .sort((x, y) => x.name.localeCompare(y.name, "fr"));
  const jours = Array.from({ length: 7 }, (_, i) => addDays(lundi, i))
    .filter((d) => weekday(d) < 7 || rdv.some((a) => a.day === d)); // le dimanche seulement s'il y a une intervention
  const absent = (u: string, d: string) => ((absences ?? []) as Absence[]).find((x) => x.user_id === u && x.starts_on <= d && x.ends_on >= d);
  const de = (u: string, d: string) => rdv.filter((a) => a.staff_id === u && a.day === d);
  const url = (semaine: string, vue = moi ? "moi" : "equipe") => `/planning?semaine=${semaine}&vue=${vue}`;
  const pill = (on: boolean) => `px-3 py-2 text-sm font-medium ${on ? "bg-brand text-white" : "bg-surface text-muted hover:text-ink"}`;

  const Carte = ({ a, detail = false }: { a: Rdv; detail?: boolean }) => (
    <Link href={`/agenda/${a.id}`} className={`block rounded-lg border-l-4 bg-white p-2 text-xs shadow-sm hover:shadow ${a.status === "pending" ? "border-accent-2" : "border-brand"}`}>
      <span className="flex items-baseline justify-between gap-2"><strong className="text-sm">{a.start_time}</strong><span className="text-muted">{duree(a.duration_minutes)}</span></span>
      <span className="block truncate font-semibold">{a.customer_name ?? "Sans client"}</span>
      <span className="block truncate text-muted">{[a.equipement ?? a.service_name, ville(a.lieu)].filter(Boolean).join(" · ") || "—"}</span>
      {a.status === "pending" && <span className="mt-1 inline-block font-semibold text-accent-2">{STATUS_LABEL.pending}</span>}
      {detail && a.lieu && <span className="mt-1 flex items-center gap-1 text-muted"><MapPin size={12} aria-hidden />{a.lieu}</span>}
    </Link>
  );

  return (
    <main className="space-y-5">
      <Onglets groupe="planning" actif="/planning" />
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{moi ? "Mon planning" : "Planning de l’équipe"}</h1>
            <p className="text-sm text-muted">Semaine du {fmt(lundi, { day: "numeric", month: "long" })} au {fmt(dimanche, { day: "numeric", month: "long", year: "numeric" })} · {rdv.length} {rdv.length > 1 ? "interventions" : "intervention"}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <nav className="flex gap-1" aria-label="Vue">
              <Link href={url(lundi, "equipe")} aria-current={!moi ? "page" : undefined} className={pill(!moi)}>Équipe</Link>
              <Link href={url(lundi, "moi")} aria-current={moi ? "page" : undefined} className={pill(moi)}>Mon planning</Link>
            </nav>
            <Link href={url(addDays(lundi, -7))} aria-label="Semaine précédente" className={`${secondaryBtn} px-3`}><ChevronLeft size={18} aria-hidden /></Link>
            <Link href={url(startOfWeek(today))} className={secondaryBtn}>Cette semaine</Link>
            <Link href={url(addDays(lundi, 7))} aria-label="Semaine suivante" className={`${secondaryBtn} px-3`}><ChevronRight size={18} aria-hidden /></Link>
          </div>
        </div>
      </Card>

      {moi ? (
        <div className="space-y-3">
          {jours.map((d) => {
            const list = de(session.user.id, d), abs = absent(session.user.id, d);
            return (
              <Card key={d} className={`space-y-3 ${d === today ? "ring-2 ring-brand/40" : ""}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold first-letter:uppercase">{d === today ? "Aujourd’hui · " : ""}{fmt(d, { weekday: "long", day: "numeric", month: "long" })}</h2>
                  {d === today && list.length > 0 && <Link href="/tournee" className={`${secondaryBtn} flex items-center gap-2 text-sm`}><Route size={16} aria-hidden /> Tournée du jour</Link>}
                </div>
                {abs ? <p className="text-sm text-muted">Absent{abs.reason ? ` : ${abs.reason}` : ""}</p>
                  : list.length === 0 ? <p className="text-sm text-muted">Aucune intervention.</p> : (
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {list.map((a) => (
                      <li key={a.id} className="space-y-1">
                        <Carte a={a} detail />
                        {a.customer_phone && <a href={`tel:${a.customer_phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 px-2 text-xs text-brand"><Phone size={12} aria-hidden />{a.customer_phone}</a>}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      ) : techs.length === 0 ? (
        <Card><p className="text-center text-muted">Aucun technicien : renseignez leurs horaires dans <Link href="/equipe" className="text-brand underline">Équipe</Link>.</p></Card>
      ) : (
        <Card className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] table-fixed border-collapse text-left">
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className="sticky left-0 z-10 w-40 bg-white p-3 text-sm font-semibold">Technicien</th>
                  {jours.map((d) => (
                    <th key={d} scope="col" className={`p-3 text-sm font-semibold first-letter:uppercase ${d === today ? "bg-brand/10 text-brand" : ""}`}>
                      {fmt(d, { weekday: "short", day: "numeric" })}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {techs.map((m) => {
                  const semaine = rdv.filter((a) => a.staff_id === m.user_id);
                  const minutes = semaine.reduce((s, a) => s + a.duration_minutes, 0);
                  return (
                    <tr key={m.user_id} className="border-b border-line align-top last:border-0">
                      <th scope="row" className="sticky left-0 z-10 bg-white p-3 text-left">
                        <span className="block font-semibold">{m.name}</span>
                        <span className="block text-xs font-normal text-muted">{semaine.length ? `${semaine.length} interv. · ${duree(minutes)}` : "Aucune intervention"}</span>
                      </th>
                      {jours.map((d) => {
                        const list = de(m.user_id, d), abs = absent(m.user_id, d);
                        return (
                          <td key={d} className={`space-y-1.5 p-1.5 ${d === today ? "bg-brand/5" : ""}`}>
                            {abs ? <span className="block rounded-lg bg-surface p-2 text-xs text-muted">Absent{abs.reason ? ` · ${abs.reason}` : ""}</span>
                              : list.map((a) => <Carte key={a.id} a={a} />)}
                            {!abs && list.length === 0 && (travaille.has(`${m.user_id}|${weekday(d)}`)
                              ? <span className="sr-only">Libre</span> : <span className="block p-2 text-xs text-muted/70">Repos</span>)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </main>
  );
}
