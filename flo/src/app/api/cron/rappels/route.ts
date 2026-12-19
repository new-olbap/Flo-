import { createClient } from "@/lib/supabase/server";
import { mailEcheance, sendMail, sendSms, smsNumber, smsTexts } from "@/lib/notify";
import { cronSecret } from "../secret";

// Tous les jours vers 17 h, puis une seconde fois deux heures après pour les envois ratés (vercel.json), SMS aux clients :
// 1. rappel des rendez-vous confirmés de demain (avec le lien pour annuler ou déplacer) ;
// 2. demande d'avis Google après une intervention terminée (une fois par client) ;
// 3. échéance d'entretien d'un équipement dans un mois : SMS et e-mail (une fois par échéance).
export async function GET(req: Request) {
  const secret = cronSecret(req);
  if (!secret) return new Response("Non autorisé", { status: 401 });
  if (!process.env.BREVO_API_KEY) return Response.json({ envoyes: 0, raison: "BREVO_API_KEY absente" });
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(req.url).origin;
  const sb = await createClient();
  const [rappels, avis, entretiens] = await Promise.all([
    sb.rpc("reminders_due", { p_secret: secret }), sb.rpc("reviews_due", { p_secret: secret }), sb.rpc("equipment_reminders_due", { p_secret: secret }),
  ]);
  const error = rappels.error ?? avis.error ?? entretiens.error;
  if (error) return new Response(error.code === "42501" ? "Non autorisé" : "Erreur", { status: error.code === "42501" ? 401 : 500 });

  // Un numéro qui ne reçoit pas de SMS (fixe, illisible) est marqué comme traité, pour ne pas réessayer chaque jour ; un échec d'envoi, non :
  // il est retenté au passage suivant, et l'accueil signale au bureau les rendez-vous du jour restés sans rappel.
  // Chaque envoi est noté aussitôt : si le traitement est coupé en route, rien ne repart en double.
  let echecs = 0;
  const done = async <T,>(rows: T[], phone: (r: T) => string, text: (r: T) => string, note: (r: T) => PromiseLike<unknown>) => {
    let n = 0;
    for (const r of rows) {
      if (!smsNumber(phone(r)) || (await sendSms(phone(r), text(r)))) { await note(r); n++; } else echecs++;
    }
    return n;
  };

  type Rappel = { id: string; org_name: string; org_phone: string | null; day: string; start_time: string; service: string | null; phone: string; token: string };
  const r1 = await done((rappels.data ?? []) as Rappel[], (r) => r.phone,
    (r) => smsTexts.rappel({ org: r.org_name, orgPhone: r.org_phone, day: r.day, time: r.start_time, service: r.service }, `${site}/rdv/${r.token}`),
    (r) => sb.rpc("reminders_sent", { p_secret: secret, p_ids: [r.id] }));

  type Avis = { customer_id: string; org_name: string; review_url: string; phone: string; first_name: string | null };
  const r2 = await done((avis.data ?? []) as Avis[], (r) => r.phone, (r) => smsTexts.avis(r.org_name, r.review_url, r.first_name),
    (r) => sb.rpc("reviews_sent", { p_secret: secret, p_customers: [r.customer_id] }));

  // Échéance : envoyée si le SMS ou l'e-mail est parti ; sans portable ni e-mail utilisable, notée pour ne pas réessayer.
  type Rappel3 = { equipment_id: string; due_on: string; org_name: string; org_phone: string | null; equipment: string; site: string | null; first_name: string | null; phone: string | null; email: string | null };
  let r3 = 0;
  for (const r of (entretiens.data ?? []) as Rappel3[]) {
    const e = { org: r.org_name, orgPhone: r.org_phone, equipement: r.equipment.toLowerCase(), due: r.due_on, site: r.site, prenom: r.first_name };
    const sms = smsNumber(r.phone) ? await sendSms(r.phone, smsTexts.echeance(e)) : null;
    const mail = r.email ? await sendMail(r.email, mailEcheance(e).subject, mailEcheance(e).text) : null;
    if (sms || mail || (sms === null && mail === null)) {
      await sb.rpc("equipment_reminders_sent", { p_secret: secret, p_rows: [{ equipment_id: r.equipment_id, due_on: r.due_on }] });
      r3++;
    } else echecs++;
  }

  return Response.json({ rappels: r1, avis: r2, entretiens: r3, echecs });
}
