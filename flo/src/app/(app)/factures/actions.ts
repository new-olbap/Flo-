"use server";
import { redirect } from "next/navigation";
import { isIsoDate } from "@/lib/dates";
import { go, isUuid, str } from "@/lib/form";
import { createClient } from "@/lib/supabase/server";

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
