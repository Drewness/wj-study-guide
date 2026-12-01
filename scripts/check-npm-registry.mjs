import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const lockfile = JSON.parse(await readFile(new URL("../package-lock.json", import.meta.url), "utf8"));
let checked = 0;

for (const [name, entry] of Object.entries(lockfile.packages)) {
  if (!entry.resolved) continue;
  const url = new URL(entry.resolved);
  assert.equal(url.origin, "https://registry.npmjs.org", `${name} must resolve from public npm`);
  assert.equal(url.username + url.password, "", `${name} must not contain registry credentials`);
  checked += 1;
}

console.log(`Verified ${checked} dependency URLs use public npm.`);