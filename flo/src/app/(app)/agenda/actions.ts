"use server";
import { redirect } from "next/navigation";
import { createClient, getSession } from "@/lib/supabase/server";
import { smsBooking } from "@/lib/sms-booking";
import { go, isSignature, isUuid, str } from "@/lib/form";
import { addDays, isIsoDate, isTime, plusMonths, todayIn } from "@/lib/dates";
import { lireLignes } from "@/lib/devis";
import type { FormValues } from "./AppointmentForm";

const ERRORS: Record<string, string> = {
  "23P01": "Ce créneau chevauche un autre rendez-vous de cette personne.",
  FL001: "Cette personne est absente ce jour-là.",
  "22023": "Choisissez une prestation ou indiquez une durée.",
  "23503": "Client, prestation ou personne invalide.",
  P0002: "Rendez-vous introuvable.",
};

export type SaveState = { error: string | null; values: FormValues; n: number };

// Erreurs renvoyées au formulaire (sans changer d'adresse, donc sans rouvrir la fenêtre) ; succès : redirection.
export async function saveAppointment(prev: SaveState, fd: FormData): Promise<SaveState> {
  const id = str(fd, "id");
  const v = {
    client: str(fd, "client"), service: str(fd, "service"), staff: str(fd, "staff"),
    date: str(fd, "date"), time: str(fd, "time"), duration: str(fd, "duration"), notes: str(fd, "notes", 2000),
  };
  const duration = v.duration ? Number(v.duration) : null;
  const error = id && !isUuid(id) ? "Rendez-vous introuvable."
    : !isUuid(v.client) ? "Choisissez un client."
    : v.service && !isUuid(v.service) ? "Prestation invalide."
    : !isUuid(v.staff) ? "Choisissez la personne qui intervient."
    : !isIsoDate(v.date) ? "Date invalide."
    : !isTime(v.time) ? "Heure invalide."
    : duration !== null && (!Number.isInteger(duration) || duration < 5 || duration > 1440) ? "Durée invalide."
    : !v.service && duration === null ? ERRORS["22023"]
    : null;
  const fail = (msg: string): SaveState => ({ error: msg, values: v, n: prev.n + 1 });
  if (error) return fail(error);

  const sb = await createClient();
  const { data, error: e } = await sb.rpc("save_appointment", {
    p_id: id || null, p_customer: v.client, p_service: v.service || null, p_staff: v.staff,
    p_date: v.date, p_time: v.time, p_duration: duration, p_notes: v.notes || null,
  });
  if (e || !data) return fail(ERRORS[e?.code ?? ""] ?? "Enregistrement impossible, veuillez réessayer.");
  const equipment = str(fd, "equipment"), demande = str(fd, "demande");
  const devis = str(fd, "devis");
  if (!id && (isUuid(equipment) || isUuid(devis)))
    await sb.from("appointments").update({ ...(isUuid(equipment) && { equipment_id: equipment }), ...(isUuid(devis) && { quote_id: devis }) }).eq("id", data);
  if (!id && isUuid(demande)) await sb.from("requests").update({ appointment_id: data, status: "accepted" }).eq("id", demande).eq("status", "new");
  go(`/agenda?vue=jour&date=${v.date}`, "info", id ? "Rendez-vous modifié." : "Rendez-vous enregistré.");
}

export async function setAppointmentStatus(fd: FormData) {
  const id = str(fd, "id"), status = str(fd, "status");
  if (!isUuid(id) || !["pending", "confirmed", "cancelled"].includes(status)) redirect("/agenda");
  const sb = await createClient();
  const { data: before } = await sb.from("appointments").select("status").eq("id", id).maybeSingle();
  const { data, error } = await sb.from("appointments").update({ status }).eq("id", id).select("id");
  if (error || !data?.length) go(`/agenda/${id}`, "erreur", ERRORS[error?.code ?? ""] ?? "Action impossible.");
  // Réservation en ligne (« à confirmer ») acceptée ou refusée depuis l'agenda : le client est prévenu, comme depuis Demandes.
  if (before?.status === "pending" && status !== "pending") await smsBooking(sb, id, status === "confirmed");
  go(`/agenda/${id}`, "info", status === "cancelled" ? "Rendez-vous annulé." : "Rendez-vous confirmé.");
}

// Bon d'intervention signé par le client (un par rendez-vous, non modifiable ensuite).
export async function saveIntervention(fd: FormData) {
  const id = str(fd, "id"), report = str(fd, "report", 4000), signer = str(fd, "signer", 120);
  const signature = String(fd.get("signature") ?? "");
  if (!isUuid(id)) redirect("/agenda");
  const back = (msg: string) => go(`/agenda/${id}`, "erreur", msg);
  if (!report) back("Décrivez les travaux réalisés.");
  if (!signer) back("Indiquez le nom de la personne qui signe.");
  if (!isSignature(signature)) back("Faites signer le client dans le cadre prévu.");
  const sb = await createClient();
  const { data: a } = await sb.from("appointments").select("organization_id, customer_id").eq("id", id).maybeSingle();
  if (!a) back("Rendez-vous introuvable.");
  const { error } = await sb.from("interventions").insert({ appointment_id: id, organization_id: a!.organization_id, report, signer_name: signer, signature });
  if (error) back(error.code === "23505" ? "Ce rendez-vous a déjà un bon signé." : "Enregistrement impossible (démo en lecture seule ?).");
  // Entretien fait sur un équipement : dernier passage et prochaine échéance (qui relancera le rappel un mois avant).
  const equipment = str(fd, "equipment"), day = str(fd, "day"), next = str(fd, "next_due");
  if (fd.get("entretien") === "on" && isUuid(equipment) && isIsoDate(day))
    await sb.from("equipments").update({ last_service_on: day, ...(isIsoDate(next) ? { next_due_on: next } : {}) }).eq("id", equipment);
  // Pas encore d'équipement suivi : on le crée depuis le bon, pour que l'échéance remonte dans Entretiens et Relances.
  const nom = str(fd, "eq_name", 120), mois = Number(str(fd, "eq_interval", 3));
  if (fd.get("suivre") === "on" && !isUuid(equipment) && a!.customer_id && nom.length >= 2 && isIsoDate(day)) {
    const interval = Number.isInteger(mois) && mois >= 1 && mois <= 120 ? mois : null;
    const { data: eq } = await sb.from("equipments").insert({
      organization_id: a!.organization_id, customer_id: a!.customer_id, name: nom, last_service_on: day,
      interval_months: interval, next_due_on: isIsoDate(next) ? next : interval ? plusMonths(day, interval) : null,
    }).select("id").single();
    if (eq) await sb.from("appointments").update({ equipment_id: eq.id }).eq("id", id);
  }
  go(`/agenda/${id}/bon`, "info", "Bon enregistré. Vous pouvez l’imprimer ou l’enregistrer en PDF.");
}

// Facture d'une intervention sans devis (SAV, dépannage) : lignes saisies par le bureau, numéro donné par la base.
export async function createSavInvoice(fd: FormData) {
  const id = str(fd, "id"), title = str(fd, "title", 200), tva = str(fd, "tva"), delai = Number(str(fd, "delai"));
  if (!isUuid(id)) redirect("/agenda");
  const back = (msg: string) => go(`/agenda/${id}/facture`, "erreur", msg);
  const lines = lireLignes((k) => str(fd, k));
  if (title.length < 2) back("Donnez un objet à la facture.");
  if (typeof lines === "string") back(lines);
  if (!["0", "5.5", "10", "20"].includes(tva) || ![0, 15, 30, 45].includes(delai)) back("TVA ou délai de paiement invalide.");
  const session = (await getSession())!;
  const sb = await createClient();
  const { data, error } = await sb.rpc("invoice_from_appointment", {
    p_appointment: id, p_title: title, p_lines: lines, p_tva: Number(tva), p_due_on: addDays(todayIn(session.organization!.timezone), delai),
  });
  if (error || !data) back(error?.code === "23505" ? "Cette intervention a déjà sa facture." : error?.code === "FL014" ? "Cette intervention a un devis : facturez le devis."
    : error?.code === "FL013" ? "Rendez-vous annulé ou sans client." : "Facture impossible (migration 0025 exécutée ? démo en lecture seule ?).");
  go(`/factures/${data}`, "info", "Facture émise. Elle ne peut plus être modifiée : imprimez-la ou envoyez-la au client.");
}

// « Pas à facturer » (entretien sous contrat, garantie…) : l'intervention sort de « À facturer ». Réversible.
export async function setNoInvoice(fd: FormData) {
  const id = str(fd, "id"), on = fd.get("on") === "1";
  if (!isUuid(id)) redirect("/agenda");
  const sb = await createClient();
  const { error } = await sb.from("appointments").update({ no_invoice: on }).eq("id", id);
  if (error) go(`/agenda/${id}`, "erreur", "Modification impossible (migration 0025 exécutée ? démo en lecture seule ?).");
  go(`/agenda/${id}`, "info", on ? "Noté : pas de facture pour cette intervention." : "L’intervention est de nouveau à facturer.");
}
