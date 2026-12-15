"use server";
import { redirect } from "next/navigation";
import { isIsoDate } from "@/lib/dates";
import { lireLignes } from "@/lib/devis";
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
