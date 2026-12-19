import Link from "next/link";
import { Check, Mail, MapPin, Phone, UserRoundSearch, Wrench, X } from "lucide-react";
import Card from "@/components/Card";
import { Field, Notice, Select, TextArea, inputCls, primaryBtn, secondaryBtn } from "@/components/ui";
import { fmt } from "@/lib/dates";
import { after } from "next/server";
import { syncNewMail } from "@/lib/mail-sync";
import { createClient, getSession } from "@/lib/supabase/server";
import type { AgendaRow } from "../agenda/types";
import { formOptions } from "../agenda/options";
import { addEmailRequest, addManualRequest, resolveRequest } from "./actions";

type Req = {
  id: string; status: "new" | "accepted" | "refused"; source: "booking" | "email" | "manual"; message: string | null; created_at: string; appointment_id: string | null;
  kind?: "entretien" | "sav" | null; site?: string | null; equipment?: string | null; equipment_id?: string | null;
  customer: { id: string; first_name: string | null; last_name: string | null; phone: string | null; email: string | null; address: string | null } | null;
};
const SOURCE = { booking: "Formulaire en ligne", email: "E-mail", manual: "Prise au téléphone" };
const KIND = { entretien: "Entretien", sav: "SAV" };
const ETAT = { new: "À traiter", accepted: "Acceptée", refused: "Refusée" };

export default async function Demandes({ searchParams }: { searchParams: Promise<{ vue?: string; email?: string; saisie?: string; erreur?: string; info?: string }> }) {
  const sp = await searchParams;
  const traitees = sp.vue === "traitees";
  const session = (await getSession())!, org = session.organization!, tz = org.timezone;
  const sb = await createClient();
  after(() => syncNewMail(sb, session.user.id, org.name)); // nouveaux e-mails lus par l'IA, après l'affichage
  const { data: boite } = await sb.from("mail_accounts").select("id").eq("user_id", session.user.id).maybeSingle(); // migration 0018 ; table absente → null
  const { customers } = await formOptions(sb);
  const q = sb.from("requests").select("*, customer:customers(id, first_name, last_name, phone, email, address)");
  const { data } = traitees ? await q.neq("status", "new").order("created_at", { ascending: false }).limit(50)
    : await q.eq("status", "new").order("created_at").limit(100);
  const rows = (data ?? []) as unknown as Req[];
  // Créneau demandé, en heure locale (shortcut: un appel par demande ; regrouper si les listes deviennent longues).
  const slots = new Map((await Promise.all(rows.filter((r) => r.appointment_id).map((r) => sb.rpc("agenda", { p_id: r.appointment_id }))))
    .map(({ data }) => (data as AgendaRow[] | null)?.[0]).filter(Boolean).map((a) => [a!.id, a!]));

  return (
    <main className="space-y-5">
      <Card className="space-y-4">
        <h1 className="text-2xl font-bold">Demandes</h1>
        <p className="text-sm text-muted">Les demandes d’entretien et de SAV arrivent ici : formulaire en ligne, e-mails, ou appels saisis par le bureau. Une demande n’est pas un rendez-vous : « Planifier » propose le bon technicien et le bon créneau. Les installations se prennent par téléphone.</p>
        <details open={!!sp.saisie} className="border border-line">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Saisir une demande reçue par téléphone</summary>
          <form action={addManualRequest} className="grid gap-4 border-t border-line p-4 sm:grid-cols-2">
            <Select label="Client" name="client" required options={[["", "Choisir…"], ...customers]} />
            <Select label="Type" name="kind" required options={[["entretien", "Entretien"], ["sav", "SAV (panne, dépannage)"]]} />
            <Field label="Équipement concerné (si connu)" name="equipment" maxLength={200} placeholder="Ex. Clim Daikin du salon" />
            <Field label="Adresse d’intervention (si autre que la fiche)" name="site" maxLength={300} />
            <div className="sm:col-span-2"><TextArea label="Motif" name="message" required maxLength={2000} placeholder="Ex. L’unité intérieure goutte depuis hier." /></div>
            <button className={`${primaryBtn} sm:col-span-2 sm:justify-self-start`}>Enregistrer la demande</button>
          </form>
        </details>
        {!boite && ( // boîte mail lue par l'IA : plus besoin de coller les e-mails à la main
        <details open={!!sp.email} className="border border-line">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Ajouter une demande reçue par e-mail</summary>
          <form action={addEmailRequest} className="space-y-3 border-t border-line p-4">
            <p className="text-xs text-muted">Copiez tout l’e-mail du client (avec la ligne « De : » si possible) et collez-le ici. Homeco retrouve la fiche du client par son e-mail ou son téléphone, ou la crée.
              {process.env.FLO_EMAIL_DOMAIN && <> Pour ne plus coller à la main : <Link href="/parametres" className="text-ink underline">recevez-les automatiquement</Link>.</>}</p>
            <textarea name="texte" required maxLength={20000} placeholder={"De : Paul Durand <paul.durand@exemple.fr>\nObjet : Fuite sous l’évier\n\nBonjour, vous pourriez passer cette semaine ?\n06 12 34 56 78"} className={`${inputCls} min-h-40`} />
            <button className={primaryBtn}>Ajouter la demande</button>
          </form>
        </details>
        )}
        <nav className="flex gap-1" aria-label="Filtrer">
          {[["", "À traiter"], ["traitees", "Traitées"]].map(([v, l]) => (
            <Link key={v} href={v ? `/demandes?vue=${v}` : "/demandes"} aria-current={traitees === !!v ? "page" : undefined}
              className={`px-3 py-2 text-sm font-medium ${traitees === !!v ? "bg-brand text-white" : "bg-surface text-muted hover:text-ink"}`}>{l}</Link>
          ))}
        </nav>
        <Notice erreur={sp.erreur} info={sp.info} />
      </Card>

      {rows.length === 0 && (
        <Card><p className="text-center text-muted">{traitees ? "Aucune demande traitée." : <>Aucune demande en attente. Partagez votre <Link href="/reservations" className="text-ink underline">formulaire de demande</Link> pour en recevoir.</>}</p></Card>
      )}
      {rows.map((r) => {
        const c = r.customer, a = r.appointment_id ? slots.get(r.appointment_id) : undefined;
        const name = [c?.first_name, c?.last_name].filter(Boolean).join(" ") || "Client inconnu";
        return (
          <Card key={r.id} className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">{c ? <Link href={`/clients/${c.id}`} className="hover:underline">{name}</Link> : name}</h2>
                <p className="text-xs text-muted">{SOURCE[r.source]} · reçue le {new Date(r.created_at).toLocaleString("fr-FR", { timeZone: tz, day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</p>
              </div>
              <span className="flex gap-2">
                {r.kind && <span className="flex items-center gap-1 bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand"><Wrench size={12} aria-hidden />{KIND[r.kind]}</span>}
                <span className={`px-2 py-0.5 text-xs font-semibold ${r.status === "new" ? "bg-accent-2 text-white" : r.status === "accepted" ? "bg-brand text-white" : "bg-surface text-muted"}`}>{ETAT[r.status]}</span>
              </span>
            </div>
            {(r.equipment || r.site) && (
              <p className="text-sm">{r.equipment && <>Équipement : <strong>{r.equipment}</strong></>}{r.equipment && r.site && " · "}{r.site && <>Lieu : <strong>{r.site}</strong></>}</p>
            )}
            {a && (
              <p className="bg-surface px-4 py-3 text-sm">
                <strong className="first-letter:uppercase">{fmt(a.day, { weekday: "long", day: "numeric", month: "long" })}</strong> · {a.start_time} – {a.end_time}
                {a.service_name && <> · {a.service_name}</>}{a.staff_name && <> · avec {a.staff_name}</>}
              </p>
            )}
            {r.message && <p className="whitespace-pre-line border-l-2 border-line pl-3 text-sm">{r.message}</p>}
            <div className="flex flex-wrap gap-2 text-sm">
              {c?.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className={`${secondaryBtn} flex items-center gap-2`}><Phone size={16} aria-hidden />{c.phone}</a>}
              {c?.email && <a href={`mailto:${c.email}`} className={`${secondaryBtn} flex items-center gap-2`}><Mail size={16} aria-hidden />{c.email}</a>}
              {c?.address && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}`} target="_blank" rel="noopener noreferrer" className={`${secondaryBtn} flex items-center gap-2`}><MapPin size={16} aria-hidden />{c.address}</a>}
            </div>
            {r.status === "new" && !a && c && (
              <Link href={`/planifier?${new URLSearchParams({ client: c.id, demande: r.id, ...(r.site && { adresse: r.site }), ...(r.equipment_id && { equipement: r.equipment_id }) })}`}
                className={`${primaryBtn} inline-flex items-center gap-2`}><UserRoundSearch size={18} aria-hidden /> Planifier : trouver le bon technicien</Link>
            )}
            {r.status === "new" && (
              <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                {[["1", a ? "Accepter" : "Marquer comme traitée", <Check key="i" size={16} aria-hidden />, primaryBtn], ["0", "Refuser", <X key="i" size={16} aria-hidden />, secondaryBtn]].map(([v, l, icon, cls]) => (
                  <form key={v as string} action={resolveRequest}>
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="accept" value={v as string} /><input type="hidden" name="creneau" value={a ? "1" : ""} />
                    <button className={`${cls} flex items-center gap-2`}>{icon}{l}</button>
                  </form>
                ))}
                {a && <Link href={`/agenda/${a.id}`} className={secondaryBtn}>Changer le créneau</Link>}
              </div>
            )}
          </Card>
        );
      })}
    </main>
  );
}
