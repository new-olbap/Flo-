"use server";
import { redirect } from "next/navigation";
import { publicUrl } from "@/lib/booking";
import { go, isSignature, str } from "@/lib/form";
import { sendMail } from "@/lib/notify";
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
  await alerteSignature(sb, token);
  go(`/d/${token}`, "info", "Merci, votre devis est signé. L’entreprise est prévenue et va vous recontacter.");
}

// E-mail au propriétaire et aux administrateurs : « devis signé ». Rien sans CRON_SECRET ni Brevo (ils le voient alors dans Devis).
async function alerteSignature(sb: Awaited<ReturnType<typeof createClient>>, token: string) {
  const secret = process.env.CRON_SECRET ?? "";
  if (!/^[0-9a-f]{64}$/.test(secret)) return;
  const { data } = await sb.rpc("quote_signed_alert", { p_secret: secret, p_token: token });
  for (const r of (data ?? []) as { email: string; org_name: string; number: number; title: string; signer_name: string; quote_id: string }[]) {
    const lien = await publicUrl(`/devis/${r.quote_id}`);
    await sendMail(r.email, `Devis n° ${r.number} signé par ${r.signer_name}`,
      `Bonne nouvelle : ${r.signer_name} vient de signer en ligne le devis n° ${r.number} (${r.title}) de ${r.org_name}.\n\nPlanifier les travaux ou créer la facture : ${lien}\n\nHomeco Maintenance`);
  }
}
