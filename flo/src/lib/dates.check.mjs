// npx -y tsx src/lib/dates.check.mjs
import assert from "node:assert/strict";
import { plusMonths } from "./dates.ts";
assert.equal(plusMonths("2026-11-14", 12), "2027-11-14");
assert.equal(plusMonths("2026-01-31", 1), "2026-02-28");
assert.equal(plusMonths("2027-12-31", 2), "2028-02-29");
assert.equal(plusMonths("2026-12-24", 6), "2027-06-24");
console.log("OK : échéances plusMonths");
