import Link from "next/link";
import { CalendarPlus, Check, CheckCheck, ExternalLink } from "lucide-react";
import Card from "@/components/Card";
import ReplyButtons from "@/components/ReplyButtons";
import { Notice, secondaryBtn } from "@/components/ui";
import { fmt } from "@/lib/dates";
import { PAUSE, aFaire, nomClient, relances, type Row, type Section } from "@/lib/relances";
import { createClient, getSession } from "@/lib/supabase/server";
import { closeQuote, markFollowUp } from "./actions";

export const metadata = { title: "À relancer — Homeco Maintenance" };

const quand = (iso: string, tz: string) => fmt(iso.slice(0, 10), { day: "numeric", month: "long" }) + ` à ${new Date(iso).toLocaleTimeString("fr-FR", { timeZone: tz, hour: "2-digit", minute: "2-digit" })}`;

export default async function Relances({ searchParams }: { searchParams: Promise<{ erreur?: string; info?: string }> }) {
  const org = (await getSession())!.organization!;
  const sections = await relances(await createClient(), org);
  const total = aFaire(sections);

  const Ligne = ({ r, s }: { r: Row; s: Section }) => (
    <div className="space-y-3 bg-surface p-4">
      <div>
        <Link href={`/clients/${r.c.id}`} className="font-semibold hover:underline">{nomClient(r.c) || "Client"}</Link>
        <p className="text-sm text-muted">{r.why}</p>
        {r.suivi && (
          <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-brand">
            <CheckCheck size={16} aria-hidden /> Relancé {r.suivi.n > 1 ? `${r.suivi.n} fois, la dernière` : ""} le {quand(r.suivi.at, org.timezone)} par {r.suivi.by}
          </p>
        )}
        {r.about && <p className="mt-2 line-clamp-3 border-l-2 border-line pl-3 text-sm">{r.about}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ReplyButtons email={r.c.email} phone={r.c.phone} subject={`${s.subject} — ${org.name}`} text={r.text} verb="Relancer" />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <form action={markFollowUp}>
          <input type="hidden" name="kind" value={r.kind} /><input type="hidden" name="ref" value={r.ref} /><input type="hidden" name="customer" value={r.c.id} />
          <button className={`${secondaryBtn} flex items-center gap-2 border-brand text-sm font-semibold text-brand`}><Check size={16} aria-hidden />Marquer comme relancé</button>
        </form>
        {r.voir && <Link href={r.voir[0]} className={`${secondaryBtn} flex items-center gap-2 text-sm`}><ExternalLink size={16} aria-hidden />{r.voir[1]}</Link>}
        {(r.kind === "equipment" || r.kind === "prospect") && (
          <Link href={r.plan ?? `/planifier?client=${r.c.id}`} className={`${secondaryBtn} flex items-center gap-2 text-sm`}><CalendarPlus size={16} aria-hidden />Planifier</Link>
        )}
        {r.kind === "quote_mail" && (
          <form action={closeQuote}><input type="hidden" name="id" value={r.ref} />
            <button className={`${secondaryBtn} text-sm`}>Ne plus relancer</button></form>
        )}
      </div>
    </div>
  );

  return (
    <main className="space-y-5">
      <Notice {...await searchParams} />
      <Card className="space-y-2">
        <h1 className="text-2xl font-bold">À relancer</h1>
        <p className="text-sm text-muted">
          {total ? `${total} ${total > 1 ? "relances à faire" : "relance à faire"} aujourd’hui.` : "Aucune relance à faire aujourd’hui."} Chaque message est déjà rédigé : envoyez-le, puis cliquez sur « Marquer comme relancé ».
          La ligne sort de la liste pendant {PAUSE} jours et revient si le client n’a pas répondu.
        </p>
      </Card>
      {sections.map((s) => {
        const actives = s.rows.filter((r) => !r.enPause), enPause = s.rows.filter((r) => r.enPause);
        return (
          <Card key={s.kind} className="space-y-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              {s.title}{actives.length > 0 && <span className="rounded-full bg-accent-2 px-2 text-xs font-bold text-white">{actives.length}</span>}
            </h2>
            {actives.length === 0 && <p className="text-sm text-muted">{enPause.length ? "Tout est relancé." : s.empty}</p>}
            {actives.map((r) => <Ligne key={r.ref} r={r} s={s} />)}
            {enPause.length > 0 && (
              <details>
                <summary className="cursor-pointer text-sm font-medium text-muted">Relancés ces {PAUSE} derniers jours ({enPause.length})</summary>
                <div className="mt-3 space-y-3">{enPause.map((r) => <Ligne key={r.ref} r={r} s={s} />)}</div>
              </details>
            )}
          </Card>
        );
      })}
    </main>
  );
}
