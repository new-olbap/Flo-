// Vérification rapide : node --experimental-strip-types src/lib/tournee.check.mjs
import assert from "node:assert/strict";
import { km, longueur, ordreSuggere, lienItineraire } from "./tournee.ts";

const bordeaux = { lat: 44.8378, lon: -0.5792 }, langon = { lat: 44.552, lon: -0.2455 };
const cadillac = { lat: 44.637, lon: -0.318 }, merignac = { lat: 44.842, lon: -0.645 };
assert.ok(Math.abs(km(bordeaux, langon) - 41) < 2, "Bordeaux–Langon ≈ 41 km");

// Ordre de saisie en zig-zag : Langon, Mérignac, Cadillac → la suggestion passe par Cadillac avant/après Langon.
const stops = [langon, merignac, cadillac];
const o = ordreSuggere(stops, bordeaux);
assert.equal(new Set(o).size, 3);
assert.ok(longueur(o.map((i) => stops[i]), bordeaux) < longueur(stops, bordeaux));
assert.equal(Math.abs(o.indexOf(0) - o.indexOf(2)), 1, "Langon et Cadillac côte à côte");
assert.deepEqual(ordreSuggere([], null), []);

const u = new URL(lienItineraire(["1 rue A", "2 rue B"], "Dépôt"));
assert.equal(u.searchParams.get("origin"), "Dépôt");
assert.equal(u.searchParams.get("waypoints"), "1 rue A|2 rue B");
console.log("OK : tournée");
