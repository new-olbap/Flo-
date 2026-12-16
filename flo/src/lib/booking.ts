import { headers } from "next/headers";

// Adresse publique (réservation, devis à signer…), sur le domaine où tourne l'app.
export async function publicUrl(path: string) {
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}${path}`;
}

export const bookingUrl = (slug: string) => publicUrl(`/r/${slug}`);
