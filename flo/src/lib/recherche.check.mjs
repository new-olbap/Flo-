// npx -y tsx src/lib/recherche.check.mjs
import assert from "node:assert/strict";
import { extrait, plain } from "./recherche.ts";
assert.equal(plain("Hélène BŒUF à Lège-Cap-Ferret"), "helene boeuf a lege-cap-ferret"); // identique au test SQL de public.plain()
assert.equal(plain("Judaïque"), "judaique");
assert.equal(extrait("Thermocouple changé", "thermo"), "Thermocouple changé");
const long = "Contrôle complet de la chaudière, nettoyage du brûleur et des électrodes. ".repeat(3) + "Thermocouple changé, essais OK. " + "Fin de visite. ".repeat(10);
const e = extrait(long, "THERMOCOUPLE");
assert.ok(e.startsWith("…") && e.endsWith("…") && e.includes("Thermocouple changé"), e);
assert.ok(extrait(long, "thermocouple change").includes("Thermocouple changé"), "extrait sans accents");
assert.ok(extrait(long, "absent").startsWith("Contrôle"), "mot absent : début du texte");
console.log("OK : recherche sans accents");
