// Catalogue d'articles : lecture du fichier Excel (.xlsx) ou CSV du client, et repérage des colonnes.
import { inflateRawSync } from "node:zlib";

export type Article = { reference: string | null; designation: string; brand: string | null; unit_cents: number | null; cost_cents: number | null };

// ----- .xlsx : un zip de fichiers XML ; on lit les valeurs enregistrées de la première feuille -----
function unzip(buf: Buffer, want: (name: string) => boolean) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error("pas un fichier Excel");
  const files = new Map<string, string>();
  for (let i = 0, p = buf.readUInt32LE(eocd + 16), n = buf.readUInt16LE(eocd + 10); i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("fichier Excel abîmé");
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28);
    const extra = buf.readUInt16LE(p + 30), comment = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    if (want(name)) {
      const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
      const data = buf.subarray(start, start + size);
      // maxOutputLength : protège contre un faux fichier qui se décompresse en gigaoctets
      files.set(name, (method === 8 ? inflateRawSync(data, { maxOutputLength: 60 * 1024 * 1024 }) : data).toString("utf8"));
    }
    p += 46 + nameLen + extra + comment;
  }
  return files;
}

const xmlText = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (_, e: string) =>
  ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" } as Record<string, string>)[e.toLowerCase()]
  ?? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)));
const colIndex = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

export function lireXlsx(buf: Buffer): string[][] {
  const files = unzip(buf, (n) => n === "xl/workbook.xml" || n === "xl/_rels/workbook.xml.rels" || n === "xl/sharedStrings.xml" || n.startsWith("xl/worksheets/"));
  // Première feuille du classeur (dans l'ordre des onglets), sinon sheet1.xml.
  const rid = files.get("xl/workbook.xml")?.match(/<sheet\b[^>]*\br:id="([^"]+)"/)?.[1];
  const target = rid && files.get("xl/_rels/workbook.xml.rels")?.match(new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"|<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${rid}"`));
  const path = target ? "xl/" + (target[1] ?? target[2]).replace(/^\/?xl\//, "").replace(/^\//, "") : "xl/worksheets/sheet1.xml";
  const sheet = files.get(path) ?? files.get("xl/worksheets/sheet1.xml");
  if (!sheet) throw new Error("feuille introuvable");
  const shared = [...(files.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => [...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlText(t[1])).join(""));
  const rows: string[][] = [];
  for (const r of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = c[1].match(/\br="([A-Z]+)\d+"/)?.[1], type = c[1].match(/\bt="(\w+)"/)?.[1], body = c[2] ?? "";
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      const value = type === "s" ? shared[Number(v)] ?? "" : type === "inlineStr" ? xmlText(body) : v !== undefined ? xmlText(v) : "";
      row[ref ? colIndex(ref) : row.length] = value;
    }
    rows.push(Array.from(row, (x) => x ?? ""));
  }
  return rows.filter((r) => r.some((f) => f.trim()));
}

// ----- Colonnes : repérées par les mots de l'en-tête (sans accents ni majuscules) -----
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const COLONNES: [keyof Article, RegExp][] = [ // le premier motif reconnu l'emporte : du plus précis au plus vague
  ["cost_cents", /\b(achat|cout|pa|prix net|net)\b/],
  ["unit_cents", /\b(vente|pv|public|tarif|prix|pu)\b/],
  ["designation", /\b(designation|libelle|description|intitule)\b/],
  ["reference", /\b(ref|reference|code|sku|article)\b/],
  ["brand", /\b(marque|fabricant|constructeur)\b/],
  ["designation", /\b(produit|nom)\b/],
];

// Ligne d'en-tête (parmi les 10 premières) : celle où l'on reconnaît une désignation. Renvoie l'index de chaque colonne.
export function colonnes(rows: string[][]): { header: number; cols: Partial<Record<keyof Article, number>> } | null {
  for (let h = 0; h < Math.min(rows.length, 10); h++) {
    const cols: Partial<Record<keyof Article, number>> = {};
    rows[h].forEach((cell, i) => {
      const t = norm(cell);
      const hit = COLONNES.find(([k, re]) => cols[k] === undefined && re.test(t));
      if (hit) cols[hit[0]] = i;
    });
    if (cols.designation !== undefined) return { header: h, cols };
  }
  return null;
}

// "1 234,50 €" / "1.234,50" / "890.5" (nombre Excel) → centimes ; vide ou illisible → null.
export function prixCentimes(v: string | undefined): number | null {
  let t = (v ?? "").replace(/[\s\u00a0\u202f€]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", "."); // écrit à la française : 1.234,50
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const c = Math.round(Number(t) * 100);
  return c <= 100000000 ? c : null;
}

export function versArticles(rows: string[][]): { articles: Article[]; ignorees: number } | string {
  const found = colonnes(rows);
  if (!found) return "Colonne « Désignation » (ou « Libellé », « Description ») introuvable dans les 10 premières lignes.";
  const { header, cols } = found;
  const cell = (r: string[], k: keyof Article) => (cols[k] === undefined ? "" : (r[cols[k]!] ?? "").trim());
  const articles: Article[] = [];
  let ignorees = 0;
  for (const r of rows.slice(header + 1)) {
    const designation = cell(r, "designation").slice(0, 300);
    if (!designation) { ignorees++; continue; }
    articles.push({
      reference: cell(r, "reference").slice(0, 80) || null, designation, brand: cell(r, "brand").slice(0, 80) || null,
      unit_cents: prixCentimes(cell(r, "unit_cents")), cost_cents: prixCentimes(cell(r, "cost_cents")),
    });
  }
  return { articles, ignorees };
}
