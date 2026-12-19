// The notebook entry rules: a good entry passes, and each mistake is caught
// with its own message.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const good = JSON.parse(readFileSync(path.join(root, "tests", "notebook-entries", "good.json"), "utf8"));
const scratch = mkdtempSync(path.join(tmpdir(), "registry-notebooks-"));
function check(entry) {
  const file = path.join(scratch, "entry.json");
  writeFileSync(file, JSON.stringify(entry));
  try {
    execFileSync(process.execPath, [path.join(root, "scripts", "build-index.mjs"), "--validate", file], { stdio: "pipe" });
    return "valid";
  } catch (error) {
    return String(error.stderr).split("\n").find(line => line.startsWith("Error:")) ?? String(error.stderr);
  }
}
const changed = change => { const entry = structuredClone(good); change(entry); return entry; };
const cases = [
  ["a good notebook", good, "valid"],
  ["an unpinned manifest", changed(e => { e.verified = false; e.manifest = "https://raw.githubusercontent.com/example/notebooks/main/counts.bln"; }), "pinned to a commit"],
  ["an unknown format", changed(e => { e.notebook.format = "docx"; }), "invalid notebook fields"],
  ["an input without sha256", changed(e => { delete e.notebook.inputs[0].sha256; }), "invalid notebook fields"],
  ["an input over plain http", changed(e => { e.notebook.inputs[0].url = "http://example.org/counts.tsv"; }), "invalid notebook fields"],
  ["two params with one name", changed(e => { e.notebook.params.push({ name: "sample" }); }), "invalid notebook fields"],
  ["verified, never run", changed(e => { e.notebook.run = null; }), "needs a run record"],
  ["not verified, not run yet", changed(e => { e.notebook.run = null; e.verified = false; }), "valid"],
  ["notebook fields on a package", changed(e => { e.kind = "package"; }), "invalid notebook fields"],
  ["a notebook without them", changed(e => { delete e.notebook; }), "invalid notebook fields"],
];
let failed = 0;
for (const [name, entry, expected] of cases) {
  const result = check(entry);
  if (!result.includes(expected)) { failed += 1; console.error(`${name}: expected "${expected}", got "${result}"`); }
}
if (failed) process.exit(1);
console.log(`${cases.length} notebook entry rules checked`);
