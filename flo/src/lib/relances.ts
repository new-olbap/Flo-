import type { SupabaseClient } from "@supabase/supabase-js";
import { publicUrl } from "@/lib/booking";
import { addDays, fmt, todayIn } from "@/lib/dates";
import { euros, totaux, type Ligne } from "@/lib/devis";
import { smsNumber } from "@/lib/notify";
import { getTeam } from "@/lib/team";

// Tout ce que le bureau doit relancer, calculé à chaque visite. Une relance notée (« Relancé ») sort la ligne
// de la liste pendant PAUSE jours ; sans réponse, elle revient avec l'historique (combien de fois, quand, par qui).
export const PAUSE = 7;

export type Kind = "invoice" | "quote" | "quote_mail" | "equipment" | "prospect";
export type Contact = { id: string; first_name: string | null; last_name: string | null; phone: string | null; email: string | null };
export type Suivi = { n: number; at: string; by: string };
export type Row = {
  kind: Kind; ref: string; c: Contact; why: string; text: string;
  plan?: string; voir?: [string, string]; about?: string | null; suivi?: Suivi; enPause?: boolean; auto?: string | null;
};
export type Section = { kind: Kind; title: string; empty: string; subject: string; rows: Row[] };

type Fait = { ref_id: string; done_at: string; done_by: string | null };

// Historique par ligne et mise en pause si la dernière relance date de moins de PAUSE jours.
export function suivre(rows: Row[], faits: Fait[], noms: Map<string, string>, now = Date.now()): Row[] {
  return rows.map((r) => {
    const f = faits.filter((x) => x.ref_id === r.ref).sort((x, y) => y.done_at.localeCompare(x.done_at));
    if (!f.length) return r;
    const suivi = { n: f.length, at: f[0].done_at, by: (f[0].done_by && noms.get(f[0].done_by)) || "l’équipe" };
    return { ...r, suivi, enPause: now - Date.parse(f[0].done_at) < PAUSE * 86_400_000 };
  });
}

// Ce que le client a déjà reçu tout seul pour cette échéance (cron/rappels), pour que le bureau ne le relance pas à l'aveugle.
// Une échéance notée sans portable ni e-mail utilisable n'a rien envoyé : le dire aussi.
export const rappelAuto = (sentAt: string | undefined, c: Pick<Contact, "phone" | "email"> | null) =>
  !sentAt ? null : smsNumber(c?.phone) || c?.email ? `Rappel automatique envoyé au client le ${fmt(sentAt.slice(0, 10), { day: "numeric", month: "long" })}`
    : "Aucun rappel automatique : ni portable ni e-mail";
// Rappels automatiques déjà notés pour l'échéance en cours de chaque équipement (migration 0027 ; avant elle, aucun n'est lisible).
export async function rappelsAuto(sb: SupabaseClient, eqs: { id: string; next_due_on: string | null }[]) {
  const { data } = eqs.length ? await sb.from("equipment_notices").select("equipment_id, due_on, sent_at").in("equipment_id", eqs.map((e) => e.id)) : { data: [] };
  return new Map((data ?? []).filter((n) => eqs.some((e) => e.id === n.equipment_id && e.next_due_on === n.due_on)).map((n) => [n.equipment_id as string, n.sent_at as string]));
}

export const nomClient = (c: Contact) => [c.first_name, c.last_name].filter(Boolean).join(" ");
const longDate = (d: string) => fmt(d, { day: "numeric", month: "long", year: "numeric" });
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const CONTACT = "id, first_name, last_name, phone, email";
const hello = (c: Pick<Contact, "first_name">) => `Bonjour${c.first_name ? ` ${c.first_name}` : ""},\n\n`;

// Message de rappel d'entretien (page À relancer et page Entretiens). `url` : formulaire de demande en ligne.
export const texteEntretien = (c: Pick<Contact, "first_name">, equipement: string, due: string, url: string, org: string) =>
  `${hello(c)}L’entretien de votre ${equipement.toLowerCase()} arrive à échéance le ${longDate(due)}. Quelles sont vos disponibilités pour que nous passions ? Vous pouvez aussi faire votre demande ici :\n${url}\n\nCordialement,\n${org}`;

export async function relances(sb: SupabaseClient, org: { name: string; slug: string; timezone: string }): Promise<Section[]> {
  const today = todayIn(org.timezone);
  const url = await publicUrl(`/r/${org.slug}`);
  const sign = `\n\nCordialement,\n${org.name}`;

  const [{ data: factures }, { data: avoirs }, { data: devis }, { data: mails }, { data: due }, { data: prospects }] = await Promise.all([
    sb.from("invoices").select(`id, number, lines, tva_pct, due_on, client_token, customer:customers(${CONTACT})`)
      .is("paid_on", null).is("credit_for", null).lt("due_on", today).order("due_on").limit(200),
    sb.from("invoices").select("credit_for").not("credit_for", "is", null),
    sb.from("quotes").select(`id, number, title, lines, tva_pct, created_at, valid_until, client_token, customer:customers(${CONTACT})`)
      .eq("status", "pending").lt("created_at", ago(PAUSE)).gte("valid_until", today).order("created_at").limit(200),
    sb.rpc("quotes_due"), // devis envoyés par e-mail, retrouvés par l'IA dans la boîte mail (migration 0019)
    sb.from("equipments").select(`id, name, next_due_on, last_service_on, customer:customers(${CONTACT})`)
      .is("archived_at", null).lte("next_due_on", addDays(today, 31)).order("next_due_on").limit(200),
    sb.from("customers").select(`${CONTACT}, created_at`)
      .eq("kind", "prospect").is("archived_at", null).lt("created_at", ago(PAUSE)).order("created_at", { ascending: false }).limit(100),
  ]);

  // 1. Factures échues non payées (hors factures annulées par un avoir)
  type F = { id: string; number: number; lines: Ligne[]; tva_pct: number; due_on: string; client_token: string; customer: Contact | null };
  const annulees = new Set((avoirs ?? []).map((a) => a.credit_for));
  const enRetard: Row[] = [];
  for (const f of (factures ?? []) as unknown as F[]) {
    if (!f.customer || annulees.has(f.id)) continue;
    const montant = euros(totaux(f.lines, Number(f.tva_pct)).ttc), jours = Math.round((Date.parse(today) - Date.parse(f.due_on)) / 864e5);
    enRetard.push({
      kind: "invoice", ref: f.id, c: f.customer, voir: [`/factures/${f.id}`, `Facture n° ${f.number}`],
      why: `Facture n° ${f.number} · ${montant} · échue le ${longDate(f.due_on)} (${jours} j de retard)`,
      text: `${hello(f.customer)}Sauf erreur de notre part, la facture n° ${f.number} de ${montant}, échue le ${longDate(f.due_on)}, n’est pas encore réglée. Vous la retrouvez ici :\n${await publicUrl(`/f/${f.client_token}`)}\n\nSi le règlement est déjà parti, merci de ne pas tenir compte de ce message.${sign}`,
    });
  }

  // 2. Devis Homeco envoyés depuis plus de PAUSE jours, encore valables, sans réponse
  type Q = { id: string; number: number; title: string; lines: Ligne[]; tva_pct: number; created_at: string; valid_until: string; client_token: string; customer: Contact | null };
  const devisRows: Row[] = [];
  for (const q of (devis ?? []) as unknown as Q[]) {
    if (!q.customer) continue;
    const montant = euros(totaux(q.lines, Number(q.tva_pct)).ttc);
    devisRows.push({
      kind: "quote", ref: q.id, c: q.customer, voir: [`/devis/${q.id}`, `Devis n° ${q.number}`],
      why: `Devis n° ${q.number} · ${q.title} · ${montant} · du ${longDate(q.created_at.slice(0, 10))}, valable jusqu’au ${longDate(q.valid_until)}`,
      text: `${hello(q.customer)}Je reviens vers vous au sujet de notre devis n° ${q.number} (${q.title}). Vous pouvez le relire et le signer en ligne ici :\n${await publicUrl(`/d/${q.client_token}`)}\n\nIl est valable jusqu’au ${longDate(q.valid_until)}. Je reste disponible pour en parler.${sign}`,
    });
  }

  // 2 bis. Devis envoyés par e-mail hors Homeco (retrouvés par l'IA)
  const qm = (mails ?? []) as { id: string; customer_id: string; sent_on: string; subject: string | null; amount_cents: number | null }[];
  const { data: qmc } = qm.length ? await sb.from("customers").select(CONTACT).in("id", qm.map((q) => q.customer_id)) : { data: [] };
  for (const q of qm) {
    const c = (qmc as Contact[] | null)?.find((x) => x.id === q.customer_id);
    if (!c) continue;
    devisRows.push({
      kind: "quote_mail", ref: q.id, c,
      why: [`Devis envoyé par e-mail le ${longDate(q.sent_on)}`, q.subject, q.amount_cents != null && euros(q.amount_cents)].filter(Boolean).join(" · "),
      text: `${hello(c)}Je me permets de revenir vers vous au sujet du devis${q.subject ? ` (${q.subject})` : ""} envoyé le ${longDate(q.sent_on)}. Avez-vous pu le regarder ? Je reste disponible pour en parler.${sign}`,
    });
  }

  // 3. Échéances d'entretien dans le mois, sans rendez-vous à venir sur l'équipement
  type Eq = { id: string; name: string; next_due_on: string; last_service_on: string | null; customer: Contact | null };
  const eqs = ((due ?? []) as unknown as Eq[]).filter((e) => e.customer);
  const { data: prevus } = eqs.length
    ? await sb.from("appointments").select("equipment_id").in("equipment_id", eqs.map((e) => e.id)).neq("status", "cancelled").gte("starts_at", new Date().toISOString())
    : { data: [] };
  const dejaPrevu = new Set((prevus ?? []).map((p) => p.equipment_id));
  const autos = await rappelsAuto(sb, eqs);
  const entretiens: Row[] = eqs.filter((e) => !dejaPrevu.has(e.id)).map((e) => ({
    kind: "equipment", ref: e.id, c: e.customer!, voir: [`/entretiens/${e.id}`, "Équipement"],
    plan: `/planifier?${new URLSearchParams({ client: e.customer!.id, equipement: e.id })}`,
    why: `${e.name}${e.last_service_on ? ` · dernier entretien le ${longDate(e.last_service_on)}` : ""} · ${e.next_due_on < today ? "échéance dépassée depuis le" : "échéance le"} ${longDate(e.next_due_on)}`,
    text: texteEntretien(e.customer!, e.name, e.next_due_on, url, org.name), auto: rappelAuto(autos.get(e.id), e.customer),
  }));

  // 4. Prospects sans aucun rendez-vous depuis plus de PAUSE jours
  const pIds = (prospects ?? []).map((p) => p.id as string);
  const [{ data: avecRdv }, { data: lastAsk }] = pIds.length ? await Promise.all([
    sb.from("appointments").select("customer_id").in("customer_id", pIds).neq("status", "cancelled"),
    sb.from("requests").select("customer_id, message").in("customer_id", pIds).not("message", "is", null).order("created_at", { ascending: false }),
  ]) : [{ data: [] }, { data: [] }];
  const skip = new Set((avecRdv ?? []).map((a) => a.customer_id));
  const about = new Map<string, string>();
  for (const q of lastAsk ?? []) if (!about.has(q.customer_id)) about.set(q.customer_id, q.message);
  const aRelancer: Row[] = ((prospects ?? []) as (Contact & { created_at: string })[]).filter((p) => !skip.has(p.id)).map((p) => ({
    kind: "prospect", ref: p.id, c: p, about: about.get(p.id),
    why: `Prospect depuis le ${longDate(p.created_at.slice(0, 10))}, sans rendez-vous`,
    text: `${hello(p)}Avez-vous toujours besoin d’une intervention ? Vous pouvez faire votre demande ici :\n${url}${sign}`,
  }));

  // Historique des relances (table follow_ups, migration 0024 ; absente → pas d'historique)
  const all = [...enRetard, ...devisRows, ...entretiens, ...aRelancer];
  const [{ data: faits }, team] = all.length
    ? await Promise.all([sb.from("follow_ups").select("ref_id, done_at, done_by").in("ref_id", all.map((r) => r.ref)), getTeam(sb)])
    : [{ data: [] }, []];
  const noms = new Map(team.map((m) => [m.user_id, m.name]));
  const s = (rows: Row[]) => suivre(rows, (faits ?? []) as Fait[], noms);

  return [
    { kind: "invoice", title: "Factures en retard de paiement", empty: "Aucune facture échue non payée.", subject: "Votre facture", rows: s(enRetard) },
    { kind: "quote", title: "Devis sans réponse", empty: `Aucun devis en attente depuis plus de ${PAUSE} jours.`, subject: "Votre devis", rows: s(devisRows) },
    { kind: "equipment", title: "Entretiens à prévoir", empty: "Aucune échéance d’entretien dans le mois sans rendez-vous.", subject: "Votre entretien", rows: s(entretiens) },
    { kind: "prospect", title: "Prospects à relancer", empty: `Aucun prospect sans rendez-vous depuis plus de ${PAUSE} jours.`, subject: "Votre demande", rows: s(aRelancer) },
  ];
}

export const aFaire = (sections: Section[]) => sections.reduce((n, s) => n + s.rows.filter((r) => !r.enPause).length, 0);
