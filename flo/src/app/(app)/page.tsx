import Link from "next/link";
import { ArrowRight, BellRing, CalendarCheck, CircleCheck, FileSignature, Inbox, PhoneCall, Receipt } from "lucide-react";
import Card from "@/components/Card";
import { secondaryBtn } from "@/components/ui";
import { addDays, fmt, nowTimeIn, todayIn } from "@/lib/dates";
import { after } from "next/server";
import { suiteDevis } from "@/lib/bureau";
import { syncNewMail } from "@/lib/mail-sync";
import { aFaire, nomClient, relances } from "@/lib/relances";
import { createClient, getSession } from "@/lib/supabase/server";
import { STATUS_LABEL, type AgendaRow } from "./agenda/types";

type Nom = { first_name: string | null; last_name: string | null } | null;
type Item = { href: string; label: string; detail: string };
type Groupe = { titre: string; icon: React.ReactNode; vide: string; items: Item[]; tout: string; total?: number };

const nom = (c: Nom) => [c?.first_name, c?.last_name].filter(Boolean).join(" ") || "Client";
const jour = (iso: string) => fmt(iso.slice(0, 10), { day: "numeric", month: "short" });

// L'écran d'accueil du bureau : tout ce qui attend une action, du plus urgent au moins urgent, avec un lien direct.
export default async function Dashboard() {
  const session = (await getSession())!;
  const org = session.organization!;
  const today = todayIn(org.timezone), now = nowTimeIn(org.timezone);
  const sb = await createClient();
  after(() => syncNewMail(sb, session.user.id, org.name)); // nouveaux e-mails lus par l'IA, après l'affichage

  const [{ data }, { data: demandes }, { data: signes }, { data: passages }, { data: factures }, sections] = await Promise.all([
    sb.rpc("agenda", { p_from: today, p_to: addDays(today, 60) }),
    sb.from("requests").select("id, created_at, kind, customer:customers(first_name, last_name)").eq("status", "new").order("created_at").limit(100),
    sb.from("quotes").select("id, number, title, signed_at, created_at, customer:customers(first_name, last_name)").eq("status", "accepted").order("created_at").limit(200),
    sb.from("appointments").select("id, quote_id, ends_at").not("quote_id", "is", null).neq("status", "cancelled"), // migration 0024
    sb.from("invoices").select("quote_id").not("quote_id", "is", null),
    relances(sb, org),
  ]);
  // SAV sans devis : bon signé ces 90 derniers jours, ni facture ni « pas à facturer » (migration 0025).
  const [{ data: sav }, { data: savFactures }] = await Promise.all([
    sb.from("appointments").select("id, starts_at, customer:customers(first_name, last_name), interventions!inner(report)")
      .is("quote_id", null).eq("no_invoice", false).neq("status", "cancelled").not("customer_id", "is", null)
      .gte("starts_at", new Date(Date.now() - 90 * 864e5).toISOString()).order("starts_at").limit(100),
    sb.from("invoices").select("appointment_id").not("appointment_id", "is", null),
  ]);
  const facturees = new Set((savFactures ?? []).map((f) => f.appointment_id as string));
  const savAFacturer = ((sav ?? []) as unknown as { id: string; starts_at: string; customer: Nom; interventions: { report: string }[] | { report: string } }[])
    .filter((r) => !facturees.has(r.id));
  const all = ((data ?? []) as AgendaRow[]).filter((a) => a.status !== "cancelled");
  const pending = all.filter((a) => a.status === "pending" && a.day >= today);
  const duJour = all.filter((a) => a.day === today);
  // fin < début = le rendez-vous se termine après minuit
  const upcoming = all.filter((a) => a.day > today || (a.day === today && (a.end_time > now || a.end_time < a.start_time))).slice(0, 6);
  // Rendez-vous confirmés d'aujourd'hui dont le rappel SMS de la veille n'est pas parti (échec d'envoi, panne) : le bureau appelle.
  // Seulement ceux qui existaient déjà au passage du rappel (la veille à 16 h UTC, vercel.json).
  const aVenir = duJour.filter((a) => a.status === "confirmed" && a.start_time > now);
  const { data: sansRappel } = aVenir.length ? await sb.from("appointments").select("id, customers!inner(phone), organizations!inner(sms_reminders)")
    .in("id", aVenir.map((a) => a.id)).is("reminder_sent_at", null).lt("created_at", `${addDays(today, -1)}T16:00:00Z`)
    .not("customers.phone", "is", null).eq("organizations.sms_reminders", true) : { data: [] };
  const nonPrevenus = new Set((sansRappel ?? []).map((r) => r.id as string));
  type Q = { id: string; number: number; title: string; signed_at: string | null; created_at: string; customer: Nom };
  const { aPlanifier, aFacturer } = suiteDevis((signes ?? []) as unknown as Q[], (passages ?? []) as { id: string; quote_id: string; ends_at: string }[],
    new Set((factures ?? []).map((f) => f.quote_id as string)));
  const nbRelances = aFaire(sections);

  const groupes: Groupe[] = [
    ...(nonPrevenus.size ? [{ titre: "Clients à appeler : rappel SMS non parti", icon: <PhoneCall size={18} aria-hidden />, vide: "", tout: "/agenda",
      items: aVenir.filter((a) => nonPrevenus.has(a.id)).map((a) => ({ href: `/agenda/${a.id}`, label: a.customer_name ?? "Client", detail: `Aujourd’hui à ${a.start_time} · n’a pas reçu de rappel` })) }] : []),
    { titre: "Demandes à traiter", icon: <Inbox size={18} aria-hidden />, vide: "Aucune nouvelle demande.", tout: "/demandes",
      items: ((demandes ?? []) as unknown as { id: string; created_at: string; kind: string | null; customer: Nom }[]).map((r) => ({
        href: "/demandes", label: nom(r.customer), detail: `${r.kind === "sav" ? "SAV" : r.kind === "entretien" ? "Entretien" : "Demande"} · reçue le ${jour(r.created_at)}` })) },
    { titre: "Relances à faire", icon: <BellRing size={18} aria-hidden />, vide: "Tout est relancé.", tout: "/relances", total: nbRelances,
      items: sections.flatMap((s) => s.rows.filter((r) => !r.enPause).map((r) => ({
        href: s.kind === "equipment" ? "/entretiens" : "/relances", label: nomClient(r.c) || "Client", detail: r.why }))) },
    { titre: "Devis signés à planifier", icon: <FileSignature size={18} aria-hidden />, vide: "Tous les devis signés ont une intervention.", tout: "/devis",
      items: aPlanifier.map((q) => ({ href: `/devis/${q.id}`, label: nom(q.customer), detail: `Devis n° ${q.number} · ${q.title} · signé le ${jour(q.signed_at ?? q.created_at)}` })) },
    { titre: "Interventions à facturer", icon: <Receipt size={18} aria-hidden />, vide: "Rien à facturer.", tout: "/factures",
      items: [
        ...aFacturer.map(({ devis: q, rdv }) => ({ href: `/agenda/${rdv}`, label: nom(q.customer), detail: `Devis n° ${q.number} · ${q.title}` })),
        ...savAFacturer.map((r) => ({ href: `/agenda/${r.id}/facture`, label: nom(r.customer), detail: `Sans devis · intervention du ${jour(r.starts_at)}` })),
      ] },
    { titre: "Rendez-vous à confirmer", icon: <CalendarCheck size={18} aria-hidden />, vide: "Aucun rendez-vous en attente.", tout: "/agenda",
      items: pending.map((a) => ({ href: `/agenda/${a.id}`, label: a.customer_name ?? "Sans client", detail: `${fmt(a.day, { weekday: "short", day: "numeric", month: "short" })} à ${a.start_time}` })) },
  ];
  const total = groupes.reduce((n, g) => n + (g.total ?? g.items.length), 0);
  const dayLabel = (d: string) => d === today ? "Aujourd’hui" : d === addDays(today, 1) ? "Demain" : fmt(d, { weekday: "short", day: "numeric", month: "short" });

  return (
    <main className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <Card className="flex flex-wrap items-end justify-between gap-4 lg:col-span-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Bonjour{session.firstName ? `, ${session.firstName}` : ""}</h1>
          <p className="mt-1 font-medium text-muted">
            {total ? `${total} ${total > 1 ? "choses attendent" : "chose attend"} une action.` : "Tout est à jour."} {duJour.length} {duJour.length > 1 ? "interventions" : "intervention"} aujourd’hui.
          </p>
        </div>
        <Link href="/planning" className={`${secondaryBtn} flex items-center gap-1`}>Planning de la semaine <ArrowRight size={16} aria-hidden /></Link>
      </Card>

      <Card className="space-y-1 lg:col-span-2">
        <h2 className="mb-2 text-lg font-semibold">À faire</h2>
        {groupes.map((g) => {
          const n = g.total ?? g.items.length;
          return (
            <section key={g.titre} className="border-t border-line py-3 first-of-type:border-0">
              <div className="flex items-center gap-2">
                <span className={n ? "text-brand" : "text-muted"}>{n ? g.icon : <CircleCheck size={18} aria-hidden />}</span>
                <h3 className={`flex-1 font-semibold ${n ? "" : "text-muted"}`}>{g.titre}</h3>
                {n > 0 && <span className="rounded-full bg-accent-2 px-2 text-xs font-bold text-white">{n}</span>}
              </div>
              {n === 0 ? <p className="ml-7 text-sm text-muted">{g.vide}</p> : (
                <ul className="ml-7 mt-2 space-y-1.5">
                  {g.items.slice(0, 3).map((it, i) => (
                    <li key={i}>
                      <Link href={it.href} className="lift flex items-baseline gap-2 rounded-lg bg-surface px-3 py-2 text-sm">
                        <span className="shrink-0 font-semibold">{it.label}</span>
                        <span className="truncate text-muted">{it.detail}</span>
                      </Link>
                    </li>
                  ))}
                  {n > 3 && <li><Link href={g.tout} className="text-sm text-brand hover:underline">Voir les {n - 3} autres</Link></li>}
                </ul>
              )}
            </section>
          );
        })}
      </Card>

      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Prochaines interventions</h2>
          <Link href="/tournee" className="text-sm text-brand hover:underline">Tournée</Link>
        </div>
        {upcoming.length === 0 ? (
          <p className="text-sm text-muted">Aucune intervention à venir. <Link href="/planifier" className="text-brand underline">En planifier une</Link></p>
        ) : (
          <ul className="space-y-2">
            {upcoming.map((a) => (
              <li key={a.id}>
                <Link href={`/agenda/${a.id}`} className="lift flex items-center gap-3 rounded-lg border border-transparent bg-surface p-3">
                  <span className="w-16 shrink-0 text-xs text-muted first-letter:uppercase">{dayLabel(a.day)}<span className="block text-sm font-bold text-ink">{a.start_time}</span></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{a.customer_name ?? "Sans client"}</span>
                    <span className="block truncate text-xs text-muted">{[a.service_name, a.staff_name].filter(Boolean).join(" · ")}</span>
                  </span>
                  {a.status === "pending" && <span className="shrink-0 bg-accent-2/15 px-2 py-0.5 text-xs font-semibold text-accent-2">{STATUS_LABEL.pending}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </main>
  );
}
