"use server";
import { redirect } from "next/navigation";
import { publicUrl } from "@/lib/booking";
import { isIsoDate } from "@/lib/dates";
import { texteFacture, type Ligne } from "@/lib/devis";
import { go, isUuid, str } from "@/lib/form";
import { sendMail, sendSms } from "@/lib/notify";
import { createClient, getSession } from "@/lib/supabase/server";

// Seule modification possible d'une facture émise : la date de paiement (vide = pas encore payée).
export async function setPaid(fd: FormData) {
  const id = str(fd, "id"), paid = str(fd, "paid_on");
  if (!isUuid(id)) redirect("/factures");
  if (paid && !isIsoDate(paid)) go(`/factures/${id}`, "erreur", "Date invalide.");
  const sb = await createClient();
  const { data } = await sb.from("invoices").update({ paid_on: paid || null }).eq("id", id).select("id");
  if (!data?.length) go(`/factures/${id}`, "erreur", "Modification impossible (démo en lecture seule ?).");
  go(`/factures/${id}`, "info", paid ? "Paiement noté." : "Facture remise à payer.");
}

// Annule entièrement la facture par un avoir (nouveau numéro) ; le devis d'origine peut ensuite être refacturé.
export async function creditInvoice(fd: FormData) {
  const id = str(fd, "id");
  if (!isUuid(id)) redirect("/factures");
  if (str(fd, "confirm") !== "ANNULER") go(`/factures/${id}`, "erreur", "Tapez ANNULER pour confirmer.");
  const sb = await createClient();
  const { data, error } = await sb.rpc("credit_invoice", { p_invoice: id });
  if (error || !data) go(`/factures/${id}`, "erreur", error?.code === "FL012" ? "Cette facture est déjà annulée." : error?.code === "FL011" ? "Un avoir ne s’annule pas." : "Avoir impossible (migration 0022 exécutée ? démo en lecture seule ?).");
  go(`/factures/${data}`, "info", "Avoir émis : la facture est annulée. Vous pouvez refaire la facture depuis le devis.");
}

export async function sendInvoice(fd: FormData) {
  const id = str(fd, "id"), canal = str(fd, "canal");
  if (!isUuid(id) || !["email", "sms"].includes(canal)) redirect("/factures");
  const back = (k: "erreur" | "info", m: string) => go(`/factures/${id}`, k, m);
  const session = (await getSession())!;
  const sb = await createClient();
  const { data } = await sb.from("invoices").select("number, lines, tva_pct, client_token, credit_for, customers(email, phone)").eq("id", id).maybeSingle();
  const f = data as { number: number; lines: Ligne[]; tva_pct: number; client_token: string; credit_for: string | null; customers: { email: string | null; phone: string | null } | null } | null;
  if (!f?.client_token) back("erreur", "Facture introuvable (migration 0022 exécutée ?).");
  const text = texteFacture({ ...f!, org: session.organization!.name, avoir: !!f!.credit_for }, await publicUrl(`/f/${f!.client_token}`));
  const to = canal === "email" ? f!.customers?.email : f!.customers?.phone;
  if (!to) back("erreur", canal === "email" ? "Ce client n’a pas d’adresse e-mail." : "Ce client n’a pas de numéro de mobile.");
  const sujet = `${f!.credit_for ? "Avoir" : "Facture"} n° ${f!.number} — ${session.organization!.name}`;
  const ok = canal === "email" ? await sendMail(to!, sujet, text) : await sendSms(to, text);
  if (!ok) back("erreur", "Envoi impossible : l’envoi d’e-mails et de SMS n’est pas encore configuré (Brevo), ou le numéro n’est pas un mobile. Copiez le lien ou utilisez WhatsApp.");
  await sb.from("invoices").update({ sent_at: new Date().toISOString() }).eq("id", id);
  back("info", canal === "email" ? "Envoyée par e-mail." : "Envoyée par SMS.");
}
