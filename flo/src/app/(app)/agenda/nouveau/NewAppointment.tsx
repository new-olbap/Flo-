import { Notice } from "@/components/ui";
import { isIsoDate, todayIn } from "@/lib/dates";
import { isUuid } from "@/lib/form";
import { createClient, getSession } from "@/lib/supabase/server";
import { getTeam } from "@/lib/team";
import AppointmentForm from "../AppointmentForm";
import { formOptions } from "../options";

export type NewSP = Partial<Record<"client" | "service" | "staff" | "date" | "time" | "duration" | "notes" | "equipement" | "demande" | "devis" | "erreur" | "info", string>>;

// Formulaire de création, affiché en page (/agenda/nouveau) ou en fenêtre par-dessus l'écran courant.
export default async function NewAppointment({ sp, inModal = false }: { sp: NewSP; inModal?: boolean }) {
  const session = (await getSession())!;
  const sb = await createClient();
  const [opts, team, { data: eq }, { data: q }] = await Promise.all([formOptions(sb), getTeam(sb),
    sp.equipement && isUuid(sp.equipement) ? sb.from("equipments").select("id, name, model").eq("id", sp.equipement).maybeSingle() : Promise.resolve({ data: null }),
    sp.devis && isUuid(sp.devis) ? sb.from("quotes").select("id, number, title").eq("id", sp.devis).maybeSingle() : Promise.resolve({ data: null })]);
  const devis = q ? [q.id, `n° ${q.number} : ${q.title}`] as [string, string] : undefined;
  const equipment = eq ? [eq.id, [eq.name, eq.model].filter(Boolean).join(" · ")] as [string, string] : undefined;
  const values = {
    client: sp.client ?? "", service: sp.service ?? "", staff: sp.staff ?? session.user.id,
    date: isIsoDate(sp.date) ? sp.date : todayIn(session.organization!.timezone),
    time: sp.time ?? "09:00", duration: sp.duration ?? "", notes: sp.notes ?? (devis ? `Devis ${devis[1]}` : ""),
  };
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Nouveau rendez-vous</h1>
      <Notice erreur={sp.erreur} info={sp.info} />
      <AppointmentForm values={values} team={team} {...opts} equipment={equipment} devis={devis} demande={sp.demande && isUuid(sp.demande) ? sp.demande : undefined} cancelHref={inModal ? undefined : `/agenda?date=${values.date}`} />
    </div>
  );
}
