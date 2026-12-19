import Link from "next/link";
import { CalendarPlus, FileText, Home, MapPin, TriangleAlert } from "lucide-react";
import Card from "@/components/Card";
import { Field, Select, primaryBtn, secondaryBtn } from "@/components/ui";
import { classer, type Arret } from "@/lib/affectation";
import { addDays, fmt, isIsoDate, todayIn } from "@/lib/dates";
import { isUuid } from "@/lib/form";
import { createClient, getSession } from "@/lib/supabase/server";
import { getTeam } from "@/lib/team";
import { geocode, type Point } from "@/lib/tournee";
import { formOptions } from "../agenda/options";
import type { AgendaRow } from "../agenda/types";

export const metadata = { title: "Planifier — Homeco Maintenance" };

type SP = { client?: string; equipement?: string; demande?: string; devis?: string; adresse?: string; duree?: string; du?: string };
const DUREES = [30, 45, 60, 90, 120, 180, 240].map((m): [string, string] => [String(m), m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ""}`]);
const hm = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// Géocode des adresses (sans doublon), 10 à la fois pour ménager le service de l'IGN.
async function geocodeAll(addresses: string[]) {
  const uniq = [...new Set(addresses.filter(Boolean))], out = new Map<string, Point | null>();
  for (let i = 0; i < uniq.length; i += 10) {
    const part = uniq.slice(i, i + 10);
    (await Promise.all(part.map(geocode))).forEach((p, j) => out.set(part[j], p));
  }
  return out;
}

// Le bureau choisit un client (et l'équipement ou la demande), Homeco propose le technicien pour qui l'intervention
// s'intègre le mieux : créneau libre, trajet depuis le rendez-vous d'avant (ou son domicile), détour ajouté à sa tournée.
export default async function Planifier({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const session = (await getSession())!, org = session.organization!;
  const today = todayIn(org.timezone);
  const sb = await createClient();
  const client = sp.client && isUuid(sp.client) ? sp.client : "";
  const equipement = sp.equipement && isUuid(sp.equipement) ? sp.equipement : "";
  const demande = sp.demande && isUuid(sp.demande) ? sp.demande : "";
  const devis = sp.devis && isUuid(sp.devis) ? sp.devis : "";
  const [{ customers }, { data: c }, { data: e }, { data: o }, { data: q }] = await Promise.all([
    formOptions(sb),
    client ? sb.from("customers").select("first_name, last_name, address").eq("id", client).maybeSingle() : Promise.resolve({ data: null }),
    equipement ? sb.from("equipments").select("name, site").eq("id", equipement).maybeSingle() : Promise.resolve({ data: null }),
    sb.from("organizations").select("address").eq("id", org.id).single(),
    devis ? sb.from("quotes").select("number, title").eq("id", devis).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const adresse = (sp.adresse ?? "").trim().slice(0, 300) || e?.site || c?.address || "";
  const duree = DUREES.some(([v]) => v === sp.duree) ? Number(sp.duree) : 60;
  const du = isIsoDate(sp.du) && sp.du >= today ? sp.du : addDays(today, 1);

  let resultat: React.ReactNode = null;
  if (client && adresse) {
    const chantier = await geocode(adresse);
    if (!chantier) resultat = <Alerte>Adresse introuvable : précisez-la (numéro, rue, code postal, ville).</Alerte>;
    else {
      const [{ data: slots, error }, team, { data: homes }, { data: rdv }, { data: regles }] = await Promise.all([
        sb.rpc("free_slots", { p_from: du, p_days: 7, p_minutes: duree }),
        getTeam(sb),
        sb.from("staff_homes").select("user_id, address"), // visibles : les siens, ou tous pour le propriétaire et les administrateurs
        sb.rpc("agenda", { p_from: du, p_to: addDays(du, 6) }),
        sb.from("availability_rules").select("user_id"),
      ]);
      // Seuls ceux qui ont des horaires d'intervention comptent (le bureau, sans horaires, n'est pas un technicien).
      const techs = team.filter((m) => (regles ?? []).some((r) => r.user_id === m.user_id));
      const jour = ((rdv ?? []) as AgendaRow[]).filter((a) => a.status !== "cancelled");
      // Lieu d'un rendez-vous : le site de l'équipement s'il y en a un, sinon l'adresse du client.
      const { data: sites } = await sb.from("appointments").select("id, equipment:equipments(site)").in("id", jour.map((a) => a.id)).not("equipment_id", "is", null);
      const site = new Map((sites ?? []).map((s) => [s.id as string, (s.equipment as unknown as { site: string | null } | null)?.site ?? null]));
      const lieu = (a: AgendaRow) => site.get(a.id) || a.customer_address || "";
      const depot = o?.address?.trim() || "";
      const points = await geocodeAll([depot, ...(homes ?? []).map((h) => h.address as string), ...jour.map(lieu)]);
      const homeOf = new Map((homes ?? []).map((h) => [h.user_id as string, h.address as string]));
      const domiciles = new Map(team.map((m) => [m.user_id, points.get(homeOf.get(m.user_id) ?? depot) ?? null]));
      const arrets = new Map<string, Arret[]>();
      for (const a of jour.sort((x, y) => x.start_time.localeCompare(y.start_time))) {
        const k = `${a.staff_id}|${a.day}`;
        arrets.set(k, [...(arrets.get(k) ?? []), { debut: hm(a.start_time), fin: hm(a.end_time), p: points.get(lieu(a)) ?? null, label: `RDV ${a.customer_name ?? "sans client"} (${a.start_time})` }]);
      }
      const list = classer(((slots ?? []) as { user_id: string; slot_day: string; slot_time: string }[]).map((s) => ({ user_id: s.user_id, day: s.slot_day, time: s.slot_time })),
        chantier, duree, arrets, domiciles);
      const nom = new Map(team.map((m) => [m.user_id, m.name]));
      const sansDomicile = (session.role === "owner" || session.role === "admin") ? techs.filter((m) => !homeOf.has(m.user_id)).map((m) => m.name) : [];
      const sansHoraires = techs.filter((m) => !(slots ?? []).some((s: { user_id: string }) => s.user_id === m.user_id)).map((m) => m.name);
      resultat = (
        <>
          {error && <Alerte>Calcul impossible pour l’instant (migration 0023 appliquée ?).</Alerte>}
          {sansDomicile.length > 0 && <Alerte>Domicile non renseigné pour {sansDomicile.join(", ")} : leur journée part de l’adresse de l’entreprise. <Link href="/equipe" className="underline">Renseigner dans Équipe</Link>.</Alerte>}
          {sansHoraires.length > 0 && <p className="text-sm text-muted">Aucun créneau libre du {fmt(du, { day: "numeric", month: "long" })} au {fmt(addDays(du, 6), { day: "numeric", month: "long" })} pour : {sansHoraires.join(", ")} (horaires, absences ou planning plein).</p>}
          {list.length === 0 && !error && <Card><p className="text-center text-muted">Aucun créneau ne convient sur ces 7 jours. Essayez une autre semaine ou une durée plus courte.</p></Card>}
          {list.map((p, i) => {
            const params = new URLSearchParams({ client, staff: p.user_id, date: p.day, time: p.time, duration: String(duree), ...(equipement && { equipement }), ...(demande && { demande }), ...(devis && { devis }) });
            return (
              <Card key={`${p.user_id}${p.day}${p.time}`} className={`flex flex-wrap items-center gap-4 ${i === 0 ? "border-brand/50 ring-1 ring-brand/30" : ""}`}>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <strong className="text-lg">{nom.get(p.user_id) ?? "Technicien"}</strong>
                    {i === 0 && <span className="bg-brand px-2 py-0.5 text-xs font-semibold text-white">Recommandé</span>}
                  </p>
                  <p className="font-medium first-letter:uppercase">{fmt(p.day, { weekday: "long", day: "numeric", month: "long" })} · {p.time} – {hhmm(hm(p.time) + duree)}</p>
                  <p className="text-sm text-muted">
                    <strong className="text-ink">{p.detour < 0.5 ? "Sur son trajet" : `+${p.detour.toFixed(1).replace(".", ",")} km de détour`}</strong>
                    {" · "}~{p.trajetAvant} min depuis {p.depuis} · ensuite : {p.ensuite}
                  </p>
                </div>
                <Link href={`/agenda/nouveau?${params}`} className={`${i === 0 ? primaryBtn : secondaryBtn} flex items-center gap-2`}><CalendarPlus size={18} aria-hidden /> Choisir</Link>
              </Card>
            );
          })}
          {list.length > 0 && <p className="text-xs text-muted">Trajets estimés à vol d’oiseau (× 1,3 à 45 km/h) : une aide à la décision, le bureau garde la main. Les rendez-vous sans adresse lisible ne comptent pas dans le calcul.</p>}
        </>
      );
    }
  }

  return (
    <main className="space-y-5">
      <Card className="space-y-4">
        <h1 className="text-2xl font-bold">Planifier une intervention</h1>
        <p className="text-sm text-muted">Homeco propose le technicien pour qui l’intervention s’intègre le mieux : un créneau libre dans ses horaires, le temps d’arriver depuis son rendez-vous précédent (ou son domicile) et d’aller au suivant, et le moins de détour.</p>
        {e && <p className="flex items-center gap-2 bg-brand/10 px-4 py-2 text-sm text-brand"><MapPin size={16} aria-hidden />Équipement : <strong>{e.name}</strong></p>}
        {q && <p className="flex items-center gap-2 bg-brand/10 px-4 py-2 text-sm text-brand"><FileText size={16} aria-hidden />Devis signé n° {q.number} : <strong>{q.title}</strong></p>}
        <form className="grid gap-4 sm:grid-cols-2">
          {equipement && <input type="hidden" name="equipement" value={equipement} />}
          {demande && <input type="hidden" name="demande" value={demande} />}
          {devis && <input type="hidden" name="devis" value={devis} />}
          <Select label="Client" name="client" required defaultValue={client} options={[["", "Choisir…"], ...customers]} />
          <Field label="Adresse de l’intervention" name="adresse" defaultValue={adresse} maxLength={300} placeholder="Laisser vide : adresse du site ou du client" />
          <Select label="Durée de l’intervention" name="duree" defaultValue={String(duree)} options={DUREES} />
          <Field label="À partir du" name="du" type="date" min={today} defaultValue={du} />
          <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
            <button className={primaryBtn}>Trouver le technicien</button>
            <Link href={`/agenda/nouveau${client ? `?client=${client}` : ""}`} className="text-sm text-muted underline hover:text-ink">ou créer le rendez-vous directement</Link>
          </div>
        </form>
        {client && !adresse && <Alerte>Ce client n’a pas d’adresse : indiquez celle de l’intervention.</Alerte>}
        {!depotHint(o?.address) && <p className="flex items-center gap-2 text-xs text-muted"><Home size={14} aria-hidden />Astuce : renseignez l’adresse de l’entreprise (Paramètres) et le domicile de chaque technicien (Équipe).</p>}
      </Card>
      {resultat}
    </main>
  );
}

const depotHint = (a: string | null | undefined) => !!a?.trim();
function Alerte({ children }: { children: React.ReactNode }) {
  return <p className="flex items-start gap-2 bg-accent-2/10 px-4 py-3 text-sm text-accent-2"><TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0" /><span>{children}</span></p>;
}
