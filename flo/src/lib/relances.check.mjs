// npx -y tsx src/lib/relances.check.mjs : une relance notée met la ligne en pause 7 jours, avec l'historique.
import assert from "node:assert/strict";
import { suivre } from "./relances.ts";

const c = { id: "c", first_name: null, last_name: "Martin", phone: null, email: null };
const row = (ref) => ({ kind: "quote", ref, c, why: "", text: "" });
const now = Date.parse("2026-12-19T10:00:00Z");
const faits = [
  { ref_id: "a", done_at: "2026-12-17T09:00:00Z", done_by: "u1" }, // il y a 2 jours
  { ref_id: "a", done_at: "2026-12-01T09:00:00Z", done_by: "u2" },
  { ref_id: "b", done_at: "2026-12-10T09:00:00Z", done_by: "u9" }, // il y a 9 jours, auteur parti
];
const [a, b, x] = suivre([row("a"), row("b"), row("x")], faits, new Map([["u1", "Julie"], ["u2", "Marc"]]), now);
assert.equal(a.enPause, true);
assert.deepEqual(a.suivi, { n: 2, at: "2026-12-17T09:00:00Z", by: "Julie" });
assert.equal(b.enPause, false);
assert.equal(b.suivi.by, "l’équipe");
assert.equal(x.suivi, undefined);
assert.equal(x.enPause, undefined);
console.log("OK : relances");

// Rappel automatique : affiché seulement s'il a pu partir (portable ou e-mail), sinon on dit qu'il n'y en a pas eu.
const { rappelAuto } = await import("./relances.ts");
assert.equal(rappelAuto(undefined, { phone: "0612345678", email: null }), null);
assert.equal(rappelAuto("2026-12-12T16:00:00Z", { phone: "06 12 34 56 78", email: null }), "Rappel automatique envoyé au client le 12 décembre");
assert.equal(rappelAuto("2026-12-12T16:00:00Z", { phone: "05 56 11 22 03", email: "a@b.fr" }), "Rappel automatique envoyé au client le 12 décembre");
assert.equal(rappelAuto("2026-12-12T16:00:00Z", { phone: "05 56 11 22 03", email: null }), "Aucun rappel automatique : ni portable ni e-mail");
