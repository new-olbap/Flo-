// Vérification rapide : npx -y tsx src/lib/devis.check.mjs
import assert from "node:assert/strict";
import { lireLignes, totaux } from "./devis";

const f = (o) => (k) => o[k] ?? "";
assert.deepEqual(lireLignes(f({ label_0: "Chaudière", price_0: "2 500", label_2: "Main d'œuvre", qty_2: "2,5", price_2: "45,50" })),
  [{ label: "Chaudière", qty: 1, unit_cents: 250000 }, { label: "Main d'œuvre", qty: 2.5, unit_cents: 4550 }]);
assert.equal(lireLignes(f({})), "Ajoutez au moins une ligne.");
assert.equal(lireLignes(f({ label_0: "x", price_0: "abc" })), "Ligne 1 : prix invalide.");
assert.equal(lireLignes(f({ label_0: "x", qty_0: "-1", price_0: "1" })), "Ligne 1 : quantité invalide.");
assert.equal(lireLignes(f({ label_0: "x", qty_0: "1,234", price_0: "1" })), "Ligne 1 : quantité invalide.");
assert.deepEqual(totaux([{ label: "a", qty: 2.5, unit_cents: 4550 }, { label: "b", qty: 1, unit_cents: 10000 }], 10), { ht: 21375, tva: 2138, ttc: 23513 });
assert.deepEqual(totaux([{ label: "a", qty: 1, unit_cents: 100 }], 0), { ht: 100, tva: 0, ttc: 100 });
console.log("OK : devis");
