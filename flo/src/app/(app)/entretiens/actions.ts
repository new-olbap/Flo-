"use server";
import { redirect } from "next/navigation";
import { isIsoDate, plusMonths } from "@/lib/dates";
import { go, isUuid, str } from "@/lib/form";
import { createClient, getSession } from "@/lib/supabase/server";

// Retour vers la fiche client ou la liste des entretiens (jamais vers une adresse donnée par le formulaire).
const retour = (v: string, client: string) => (v === "client" && isUuid(client) ? `/clients/${client}` : "/entretiens");

// Ajout ou modification d'un équipement. Prochaine échéance laissée vide → dernier entretien + périodicité.
export async function saveEquipment(fd: FormData) {
  const session = await getSession();
  if (!session?.organization) redirect("/connexion");
  const id = str(fd, "id"), client = str(fd, "client"), back = retour(str(fd, "back"), client);
  const dates = Object.fromEntries(["installed_on", "last_service_on", "next_due_on"].map((k) => [k, str(fd, k, 10)]));
  const interval = str(fd, "interval_months", 3);
  const months = interval ? Number(interval) : null;
  const err = (msg: string) => go(id ? `/entretiens/${id}` : back, "erreur", msg);
  if (id && !isUuid(id)) redirect("/entretiens");
  if (!id && !isUuid(client)) err("Client introuvable.");
  if (str(fd, "name", 120).length < 2) err("Indiquez l’équipement (ex. Pompe à chaleur air-eau).");
  if (Object.values(dates).some((d) => d && !isIsoDate(d))) err("Date invalide.");
  if (months !== null && !(Number.isInteger(months) && months >= 1 && months <= 120)) err("Périodicité invalide (1 à 120 mois).");
  const next = dates.next_due_on || (dates.last_service_on && months ? plusMonths(dates.last_service_on, months) : null);
  const row = {
    name: str(fd, "name", 120), model: str(fd, "model", 120) || null, serial: str(fd, "serial", 80) || null, site: str(fd, "site", 300) || null,
    installed_on: dates.installed_on || null, last_service_on: dates.last_service_on || null, interval_months: months, next_due_on: next,
    notes: str(fd, "notes", 2000) || null,
  };
  const sb = await createClient();
  const { data, error } = id
    ? await sb.from("equipments").update(row).eq("id", id).select("id, customer_id")
    : await sb.from("equipments").insert({ ...row, organization_id: session.organization.id, customer_id: client }).select("id, customer_id");
  if (error || !data?.length) err("Enregistrement impossible, veuillez réessayer.");
  go(id ? `/entretiens/${id}` : back, "info", id ? "Équipement mis à jour." : "Équipement ajouté.");
}

export async function setEquipmentArchived(fd: FormData) {
  const id = str(fd, "id");
  if (!isUuid(id)) redirect("/entretiens");
  const sb = await createClient();
  const { data } = await sb.from("equipments").update({ archived_at: fd.get("archive") === "1" ? new Date().toISOString() : null }).eq("id", id).select("id");
  if (!data?.length) go(`/entretiens/${id}`, "erreur", "Action impossible.");
  go(`/entretiens/${id}`, "info", fd.get("archive") === "1" ? "Équipement archivé : il ne donne plus de rappel." : "Équipement restauré.");
}
