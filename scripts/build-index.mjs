import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entriesRoot = path.join(root, "entries");
const apiRoot = path.join(root, "registry", "v1");
const allowedKinds = new Set(["lesson", "notebook", "package", "workflow", "tool", "dataset", "provider"]);
const notebookFormats = new Set(["bln", "ipynb", "qmd", "rmd"]);
const notebookLanguages = new Set(["biolang", "python", "r", "javascript", "typescript", "dotnet", "go", "dart", "c", "sh"]);
const allowedStatuses = new Set(["preview", "stable", "deprecated", "withdrawn"]);
const allowedRuntimes = new Set(["browser", "desktop", "somer", "cli", "sdk"]);
const sdkNames = new Set(["python", "r", "javascript", "dotnet", "go", "dart", "react-native"]);
const siteOrigin = "https://registry.biolang.dev/";
// Manifests kept in this repository but served from GitHub.
const repoOrigin = "https://raw.githubusercontent.com/oriclabs/biolang-registry/main/";
const allowedAccess = new Set(["public", "registration", "controlled"]);
const allowedAuthentication = new Set(["none", "api-key", "oauth", "controlled"]);
const movingReference = /\/(?:main|master|latest)\//i;

function filesBelow(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(item => {
    const target = path.join(directory, item.name);
    return item.isDirectory() ? filesBelow(target) : item.name.endsWith(".json") ? [target] : [];
  });
}

function fail(file, message) { throw new Error(`${path.relative(root, file)}: ${message}`); }
function uniqueStrings(values) { return Array.isArray(values) && values.every(value => typeof value === "string") && new Set(values).size === values.length; }
const discoveryFields = ["problems", "methods", "plots", "terms", "aliases", "functions"];
const requiredDiscoveryFields = new Set(["problems", "methods", "terms", "aliases"]);
function validDiscoverability(value) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    discoveryFields.every(field => uniqueStrings(value[field]) && (!requiredDiscoveryFields.has(field) || value[field].length > 0) &&
      value[field].every(term => term.trim() === term && term.length > 1));
}
function discoveryTerms(entry) {
  return discoveryFields.flatMap(field => entry.discoverability?.[field] ?? []);
}
function validId(value) { return /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/.test(value); }
function hasMojibake(value) {
  if (typeof value === "string") return /(?:Ã.|Â.|â[€‚]|�)/u.test(value);
  if (Array.isArray(value)) return value.some(hasMojibake);
  return value && typeof value === "object" && Object.values(value).some(hasMojibake);
}
function compareVersionsDescending(left, right) {
  const parse = value => {
    const [base, suffix = ""] = value.split(/-(.*)/s, 2);
    return { numbers: base.split(".").map(Number), suffix };
  };
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < 3; index += 1) {
    if (a.numbers[index] !== b.numbers[index]) return b.numbers[index] - a.numbers[index];
  }
  if (!a.suffix && b.suffix) return -1;
  if (a.suffix && !b.suffix) return 1;
  return b.suffix.localeCompare(a.suffix);
}

function validate(entry, file) {
  if (hasMojibake(entry)) fail(file, "contains likely mojibake; save source metadata as UTF-8 and repair the text");
  if (entry.schema !== 1 || !allowedKinds.has(entry.kind)) fail(file, "invalid schema or kind");
  if (!validId(entry.id) || entry.id !== `${entry.publisher}/${entry.name}`) fail(file, "id must equal publisher/name");
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(entry.version) ||
      entry.version.split("-", 1)[0].split(".").some(part => !Number.isSafeInteger(Number(part)))) fail(file, "version must be semantic and use safe numeric components");
  if (!allowedStatuses.has(entry.status) || typeof entry.verified !== "boolean") fail(file, "invalid status/trust fields");
  if (!/^https:\/\//.test(entry.manifest) || !/^[a-f0-9]{64}$/.test(entry.manifestSha256)) fail(file, "manifest requires HTTPS and lowercase SHA-256");
  if (entry.verified && movingReference.test(entry.manifest)) fail(file, "verified entries cannot use a moving manifest reference");
  if (!entry.compatibility || !Array.isArray(entry.compatibility.runtimes) || !entry.compatibility.runtimes.length || entry.compatibility.runtimes.some(value => !allowedRuntimes.has(value))) fail(file, "invalid runtime compatibility");
  if (!uniqueStrings(entry.categories) || !entry.categories.length || entry.categories.some(value => !/^[a-z0-9][a-z0-9-]*$/.test(value))) fail(file, "categories must be unique slugs");
  if (!uniqueStrings(entry.tags)) fail(file, "tags must be a unique string array");
  if (entry.kind === "lesson" && !validDiscoverability(entry.discoverability)) {
    fail(file, "lesson discoverability must provide problems, methods, plots, terms, aliases, and functions arrays; only plots and functions may be empty");
  }
  if (!/^https:\/\//.test(entry.sourceRepository)) fail(file, "sourceRepository must use HTTPS");
  for (const key of ["title", "summary", "publisher", "name", "publishedAt", "licence", "validation"]) if (!entry[key]) fail(file, `missing ${key}`);
  if (entry.series && (entry.kind !== "lesson" || !/^[a-z0-9][a-z0-9._-]*$/.test(entry.series.id ?? "") ||
      !entry.series.title || !/^https:\/\//.test(entry.series.url ?? "") || !Number.isInteger(entry.series.order) ||
      entry.series.order < 0 || !entry.series.chapter)) fail(file, "invalid lesson series fields");
  if (entry.kind === "dataset") {
    const data = entry.dataset;
    if (!data || !validId(data.provider ?? "") || !allowedAccess.has(data.access) ||
        !uniqueStrings(data.formats) || !data.formats.length || !uniqueStrings(data.modalities) || !uniqueStrings(data.organisms) ||
        !Number.isInteger(data.fileCount) || data.fileCount < 1 || !Number.isSafeInteger(data.totalBytes) || data.totalBytes < 1) fail(file, "invalid dataset discovery fields");
  }
  if (entry.package !== undefined) {
    const info = entry.package;
    const sdk = info?.sdk;
    const sdkList = value => uniqueStrings(value) && value.every(name => sdkNames.has(name));
    if (entry.kind !== "package" || !info || typeof info.bundled !== "boolean" ||
        !Array.isArray(info.features) || info.features.some(text => typeof text !== "string" || !text.trim()) ||
        !uniqueStrings(info.functions) || info.functions.some(name => !/^[A-Za-z_]\w*$/.test(name)) ||
        !Number.isInteger(info.documented) || info.documented < 0 || info.documented > info.functions.length ||
        !info.dependencies || typeof info.dependencies !== "object" || Array.isArray(info.dependencies) ||
        Object.entries(info.dependencies).some(([name, range]) => !/^[a-z][a-z0-9_-]*$/.test(name) || typeof range !== "string" || !range) ||
        (info.capabilities !== null && !uniqueStrings(info.capabilities)) ||
        !sdk || !sdkList(sdk.typedMethods) || !sdkList(sdk.dynamicUse) || !sdkList(sdk.registerPackage) || typeof sdk.plainNames !== "boolean" ||
        !info.tests || !Number.isInteger(info.tests.files) || !Number.isInteger(info.tests.functions) || !uniqueStrings(info.tests.passedOn)) {
      fail(file, "invalid package fields");
    }
  }
  if (entry.kind === "notebook" || entry.notebook !== undefined) {
    const info = entry.notebook;
    const identifier = value => /^[A-Za-z_][A-Za-z0-9_]*$/.test(value ?? "");
    const date = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? "");
    if (entry.kind !== "notebook" || !info || !notebookFormats.has(info.format) ||
        !uniqueStrings(info.languages) || !info.languages.length || info.languages.some(name => !notebookLanguages.has(name)) ||
        !Number.isSafeInteger(info.bytes) || info.bytes < 1 ||
        !Array.isArray(info.inputs) || info.inputs.some(input => !identifier(input?.name) || !/^https:\/\//.test(input.url ?? "") ||
          !/^[a-f0-9]{64}$/.test(input.sha256 ?? "") || !Number.isSafeInteger(input.bytes) || input.bytes < 1) ||
        new Set(info.inputs.map(input => input.name)).size !== info.inputs.length ||
        !Array.isArray(info.params) || info.params.some(param => !identifier(param?.name)) ||
        new Set(info.params.map(param => param.name)).size !== info.params.length ||
        (info.run !== null && (!info.run || !/^\d+\.\d+\.\d+/.test(info.run.biolang ?? "") || !date(info.run.on) ||
          typeof info.run.seconds !== "number" || info.run.seconds < 0 || !["full", "sample"].includes(info.run.data)))) {
      fail(file, "invalid notebook fields");
    }
    // The manifest is the notebook itself: it must name one exact file, never a branch.
    if (movingReference.test(entry.manifest)) fail(file, "a notebook's manifest must be pinned to a commit or release, not a branch");
    if (entry.verified && info.run === null) fail(file, "a verified notebook needs a run record");
  }
  if (entry.signature !== undefined && (!/^[a-f0-9]{16}$/.test(entry.signature?.keyId ?? "") ||
      !/^[A-Za-z0-9+/]{86}==$/.test(entry.signature?.ed25519 ?? ""))) fail(file, "signature needs a 16-hex keyId and an Ed25519 signature in base64");
  // A manifest this site serves must be here, with the bytes the entry pins.
  if (entry.manifest.startsWith(siteOrigin)) {
    const local = path.join(root, "registry", ...entry.manifest.slice(siteOrigin.length).split("/"));
    if (!existsSync(local)) fail(file, `manifest ${path.relative(root, local)} is missing`);
    if (createHash("sha256").update(readFileSync(local)).digest("hex") !== entry.manifestSha256) fail(file, `manifest ${path.relative(root, local)} does not match manifestSha256`);
  }
  // A manifest kept in this repository must have the bytes the entry pins.
  if (entry.manifest.startsWith(repoOrigin)) {
    const local = path.join(root, ...entry.manifest.slice(repoOrigin.length).split("/"));
    if (!existsSync(local)) fail(file, `manifest ${path.relative(root, local)} is missing`);
    if (createHash("sha256").update(readFileSync(local)).digest("hex") !== entry.manifestSha256) fail(file, `manifest ${path.relative(root, local)} does not match manifestSha256`);
  }
  if (entry.kind === "provider") {
    const provider = entry.provider;
    if (!provider?.adapter || !allowedAuthentication.has(provider.authentication) || !uniqueStrings(provider.capabilities) || !provider.capabilities.length || !/^https:\/\//.test(provider.apiDocumentation ?? "")) fail(file, "invalid provider discovery fields");
  }
}

function render(value) { return `${JSON.stringify(value, null, 2)}\n`; }
function title(slug) { return slug.split("-").map(word => word.slice(0, 1).toUpperCase() + word.slice(1)).join(" "); }

// `--validate FILE...` checks entries that are not in entries/ (tests use it) and writes nothing.
const validateAt = process.argv.indexOf("--validate");
if (validateAt >= 0) {
  for (const file of process.argv.slice(validateAt + 1)) validate(JSON.parse(readFileSync(file, "utf8")), path.resolve(file));
  console.log("valid");
  process.exit(0);
}

const entries = filesBelow(entriesRoot).map(file => { const entry = JSON.parse(readFileSync(file, "utf8")); validate(entry, file); return entry; });
entries.sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id) || compareVersionsDescending(a.version, b.version));
const activeEntries = entries.filter(entry => entry.status !== "withdrawn");
const identities = entries.map(entry => `${entry.id}@${entry.version}`);
if (new Set(identities).size !== identities.length) throw new Error("duplicate registry id + version");
const providerIds = new Set(entries.filter(entry => entry.kind === "provider").map(entry => entry.id));
for (const entry of entries.filter(entry => entry.kind === "dataset")) {
  if (!providerIds.has(entry.dataset.provider)) throw new Error(`${entry.id}: provider '${entry.dataset.provider}' is not registered`);
}

const categories = [...new Set(activeEntries.flatMap(entry => entry.categories))].sort().map(id => {
  const matches = activeEntries.filter(entry => entry.categories.includes(id));
  return { id, title: title(id), count: matches.length, kinds: [...new Set(matches.map(entry => entry.kind))].sort() };
});
const searchDocuments = activeEntries.map(entry => ({
  id: entry.id,
  version: entry.version,
  kind: entry.kind,
  title: entry.title,
  summary: entry.summary,
  categories: entry.categories,
  tags: entry.tags,
  discoverability: entry.discoverability,
  text: [entry.id, entry.title, entry.summary, entry.publisher, ...entry.categories, ...entry.tags,
    ...discoveryTerms(entry),
    entry.dataset?.provider ?? "",
    ...(entry.dataset?.formats ?? []), ...(entry.dataset?.modalities ?? []), ...(entry.dataset?.organisms ?? []),
    entry.provider?.adapter ?? "", entry.provider?.authentication ?? "", ...(entry.provider?.capabilities ?? []),
    entry.series?.id ?? "", entry.series?.title ?? "", entry.series?.chapter ?? "",
    ...(entry.notebook ? [entry.notebook.format] : []), ...(entry.notebook?.languages ?? []), ...(entry.notebook?.inputs ?? []).map(input => input.title ?? input.name),
    ...(entry.package?.features ?? []), ...(entry.package?.functions ?? []), ...Object.keys(entry.package?.dependencies ?? {})].join(" ").toLowerCase()
}));

const outputs = new Map([
  [path.join(apiRoot, "index.json"), { schema: 1, entries }],
  [path.join(apiRoot, "search-index.json"), { schema: 1, documents: searchDocuments }],
  [path.join(apiRoot, "categories.json"), { schema: 1, categories }],
  [path.join(apiRoot, "datasets.json"), { schema: 1, entries: activeEntries.filter(entry => entry.kind === "dataset") }],
  [path.join(apiRoot, "providers.json"), { schema: 1, entries: activeEntries.filter(entry => entry.kind === "provider") }],
  [path.join(apiRoot, "packages.json"), { schema: 1, entries: activeEntries.filter(entry => entry.kind === "package") }],
  [path.join(apiRoot, "notebooks.json"), { schema: 1, entries: activeEntries.filter(entry => entry.kind === "notebook" || entry.kind === "lesson") }],
  [path.join(apiRoot, "api.json"), {
    schema: 1,
    endpoints: {
      index: "index.json",
      search: "search-index.json",
      categories: "categories.json",
      datasets: "datasets.json",
      providers: "providers.json",
      packages: "packages.json",
      notebooks: "notebooks.json",
      packageManifest: "manifests/packages/{name}-{version}.json",
      entry: "entries/{kind}/{publisher}/{name}/{version}.json",
      category: "categories/{category}.json",
      open: "https://notebook.biolang.dev/{publisher}/{name}@{version}"
    }
  }]
]);
for (const entry of entries) outputs.set(path.join(apiRoot, "entries", entry.kind, entry.publisher, entry.name, `${entry.version}.json`), entry);
for (const category of categories) outputs.set(path.join(apiRoot, "categories", `${category.id}.json`), { schema: 1, category, entries: activeEntries.filter(entry => entry.categories.includes(category.id)) });

const check = process.argv.includes("--check");
for (const [file, value] of outputs) {
  const expected = render(value);
  if (check) {
    let current;
    try { current = readFileSync(file, "utf8"); } catch { throw new Error(`${path.relative(root, file)} is missing; run npm run build`); }
    if (current !== expected) throw new Error(`${path.relative(root, file)} is stale; run npm run build`);
  } else {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, expected);
  }
}
// Generated documents no entry or category produces any more (an old
// version's page, a category nothing uses) are removed; --check fails on them.
const generatedRoots = [path.join(apiRoot, "entries"), path.join(apiRoot, "categories")];
const leftovers = generatedRoots.filter(existsSync).flatMap(filesBelow).filter(file => !outputs.has(file));
if (check && leftovers.length) {
  throw new Error(`${leftovers.length} generated documents no entry produces, such as ${path.relative(root, leftovers[0])}; run npm run build`);
}
for (const file of leftovers) rmSync(file);
for (const dir of generatedRoots) if (existsSync(dir)) removeEmptyFolders(dir);
function removeEmptyFolders(dir) {
  for (const item of readdirSync(dir, { withFileTypes: true })) if (item.isDirectory()) removeEmptyFolders(path.join(dir, item.name));
  if (dir !== apiRoot && !readdirSync(dir).length && !generatedRoots.includes(dir)) rmSync(dir, { recursive: true });
}
console.log(`${entries.length} entries, ${categories.length} categories, and ${outputs.size} API documents ${check ? "checked" : "written"}${leftovers.length ? `; ${leftovers.length} leftover documents removed` : ""}.`);
