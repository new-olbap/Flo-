// npx -y tsx src/lib/recherche.check.mjs
import assert from "node:assert/strict";
import { extrait } from "./recherche.ts";
assert.equal(extrait("Thermocouple changé", "thermo"), "Thermocouple changé");
const long = "Contrôle complet de la chaudière, nettoyage du brûleur et des électrodes. ".repeat(3) + "Thermocouple changé, essais OK. " + "Fin de visite. ".repeat(10);
const e = extrait(long, "THERMOCOUPLE");
assert.ok(e.startsWith("…") && e.endsWith("…") && e.includes("Thermocouple changé"), e);
assert.ok(extrait(long, "absent").startsWith("Contrôle"), "mot absent : début du texte");
assert.ok(!extrait(long, "visite").endsWith("……"));
console.log("OK : extrait de recherche");
