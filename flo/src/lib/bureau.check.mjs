// npx -y tsx src/lib/bureau.check.mjs : devis signé → à planifier, puis à facturer une fois le dernier passage fait.
import assert from "node:assert/strict";
import { suiteDevis } from "./bureau.ts";

const now = Date.parse("2026-12-19T12:00:00Z");
const devis = [{ id: "sans-rdv" }, { id: "fait" }, { id: "a-venir" }, { id: "en-deux-fois" }, { id: "facture" }];
const passages = [
  { id: "r1", quote_id: "fait", ends_at: "2026-12-18T10:00:00Z" },
  { id: "r2", quote_id: "a-venir", ends_at: "2026-12-22T10:00:00Z" },
  { id: "r3", quote_id: "en-deux-fois", ends_at: "2026-12-10T10:00:00Z" },
  { id: "r4", quote_id: "en-deux-fois", ends_at: "2026-12-29T10:00:00Z" },
  { id: "r5", quote_id: "facture", ends_at: "2026-12-01T10:00:00Z" },
];
const { aPlanifier, aFacturer } = suiteDevis(devis, passages, new Set(["facture"]), now);
assert.deepEqual(aPlanifier.map((q) => q.id), ["sans-rdv"]);
assert.deepEqual(aFacturer.map((x) => [x.devis.id, x.rdv]), [["fait", "r1"]]);
console.log("OK : bureau");
