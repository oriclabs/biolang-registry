// Runs notebook entries the way a reader would: fetch the pinned file, check
// its sha256, fetch its inputs (`bl notebook prepare`, which checks theirs),
// then run every cell (`bl notebook`, which exits non-zero if any fails).
//
//   node scripts/run-notebooks.mjs [ENTRY.json ...] [--record]
//
// With no files it runs every notebook entry. `--record` writes the run into
// each entry that passed (`notebook.run`), for a publisher preparing a PR;
// CI only checks. `BL` names the bl program (default: bl on the PATH).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bl = process.env.BL || "bl";
const record = process.argv.includes("--record");
const named = process.argv.slice(2).filter(arg => !arg.startsWith("--"));
const below = dir => readdirSync(dir, { withFileTypes: true }).flatMap(item =>
  item.isDirectory() ? below(path.join(dir, item.name)) : item.name.endsWith(".json") ? [path.join(dir, item.name)] : []);
const files = named.length ? named.map(file => path.resolve(file)) : below(path.join(root, "entries"));
const notebooks = files.map(file => [file, JSON.parse(readFileSync(file, "utf8"))]).filter(([, entry]) => entry.kind === "notebook");
if (!notebooks.length) {
  console.log("no notebook entries to run");
  process.exit(0);
}

const version = execFileSync(bl, ["--version"], { encoding: "utf8" }).match(/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/)?.[0];
if (!version) throw new Error(`cannot tell the version of ${bl}`);
const work = path.join(tmpdir(), `registry-notebook-runs-${process.pid}`);
let failed = 0;
for (const [file, entry] of notebooks) {
  const label = `${entry.id}@${entry.version}`;
  try {
    const response = await fetch(entry.manifest);
    if (!response.ok) throw new Error(`the notebook could not be fetched: HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    if (sha256 !== entry.manifestSha256) throw new Error(`the notebook's sha256 is ${sha256}, not the ${entry.manifestSha256} the entry pins`);
    if (bytes.length !== entry.notebook.bytes) throw new Error(`the notebook has ${bytes.length} bytes, not ${entry.notebook.bytes}`);
    const folder = path.join(work, entry.publisher, `${entry.name}-${entry.version}`);
    mkdirSync(folder, { recursive: true });
    const notebook = path.join(folder, `${entry.name}.${entry.notebook.format}`);
    writeFileSync(notebook, bytes);
    const env = { ...process.env, BIOLANG_DATA_DIR: path.join(work, "data") };
    execFileSync(bl, ["notebook", "prepare", notebook], { stdio: "inherit", env });
    const started = performance.now();
    try {
      execFileSync(bl, ["notebook", notebook], { stdio: ["ignore", "pipe", "pipe"], env, cwd: folder, maxBuffer: 64 << 20 });
    } catch (error) {
      // The cell's error is in what the notebook printed: show its end.
      const said = `${error.stdout ?? ""}${error.stderr ?? ""}`.trimEnd().split("\n").slice(-25).join("\n");
      throw new Error(`a cell failed; the end of the notebook's output:\n${said}`);
    }
    const seconds = Math.round((performance.now() - started) / 100) / 10;
    console.log(`ran ${label} with bl ${version} in ${seconds} s`);
    if (record) {
      entry.notebook.run = { biolang: version, on: new Date().toISOString().slice(0, 10), seconds, data: entry.notebook.run?.data ?? "full" };
      writeFileSync(file, `${JSON.stringify(entry, null, 2)}\n`);
    }
  } catch (error) {
    failed += 1;
    console.error(`${label} did not run: ${error.message}`);
  }
}
rmSync(work, { recursive: true, force: true });
if (failed) process.exit(1);
