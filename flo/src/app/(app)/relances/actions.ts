"use server";
import { redirect } from "next/navigation";
import { go, isUuid, str } from "@/lib/form";
import { createClient, getSession } from "@/lib/supabase/server";

// Devis réglé par l'artisan (accepté, refusé, relancé de vive voix…) : il sort de la liste « Devis sans réponse ».
export async function closeQuote(fd: FormData) {
  if (!(await getSession())?.organization) redirect("/connexion");
  const id = str(fd, "id", 40);
  if (!isUuid(id)) go("/relances", "erreur", "Devis introuvable.");
  const sb = await createClient();
  const { error } = await sb.from("quotes_sent").update({ closed_at: new Date().toISOString() }).eq("id", id);
  if (error) go("/relances", "erreur", "Impossible de mettre à jour ce devis, réessayez.");
  go("/relances", "info", "Devis réglé : il ne sera plus proposé à la relance.");
}

const KINDS = ["invoice", "quote", "quote_mail", "equipment", "prospect"];

// « Relancé » : la relance est notée (qui, quand) et la ligne sort de la liste pendant 7 jours.
export async function markFollowUp(fd: FormData) {
  const org = (await getSession())?.organization;
  if (!org) redirect("/connexion");
  const kind = str(fd, "kind", 20), ref = str(fd, "ref", 40), customer = str(fd, "customer", 40), back = str(fd, "back", 200);
  const to = back.startsWith("/") && !back.startsWith("//") ? back : "/relances";
  if (!KINDS.includes(kind) || !isUuid(ref) || !isUuid(customer)) go(to, "erreur", "Relance introuvable.");
  const sb = await createClient();
  const { error } = await sb.from("follow_ups").insert({ organization_id: org.id, customer_id: customer, kind, ref_id: ref });
  if (error) go(to, "erreur", "Impossible de noter la relance (démo en lecture seule ?).");
  go(to, "info", "Relance notée. Elle reviendra dans 7 jours sans réponse.");
}
