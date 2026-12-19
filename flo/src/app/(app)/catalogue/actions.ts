"use server";
import { redirect } from "next/navigation";
import { versArticles, lireXlsx, type Article } from "@/lib/catalogue";
import { go } from "@/lib/form";
import { decode, parseCsv } from "@/lib/import";
import { createClient, getSession } from "@/lib/supabase/server";

// Import du fichier du client (.xlsx ou .csv) : remplace tout le catalogue, d'un coup.
export async function importCatalogue(fd: FormData) {
  const session = await getSession();
  if (!session?.organization) redirect("/connexion");
  if (session.role === "member") go("/catalogue", "erreur", "Seuls le propriétaire et les administrateurs importent le catalogue.");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) go("/catalogue", "erreur", "Choisissez le fichier Excel du catalogue.");
  if (file.size > 4 * 1024 * 1024) go("/catalogue", "erreur", "Fichier trop gros (4 Mo au plus, limite de l’hébergeur) : enregistrez-le en .xlsx, ou retirez les images et onglets inutiles.");
  if (/\.xls$/i.test(file.name)) go("/catalogue", "erreur", "Ancien format Excel (.xls) : ouvrez-le dans Excel et « Enregistrer sous » au format .xlsx.");
  const ab = await file.arrayBuffer(), buf = Buffer.from(ab);
  let rows: string[][] = [];
  try {
    rows = buf[0] === 0x50 && buf[1] === 0x4b ? lireXlsx(buf) : parseCsv(decode(ab)); // « PK » : un .xlsx est un zip
  } catch {
    go("/catalogue", "erreur", "Fichier illisible : envoyez le fichier Excel (.xlsx) ou un CSV.");
  }
  const res = versArticles(rows);
  if (typeof res === "string") go("/catalogue", "erreur", res);
  if (res.articles.length === 0) go("/catalogue", "erreur", "Aucun article trouvé sous la ligne d’en-tête.");
  if (res.articles.length > 20000) go("/catalogue", "erreur", "Plus de 20 000 articles : coupez le fichier en deux.");
  const sb = await createClient();
  const { data, error } = await sb.rpc("catalog_replace", { p_rows: res.articles });
  if (error) go("/catalogue", "erreur", error.code === "42501" ? "Import réservé au propriétaire et aux administrateurs." : "Import impossible, veuillez réessayer.");
  const sansPrix = res.articles.filter((a) => a.unit_cents === null).length;
  go("/catalogue", "info", `${data} articles importés${res.ignorees ? ` (${res.ignorees} lignes sans désignation ignorées)` : ""}${sansPrix ? ` · ${sansPrix} sans prix de vente` : ""}.`);
}

// Recherche pendant la saisie d'un devis (« unité » → unités intérieures et extérieures du catalogue).
export async function chercherArticles(q: string): Promise<(Article & { id: string })[]> {
  const t = String(q ?? "").trim().slice(0, 80);
  if (t.length < 2) return [];
  const { data } = await (await createClient()).rpc("search_articles", { p_q: t });
  return (data ?? []) as (Article & { id: string })[];
}
