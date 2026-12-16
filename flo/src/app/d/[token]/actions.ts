"use server";
import { redirect } from "next/navigation";
import { go, isSignature, str } from "@/lib/form";
import { createClient } from "@/lib/supabase/server";

// Le client signe son devis en ligne (lien reçu par e-mail, SMS ou WhatsApp).
export async function signOnline(fd: FormData) {
  const token = str(fd, "token", 32), name = str(fd, "signer", 120), signature = String(fd.get("signature") ?? "");
  if (!/^[0-9a-f]{32}$/.test(token)) redirect("/");
  if (!name) go(`/d/${token}`, "erreur", "Indiquez votre nom.");
  if (!isSignature(signature)) go(`/d/${token}`, "erreur", "Signez dans le cadre prévu, avec le doigt ou la souris.");
  if (fd.get("accord") !== "on") go(`/d/${token}`, "erreur", "Cochez « Bon pour accord » pour valider.");
  const sb = await createClient();
  const { data: ok } = await sb.rpc("client_sign_quote", { p_token: token, p_name: name, p_signature: signature });
  if (!ok) go(`/d/${token}`, "erreur", "Ce devis ne peut plus être signé en ligne (déjà signé ou plus valable) : contactez l’entreprise.");
  go(`/d/${token}`, "info", "Merci, votre devis est signé. L’entreprise le voit dans son espace et va vous recontacter.");
}
