"use server";
import { redirect } from "next/navigation";
import { publicUrl } from "@/lib/booking";
import { addDays, isIsoDate, todayIn } from "@/lib/dates";
import { lireLignes, texteDevis, type Ligne } from "@/lib/devis";
import { sendMail, sendSms } from "@/lib/notify";
import { go, isSignature, isUuid, str } from "@/lib/form";
import { createClient, getSession } from "@/lib/supabase/server";

const TVA = ["0", "5.5", "10", "20"];

export async function createQuote(fd: FormData) {
  const client = str(fd, "client"), title = str(fd, "title", 200), tva = str(fd, "tva"), until = str(fd, "valid_until");
  const lines = lireLignes((k) => str(fd, k));
  const back = (msg: string) => go(`/devis/nouveau${isUuid(client) ? `?client=${client}` : ""}`, "erreur", msg);
  if (!isUuid(client)) back("Choisissez un client.");
  if (title.length < 2) back("Donnez un titre au devis.");
  if (typeof lines === "string") back(lines);
  if (!TVA.includes(tva)) back("Taux de TVA invalide.");
  if (!isIsoDate(until)) back("Date de validité invalide.");
  const session = (await getSession())!;
  const sb = await createClient();
  const { data, error } = await sb.from("quotes").insert({
    organization_id: session.organization!.id, customer_id: client, title, lines, tva_pct: Number(tva),
    valid_until: until, notes: str(fd, "notes", 2000) || null,
  }).select("id").single();
  if (error || !data) back(error?.code === "23505" ? "Numéro déjà pris : renvoyez le formulaire." : "Enregistrement impossible (démo en lecture seule ?).");
  go(`/devis/${data!.id}`, "info", "Devis créé. Faites-le signer ici ou imprimez-le en PDF pour l’envoyer.");
}

export async function signQuote(fd: FormData) {
  const id = str(fd, "id"), signer = str(fd, "signer", 120), signature = String(fd.get("signature") ?? "");
  if (!isUuid(id)) redirect("/devis");
  if (!signer) go(`/devis/${id}`, "erreur", "Indiquez le nom de la personne qui signe.");
  if (!isSignature(signature)) go(`/devis/${id}`, "erreur", "Faites signer le client dans le cadre prévu.");
  const sb = await createClient();
  const { data } = await sb.from("quotes").update({ status: "accepted", signer_name: signer, signature }).eq("id", id).select("id");
  if (!data?.length) go(`/devis/${id}`, "erreur", "Signature impossible (devis déjà signé ou démo en lecture seule).");
  go(`/devis/${id}`, "info", "Devis signé : bon pour accord.");
}

export async function setQuoteStatus(fd: FormData) {
  const id = str(fd, "id"), status = str(fd, "status");
  if (!isUuid(id) || !["pending", "accepted", "refused"].includes(status)) redirect("/devis");
  const sb = await createClient();
  const { data } = await sb.from("quotes").update({ status }).eq("id", id).select("id");
  if (!data?.length) go(`/devis/${id}`, "erreur", "Modification impossible (devis signé ou démo en lecture seule).");
  go(`/devis/${id}`, "info", "Devis mis à jour.");
}

export async function sendQuote(fd: FormData) {
  const id = str(fd, "id"), canal = str(fd, "canal");
  if (!isUuid(id) || !["email", "sms"].includes(canal)) redirect("/devis");
  const back = (k: "erreur" | "info", m: string) => go(`/devis/${id}`, k, m);
  const session = (await getSession())!;
  const sb = await createClient();
  const { data } = await sb.from("quotes").select("number, title, lines, tva_pct, client_token, status, customers(email, phone)").eq("id", id).maybeSingle();
  const q = data as { number: number; title: string; lines: Ligne[]; tva_pct: number; client_token: string; status: string; customers: { email: string | null; phone: string | null } | null } | null;
  if (!q?.client_token) back("erreur", "Devis introuvable (migration 0021 exécutée ?).");
  if (q!.status !== "pending") back("erreur", "Ce devis n’est plus en attente.");
  const text = texteDevis({ ...q!, org: session.organization!.name }, await publicUrl(`/d/${q!.client_token}`));
  const to = canal === "email" ? q!.customers?.email : q!.customers?.phone;
  if (!to) back("erreur", canal === "email" ? "Ce client n’a pas d’adresse e-mail." : "Ce client n’a pas de numéro de mobile.");
  const ok = canal === "email" ? await sendMail(to!, `Devis n° ${q!.number} — ${session.organization!.name}`, text) : await sendSms(to, text);
  if (!ok) back("erreur", "Envoi impossible : l’envoi d’e-mails et de SMS n’est pas encore configuré (Brevo), ou le numéro n’est pas un mobile. Copiez le lien ou utilisez WhatsApp.");
  await sb.from("quotes").update({ sent_at: new Date().toISOString() }).eq("id", id);
  back("info", canal === "email" ? "Devis envoyé par e-mail." : "Devis envoyé par SMS.");
}

export async function createInvoice(fd: FormData) {
  const id = str(fd, "id"), service = str(fd, "service_date"), delai = Number(str(fd, "delai"));
  if (!isUuid(id)) redirect("/devis");
  if (!isIsoDate(service) || ![0, 15, 30, 45].includes(delai)) go(`/devis/${id}`, "erreur", "Date ou délai de paiement invalide.");
  const session = (await getSession())!;
  const sb = await createClient();
  const { data, error } = await sb.rpc("invoice_from_quote", { p_quote: id, p_service_date: service, p_due_on: addDays(todayIn(session.organization!.timezone), delai) });
  if (error || !data) go(`/devis/${id}`, "erreur", error?.code === "23505" ? "Ce devis a déjà sa facture." : error?.code === "FL010" ? "Seul un devis accepté devient une facture." : "Facture impossible (migration 0021 exécutée ? démo en lecture seule ?).");
  go(`/factures/${data}`, "info", "Facture émise. Elle ne peut plus être modifiée : imprimez-la ou enregistrez-la en PDF pour l’envoyer.");
}
