"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { go, str } from "@/lib/form";

const ERRORS: Record<string, string> = {
  "22023": "Vérifiez le formulaire : nom, téléphone, e-mail et motif de la demande.",
  FL002: "Trop de demandes en attente : merci d’appeler directement l’entreprise.",
  P0002: "Ce formulaire n’est plus disponible.",
};

// Demande d'entretien ou de SAV envoyée par un client : elle arrive dans « Demandes », sans rendez-vous.
export async function publicRequest(fd: FormData) {
  const slug = str(fd, "slug", 60), kind = str(fd, "kind", 20);
  const back = `/r/${encodeURIComponent(slug)}?type=${encodeURIComponent(kind)}`, merci = `/r/${encodeURIComponent(slug)}/merci`;
  // Anti-robots : champ invisible rempli ou formulaire envoyé en moins de 2 s → on fait semblant d'accepter.
  const ts = Number(str(fd, "ts"));
  if (str(fd, "website") || !ts || Date.now() - ts < 2000) redirect(merci);
  if (fd.get("consent") !== "on") go(back, "erreur", "Merci d’accepter l’utilisation de vos coordonnées pour traiter la demande.");
  const sb = await createClient();
  const { error } = await sb.rpc("public_request", {
    p_slug: slug, p_kind: kind, p_first: str(fd, "first_name", 80), p_last: str(fd, "last_name", 80), p_phone: str(fd, "phone", 30),
    p_email: str(fd, "email", 254), p_site: str(fd, "address", 300), p_equipment: str(fd, "equipment", 200), p_message: str(fd, "message", 2000),
  });
  if (error) go(back, "erreur", ERRORS[error.code] ?? "La demande n’a pas pu être enregistrée, veuillez réessayer.");
  redirect(merci);
}
