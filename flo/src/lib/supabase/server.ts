import { cache } from "react";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

export async function createClient() {
  const store = await cookies();
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Appelé depuis un Server Component : le middleware rafraîchit déjà la session.
        }
      },
    },
  });
  // Une lecture qui échoue lève une erreur (page « Impossible de charger », error.tsx) au lieu de rendre une liste vide,
  // que le bureau prendrait pour « rien à faire ». Les écritures et les rpc gardent leur propre gestion d'erreur.
  const from = sb.from.bind(sb);
  sb.from = ((table: string) => {
    const q = from(table) as unknown as { select: (...a: unknown[]) => { throwOnError: () => unknown } }, select = q.select.bind(q);
    q.select = (...a) => select(...a).throwOnError() as ReturnType<typeof select>;
    return q;
  }) as unknown as typeof sb.from;
  return sb;
}

export type Role = "owner" | "admin" | "member";

// Utilisateur connecté + son entreprise, mis en cache pour la durée d'une requête.
export const getSession = cache(async () => {
  const sb = await createClient();
  // Vérifie la signature du jeton localement (clé publique du projet) : pas d'aller-retour vers Supabase.
  const { data } = await sb.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) return null;
  const user = { id, email: (data?.claims?.email as string | undefined) ?? "" };
  const [{ data: profile }, { data: membership }] = await Promise.all([
    sb.from("profiles").select("first_name").eq("id", user.id).maybeSingle(),
    // shortcut: une seule entreprise par utilisateur ; ajouter un sélecteur d'entreprise si besoin.
    sb.from("memberships").select("role, organization:organizations(id, name, timezone, slug, booking_enabled)").eq("user_id", user.id).limit(1).maybeSingle(),
  ]);
  return {
    user,
    firstName: (profile?.first_name as string | null) ?? "",
    role: (membership?.role as Role | undefined) ?? null,
    organization: (membership?.organization as unknown as { id: string; name: string; timezone: string; slug: string; booking_enabled: boolean } | null) ?? null,
  };
});
