// Vérification du choix du technicien : npx -y tsx src/lib/affectation.check.mjs → « OK : affectation »
import assert from "node:assert/strict";
import { classer, minutesDeTrajet } from "./affectation.ts";

// Points autour de Bordeaux (~1 km = 0,009° de latitude).
const P = (lat, lon) => ({ lat, lon });
const chantier = P(44.85, -0.58);
const day = "2027-03-02";

// Exemple du client : Alice est la plus proche maintenant, mais n'a pas le temps avant son rendez-vous suivant ;
// Bruno est plus loin, mais le chantier est sur son trajet et rentre dans ses horaires → Bruno.
const arrets = new Map([
  [`alice|${day}`, [
    { debut: 8 * 60, fin: 9 * 60, p: P(44.851, -0.581), label: "RDV Dupont 08:00" },          // juste à côté du chantier
    { debut: 10 * 60, fin: 11 * 60, p: P(44.95, -0.45), label: "RDV Leroy 10:00" },           // ~15 km plus loin
  ]],
  [`bruno|${day}`, [
    { debut: 8 * 60, fin: 9 * 60, p: P(44.80, -0.60), label: "RDV Martin 08:00" },            // ~6 km au sud
    { debut: 11 * 60, fin: 12 * 60, p: P(44.90, -0.56), label: "RDV Petit 11:00" },           // ~6 km au nord : chantier sur le trajet
  ]],
]);
const homes = new Map([["alice", P(44.84, -0.57)], ["bruno", P(44.70, -0.70)]]);
const creneaux = [{ user_id: "alice", day, time: "09:00" }, { user_id: "bruno", day, time: "09:30" }];
const res = classer(creneaux, chantier, 60, arrets, homes);
assert.equal(res.length, 1, "Alice ne peut pas : 09:00–10:00 puis 15 km avant 10:00");
assert.equal(res[0].user_id, "bruno");
assert.equal(res[0].depuis, "RDV Martin 08:00");
assert.equal(res[0].ensuite, "RDV Petit 11:00");
assert.ok(res[0].detour < 2, `chantier sur le trajet : détour ${res[0].detour.toFixed(1)} km`);

// Pas le temps d'arriver depuis le rendez-vous précédent → écarté
assert.equal(classer([{ user_id: "bruno", day, time: "09:00" }], P(44.95, -0.40), 60, arrets, homes).length, 0);

// Journée vide : départ du domicile ; le technicien qui habite le plus près passe devant
const vides = classer([{ user_id: "alice", day: "2027-03-03", time: "09:00" }, { user_id: "bruno", day: "2027-03-03", time: "09:00" }], chantier, 60, new Map(), homes);
assert.deepEqual(vides.map((p) => p.user_id), ["alice", "bruno"]);
assert.equal(vides[0].depuis, "son domicile");

// Domicile inconnu et aucun rendez-vous avant : impossible d'estimer → pas proposé
assert.equal(classer([{ user_id: "x", day, time: "09:00" }], chantier, 60, new Map(), new Map()).length, 0);

// Au plus 2 propositions par technicien et par jour
const many = ["08:00", "08:30", "09:00", "09:30"].map((time) => ({ user_id: "alice", day: "2027-03-04", time }));
assert.equal(classer(many, chantier, 30, new Map(), homes).length, 2);

assert.equal(minutesDeTrajet(chantier, chantier), 5);
console.log("OK : affectation");
