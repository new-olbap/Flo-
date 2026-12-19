// Vérification de la lecture du catalogue : npx -y tsx src/lib/catalogue.check.mjs → « OK : catalogue »
import assert from "node:assert/strict";
import { crc32, deflateRawSync } from "node:zlib";
import { colonnes, lireXlsx, prixCentimes, versArticles } from "./catalogue.ts";

// Petit .xlsx fabriqué à la main : un fichier compressé (deflate), les autres stockés tels quels.
function zip(files) {
  const locals = [], centrals = [];
  let off = 0;
  for (const [name, text, deflate] of files) {
    const raw = Buffer.from(text), data = deflate ? deflateRawSync(raw) : raw, n = Buffer.from(name);
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(deflate ? 8 : 0, 8);
    head.writeUInt32LE(crc32(raw), 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(deflate ? 8 : 0, 10);
    cen.writeUInt32LE(crc32(raw), 16); cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(raw.length, 24); cen.writeUInt16LE(n.length, 28); cen.writeUInt32LE(off, 42);
    locals.push(head, n, data); centrals.push(cen, n); off += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, dir, end]);
}

const xlsx = zip([
  ["xl/workbook.xml", '<workbook><sheets><sheet name="Tarifs" sheetId="1" r:id="rId7"/></sheets></workbook>'],
  ["xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId7" Type="x" Target="worksheets/sheet2.xml"/></Relationships>'],
  ["xl/sharedStrings.xml", "<sst><si><t>Réf.</t></si><si><t>Désignation</t></si><si><t>Prix d’achat HT</t></si><si><t>Prix de vente HT</t></si>"
    + "<si><r><t>Unité intérieure </t></r><r><t>2,5 kW &amp; télécommande</t></r></si><si><t>DAI-FTXM25</t></si></sst>", true],
  ["xl/worksheets/sheet2.xml", '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Catalogue 2026</t></is></c></row>'
    + '<row r="3"><c r="A3" t="s"><v>0</v></c><c r="B3" t="s"><v>1</v></c><c r="C3" t="s"><v>2</v></c><c r="D3" t="s"><v>3</v></c></row>'
    + '<row r="4"><c r="A4" t="s"><v>5</v></c><c r="B4" t="s"><v>4</v></c><c r="C4"><v>610.33333</v></c><c r="D4"><v>890</v></c></row>'
    + '<row r="5"><c r="B5" t="str"><v>Liaison 1/4 - 3/8</v></c><c r="D5"><v>25.5</v></c></row>'
    + '<row r="6"><c r="C6"><v>12</v></c></row></sheetData></worksheet>', true],
]);

const rows = lireXlsx(xlsx);
assert.deepEqual(rows[0], ["Catalogue 2026"]);
assert.deepEqual(rows[3], ["", "Liaison 1/4 - 3/8", "", "25.5"], "cellule vide au milieu d'une ligne");
const res = versArticles(rows);
assert.equal(typeof res, "object");
assert.deepEqual(res.articles, [
  { reference: "DAI-FTXM25", designation: "Unité intérieure 2,5 kW & télécommande", brand: null, unit_cents: 89000, cost_cents: 61033 },
  { reference: null, designation: "Liaison 1/4 - 3/8", brand: null, unit_cents: 2550, cost_cents: null },
]);
assert.equal(res.ignorees, 1, "ligne sans désignation ignorée");

// Colonnes reconnues malgré des intitulés différents
assert.deepEqual(colonnes([["Code article", "Libellé", "Marque", "PA", "PV TTC"]]).cols, { reference: 0, designation: 1, brand: 2, cost_cents: 3, unit_cents: 4 });
assert.deepEqual(colonnes([["Désignation article", "Prix net"]]).cols, { designation: 0, cost_cents: 1 });
assert.equal(colonnes([["A", "B"], ["1", "2"]]), null);
assert.equal(typeof versArticles([["Prix"], ["12"]]), "string", "pas de désignation → message d'erreur");

assert.equal(prixCentimes("1 234,50 €"), 123450);
assert.equal(prixCentimes("1.234,50"), 123450);
assert.equal(prixCentimes("61.6666"), 6167);
assert.equal(prixCentimes("sur devis"), null);
assert.equal(prixCentimes(""), null);
assert.throws(() => lireXlsx(Buffer.from("pas un zip")));

console.log("OK : catalogue");
