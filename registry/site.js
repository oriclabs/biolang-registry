// The catalogue at registry.biolang.dev: a list to search and narrow, and a
// page for each entry. The functions that make the HTML take plain data, so
// scripts/check-catalog-ui.mjs runs them without a browser.

const KINDS = [["package", "Packages", "Package"], ["dataset", "Datasets", "Dataset"], ["workflow", "Workflows", "Workflow"], ["notebook", "Notebooks", "Notebook"], ["tool", "Tools", "Tool"], ["provider", "Data sources", "Data source"]];
// Entries carry about 40 narrow categories: a reader chooses from these.
const TOPICS = [
  ["single-cell", "Single cell", ["single-cell", "spatial"]],
  ["expression", "Gene expression", ["transcriptomics", "molecular-biology"]],
  ["genomes", "Genomes and variants", ["genomics", "genetics", "cancer", "sequencing", "microbiology", "functional-genomics"]],
  ["epigenomics", "Epigenomics", ["epigenomics"]],
  ["sequences", "Sequences and phylogeny", ["sequence-analysis", "phylogenetics"]],
  ["proteins", "Proteins and metabolites", ["proteomics", "metabolomics", "structural-biology"]],
  ["networks", "Networks and pathways", ["networks", "systems-biology", "pathways"]],
  ["statistics", "Statistics", ["statistics", "machine-learning", "clinical", "epidemiology", "pharmacology"]],
  ["services", "Databases and services", ["databases", "api", "messaging", "ai", "file-download"]],
  ["other", "Other", []],
];
// The newest published BioLang. A page shows only what works with it: change
// this when a release is out, and what is new in it appears.
export const RELEASED = "1.9.2";
// The first release with each way to get or load a package.
export const SINCE = { install: "1.10.0", python: "1.10.0", r: "1.10.0", javascript: "1.10.0", "react-native": "1.10.0", dotnet: "1.10.0", go: "1.10.0", dart: "1.10.0" };
const SDKS = [["python", "Python", (n) => `bl.use("${n}")`], ["r", "R", (n) => `bl_use("${n}")`], ["javascript", "JavaScript", (n) => `session.use("${n}")`], ["react-native", "React Native", (n) => `session.use("${n}")`], ["dotnet", "C#", (n) => `session.Use("${n}")`], ["go", "Go", (n) => `session.Use("${n}")`], ["dart", "Dart", (n) => `session.use("${n}")`]];
const NEEDS = { "net-read": "reads from the internet", "net-write": "sends to the internet", env: "reads environment variables", "fs-read": "reads files", "fs-write": "writes files", exec: "runs programs" };
const RUNTIMES = { cli: "command line", sdk: "SDKs", desktop: "desktop app", browser: "browser" };

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const count = (n, one, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
const bytes = (n) => { const u = ["B", "KB", "MB", "GB"]; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i += 1; } return `${i ? n.toFixed(1) : n} ${u[i]}`; };
// Only web addresses become links, whatever an entry says.
const web = (url) => (/^https:\/\//.test(url ?? "") ? esc(url) : "");
export const key = (e) => `${e.id}@${e.version}`;
const order = (a, b) => a.localeCompare(b, "en", { numeric: true });
const short = (version) => version.replace(/^(\d+\.\d+)\.0$/, "$1");
/** ">=1.9.1, <2.0.0" as it reads: every limit is kept. */
export const range = (text) => (text ?? "").split(",").map((part) => part.trim().replace(/^(>=|<=|>|<|=)\s*/, (_, op) => `${{ ">=": "≥", "<=": "≤" }[op] ?? op} `)).filter(Boolean).join(" and ");
const engine = (e) => /^>=\s*([\d.]+)/.exec(e.compatibility?.biolang ?? "")?.[1] ?? "";
const out = (version, released) => order(version, released) <= 0;
export const topicsOf = (e) => { const t = [...new Set(e.categories.flatMap((c) => TOPICS.filter((x) => x[2].includes(c)).map((x) => x[0])))]; return t.length ? t : ["other"]; };

const newer = (a, b) => b.version.localeCompare(a.version, "en", { numeric: true });
/** What the site lists: the newest version of each entry. Lessons are on Learn. */
export function listed(entries) {
  const seen = new Set();
  return entries.filter((e) => e.kind !== "lesson" && e.status !== "withdrawn").sort(newer).filter((e) => { const k = `${e.kind} ${e.id}`; return !seen.has(k) && seen.add(k); }).sort((a, b) => a.title.localeCompare(b.title));
}
const text = (e) => [e.id, e.title, e.summary, e.publisher, ...e.categories, ...e.tags, ...topicsOf(e).map((t) => TOPICS.find((x) => x[0] === t)[1]), ...Object.values(e.dataset ?? {}).flat(), ...Object.values(e.provider ?? {}).flat(), ...(e.notebook?.languages ?? []), ...(e.package?.features ?? []), ...(e.package?.functions ?? [])].join(" ").toLowerCase();
/** The entries for a search, best match first, or in order of title without one. */
export function find(entries, { q = "", kind = "", topic = "" }) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const rank = (e) => { const s = terms.join(" "); return e.name === s ? 0 : e.name.startsWith(s) ? 1 : e.title.toLowerCase().includes(s) ? 2 : `${e.name} ${e.title}`.toLowerCase().includes(terms[0]) ? 3 : 4; };
  const found = entries.filter((e) => (!kind || e.kind === kind) && (!topic || topicsOf(e).includes(topic)) && terms.every((t) => text(e).includes(t)));
  return terms.length ? found.map((e) => [rank(e), e]).sort((a, b) => a[0] - b[0]).map((x) => x[1]) : found;
}
/** A page address for these choices. */
export function address(choices) {
  const p = new URLSearchParams(); for (const name of ["q", "kind", "topic", "entry"]) if (choices[name]) p.set(name, choices[name]);
  const s = p.toString().replace(/%2F/g, "/").replace(/%40/g, "@"); return s ? `/?${s}` : "/";
}

// "Hi-C: ICE normalization…" under the title "Hi-C" says it twice.
function summary(e) { const s = e.summary; const i = s.indexOf(": "); if (i < 0 || !s.slice(i + 2).trim() || !(e.title.toLowerCase().includes(s.slice(0, i).toLowerCase()) || s.slice(0, i).toLowerCase().includes(e.title.toLowerCase()))) return s; const rest = s.slice(i + 2); return rest[0].toUpperCase() + rest.slice(1); }
function row(e) {
  const facts = [e.kind !== "package" && KINDS.find((k) => k[0] === e.kind)?.[2], e.package && count(e.package.functions.length, "function"), engine(e) && !out(engine(e), RELEASED) && `BioLang ${short(engine(e))}, not released yet`, e.dataset && bytes(e.dataset.totalBytes)].filter(Boolean);
  return `<li><a href="${esc(address({ entry: key(e) }))}"><span class="name"><b>${esc(e.title)}</b> <code>${esc(e.name)}</code></span><span class="about">${esc(summary(e))}</span><span class="extra">${facts.map((f) => `<span>${esc(f)}</span>`).join("")}</span></a></li>`;
}
/** The list for these choices: under topic headings, or by best match when searching. */
export function results(entries, choices) {
  const found = find(entries, choices);
  if (!found.length) return `<div class="none"><p><b>Nothing matches.</b> Try fewer words${choices.kind || choices.topic ? `, or <a href="${esc(address({ q: choices.q }))}">look in every type and topic</a>` : ""}.</p></div>`;
  if (choices.q || choices.topic) return `<ul class="entries">${found.map(row).join("")}</ul>`;
  return TOPICS.map(([id, label]) => { const of = found.filter((e) => topicsOf(e)[0] === id); return of.length ? `<section><h2 id="t-${id}">${label}</h2><ul class="entries">${of.map(row).join("")}</ul></section>` : ""; }).join("");
}
export function filters(entries, choices) {
  const n = (c) => find(entries, { ...choices, ...c }).length;
  const link = (c, label) => { const on = Object.entries(c).every(([k, v]) => (choices[k] ?? "") === v); return `<li><a href="${esc(address({ ...choices, ...c }))}"${on ? ' aria-current="true"' : ""}>${label} <small>${n(c)}</small></a></li>`; };
  const kinds = KINDS.filter(([k]) => entries.some((e) => e.kind === k)); const topics = TOPICS.filter(([t]) => entries.some((e) => topicsOf(e).includes(t)));
  return `<div class="kinds"><h2>Type</h2><ul>${link({ kind: "" }, "Everything")}${kinds.map(([k, label]) => link({ kind: k }, label)).join("")}</ul></div>
<div class="topics"><h2>Topic</h2><ul>${link({ topic: "" }, "All topics")}${topics.map(([t, label]) => link({ topic: t }, label)).join("")}</ul></div>
<label class="topic-choice">Topic <select id="topic"><option value="">All topics</option>${topics.map(([t, label]) => `<option value="${t}"${choices.topic === t ? " selected" : ""}>${label} (${n({ topic: t })})</option>`).join("")}</select></label>`;
}
export const said = (entries, choices) => { const n = find(entries, choices).length; return `${count(n, "entry", "entries")}${choices.q ? ` for “${choices.q}”` : ""}`; };
export function listPage(entries, choices) {
  return `<div class="intro"><h1>Find a BioLang package</h1><p>Most packages come with BioLang: import one by its name. Here is what each does, its functions, and how it was tested.</p>
<form role="search" action="/"><input id="q" name="q" type="search" value="${esc(choices.q)}" aria-label="Search the registry" placeholder="Search: single cell, VCF, survival…" autocomplete="off" spellcheck="false"></form></div>
<div class="catalogue"><nav id="filters" aria-label="Narrow the list">${filters(entries, choices)}</nav><div class="found"><p id="count">${esc(said(entries, choices))}</p><div id="results">${results(entries, choices)}</div></div></div>`;
}

const code = (lines) => `<div class="code"><pre>${esc(lines)}</pre><button type="button" data-copy>Copy</button></div>`;
const section = (title, body) => (body ? `<section><h2>${title}</h2>${body}</section>` : "");
const bullets = (list) => (list?.length ? `<ul>${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
export function functionList(list) { return `<dl class="functions">${list.map((f) => `<div><dt><code>${esc(f.signature)}</code></dt>${f.summary ? `<dd>${esc(f.summary)}</dd>` : ""}</div>`).join("")}</dl>`; }
export function usePackage(e, released = RELEASED) {
  const p = e.package, n = e.name, first = engine(e), can = (what) => out(SINCE[what], released);
  if (!out(first, released)) return `<p>This comes with BioLang ${esc(short(first))}, which is not released yet. The newest release is ${esc(released)}.</p>`;
  // Every package of this registry is part of the BioLang download.
  const cli = p.bundled && p.sdk.plainNames ? "<p>It is part of BioLang: call its functions by their names, with nothing to install or import.</p>" : `<p>It comes with BioLang: there is nothing to install. In a script:</p>${code(`import "${n}" as ${n}`)}`;
  const newer = can("install") ? `<p>To get a newer copy than the one your BioLang came with:</p>${code(`bl install ${n}`)}` : "";
  const sdks = SDKS.filter(([id]) => p.sdk.dynamicUse.includes(id) && can(id)), needs = SDKS.filter(([id]) => p.sdk.registerPackage.includes(id) && can(id)).map((s) => s[1]);
  return cli + newer + (sdks.length ? `<h3>From your language</h3><table><tbody>${sdks.map(([, label, call]) => `<tr><th scope="row">${label}</th><td><code>${esc(call(n))}</code></td></tr>`).join("")}</tbody></table>` : "")
    + (needs.length ? `<p>${needs.join(" and ")}: there is no packages folder, so pass the package to <code>registerPackage</code> first, then call <code>use("${esc(n)}")</code>.</p>` : "")
    + (p.sdk.typedMethods.length ? `<p>Every SDK also has these functions as methods${p.sdk.plainNames ? ", by their plain names" : ""}.</p>` : "")
    + (sdks.length ? "" : "<p>Loading a package from Python, R, JavaScript and the other SDKs comes in BioLang 1.10.</p>");
}
function useNotebook(e) {
  const b = e.notebook, file = `${e.name}.${b.format}`;
  return code(`bl notebook get ${key(e)}\n${b.inputs.length ? `bl notebook prepare ${file}\n` : ""}bl notebook serve ${file}`) + "<p>Getting it fetches the notebook only. Its data comes when you prepare it, and nothing runs until you run it.</p>"
    + (b.inputs.length ? `<h3>The data it fetches</h3>${bullets(b.inputs.map((i) => `${i.title ?? i.name}: ${bytes(i.bytes)}`))}` : "") + (b.params.length ? `<h3>Values you can change</h3>${bullets(b.params.map((x) => (x.value == null ? x.name : `${x.name} = ${x.value}`)))}` : "");
}
/** How to get what is not a package or a notebook. */
function useOther(e) {
  if (e.dataset) return `<p>Download it, with each file checked against its SHA-256:</p>${code(`bl data fetch ${e.id}`)}<p>This prints where the files are. To see the source, the files and how to read each one first:</p>${code(`bl data info ${e.id}`)}`;
  if (e.provider) return `<p>BioLang uses this by itself when a dataset's files are at a web address, so there is nothing to install or set up.</p>${bullets([e.provider.capabilities.includes("range") && "Continues a download that stopped", e.provider.capabilities.includes("download") && "Downloads a file while checking its SHA-256"].filter(Boolean))}`;
  if (e.kind === "workflow") return "<p>Its script, its data and how to run it are in its GitHub repository.</p>";
  return "<p>It is not part of the BioLang download. Its files and how to use them are in its GitHub repository.</p>";
}
/** An entry's own page. */
export function entryPage(e, entries) {
  const p = e.package; const facts = []; const fact = (label, value) => { if (value) facts.push(`<div><dt>${label}</dt><dd>${value}</dd></div>`); };
  fact("Version", esc(e.version) + (e.status === "preview" ? " (preview)" : "")); fact("Works with", e.compatibility.biolang && `BioLang ${esc(range(e.compatibility.biolang))}`);
  fact("Used from", esc(e.compatibility.runtimes.filter((r) => r !== "sdk" || !p || SDKS.some(([id]) => out(SINCE[id], RELEASED))).map((r) => RUNTIMES[r]).filter(Boolean).join(", ")));
  if (e.dataset) { fact("Size", `${bytes(e.dataset.totalBytes)}, ${count(e.dataset.fileCount, "file")}`); fact("Formats", esc(e.dataset.formats.join(", "))); fact("Organisms", esc(e.dataset.organisms.join(", "))); fact("Access", esc(e.dataset.access)); }
  if (e.provider) fact("Sign-in", esc(e.provider.authentication)); if (e.notebook) fact("Languages", esc(e.notebook.languages.join(", ")));
  if (p) { fact("Tests", p.tests.files ? `${p.tests.functions ? count(p.tests.functions, "test") : count(p.tests.files, "test file")}${p.tests.passedOn.length ? `, passing on BioLang ${esc(p.tests.passedOn.join(", "))}` : ""}` : ""); fact("Access it asks for", p.capabilities ? esc(p.capabilities.map((c) => NEEDS[c] ?? c).join(", ")) : "");
    fact("Needs", Object.keys(p.dependencies).map((d) => { const t = entries.find((x) => x.kind === "package" && x.name === d); return t ? `<a href="${esc(address({ entry: key(t) }))}">${esc(d)}</a>` : esc(d); }).join(", ")); }
  fact("Publisher", esc(e.publisher) + (e.verified ? " (verified)" : "")); fact("Published", esc(e.publishedAt)); fact("Licence", esc(e.licence));
  fact("Topics", topicsOf(e).map((t) => `<a href="${address({ topic: t })}">${TOPICS.find((x) => x[0] === t)[1]}</a>`).join(", "));
  const links = [web(e.sourceRepository) && `<a href="${web(e.sourceRepository)}">Source on GitHub</a>`, web(e.provider?.apiDocumentation) && `<a href="${web(e.provider.apiDocumentation)}">Documentation</a>`, web(e.manifest) && `<a href="${web(e.manifest)}">Manifest (JSON)</a>`].filter(Boolean);
  const kind = KINDS.find((k) => k[0] === e.kind);
  return `<p class="back"><a href="${address({ kind: e.kind })}" data-back>← ${kind?.[1] ?? "All entries"}</a></p>
<article class="entry"><header><h1>${esc(e.title)}</h1><p class="id"><code>${esc(e.name)}</code> ${esc(kind?.[2] ?? e.kind)}</p><p class="lead">${esc(summary(e))}</p></header>
<div class="main">${p ? section("Use it", usePackage(e)) : ""}${e.notebook ? section("Open it", useNotebook(e)) : ""}${p || e.notebook ? "" : section("Use it", useOther(e))}${section("What it does", bullets(p?.features))}${e.kind === "workflow" ? section("How it was checked", `<p>${esc(e.validation)}</p>`) : ""}${e.tags.length ? section("Tags", `<p>${esc(e.tags.join(", "))}</p>`) : ""}
${p?.functions.length ? `<section><h2>${count(p.functions.length, "function")}</h2><div id="functions">${functionList(p.functions.map((signature) => ({ signature })))}</div></section>` : ""}</div>
<aside aria-label="Details"><dl class="facts">${facts.join("")}</dl><ul class="links">${links.map((l) => `<li>${l}</li>`).join("")}</ul><details><summary>Checksum</summary><p>SHA-256 of the manifest. BioLang checks it before it installs or downloads anything.</p><code>${esc(e.manifestSha256)}</code></details></aside></article>`;
}
/** Old links to lessons: they are on BioLang Learn. */
export function lessonPage(e) {
  const source = web(e?.sourceRepository);
  return `<article class="moved"><h1>${e ? esc(e.title) : "Lessons are on BioLang Learn"}</h1><p>${e ? "This is a lesson. " : ""}The registry lists packages, datasets and workflows; lessons are on BioLang Learn.</p><p class="actions"><a class="button primary" href="https://learn.biolang.dev/">Open BioLang Learn</a>${source ? `<a class="button" href="${source}">This lesson's files</a>` : ""}<a class="button" href="/">See the registry</a></p></article>`;
}
export const missingPage = (id) => `<article class="moved"><h1>Not in the registry</h1><p>Nothing here is called <code>${esc(id)}</code>. It may have been renamed or withdrawn.</p><p class="actions"><a class="button primary" href="/">See everything</a></p></article>`;
/** A link to one version means that version: another is offered, never shown in its place. */
export const versionPage = (wanted, gone, newest) => `<article class="moved"><h1>${esc(newest?.title ?? gone.title)} ${esc(wanted)} is not available</h1><p>${gone ? "This version was withdrawn" : "The registry has no version with this number"}. ${newest ? `The newest is ${esc(newest.version)}, which may give other results.` : "There is no other version."}</p><p class="actions">${newest ? `<a class="button primary" href="${esc(address({ entry: key(newest) }))}">Open version ${esc(newest.version)}</a>` : ""}<a class="button" href="/">See everything</a></p></article>`;
/** The page for an address: its HTML, its title, and the entry it shows. */
export function page(all, search) {
  const params = new URLSearchParams(search); const choices = Object.fromEntries(["q", "kind", "topic", "entry"].map((n) => [n, params.get(n) ?? ""])); const entries = listed(all);
  if (choices.entry) {
    const [id, version] = choices.entry.split("@"), named = (x) => x.id === id || x.name === id;
    const exact = version && all.find((x) => named(x) && x.version === version), newest = entries.find(named), lesson = all.find((x) => x.kind === "lesson" && named(x));
    if (version && !lesson && (exact ? exact.status === "withdrawn" : newest)) return { html: versionPage(version, exact, newest), title: "Version not available" };
    const e = lesson ?? (version ? exact : newest);
    if (!e) return { html: missingPage(choices.entry), title: "Not in the registry" };
    return e.kind === "lesson" ? { html: lessonPage(e), title: e.title } : { html: entryPage(e, entries), title: `${e.title} (${e.name})`, entry: e };
  }
  if (choices.kind === "lesson") return { html: lessonPage(), title: "Lessons" };
  if (!entries.some((e) => e.kind === choices.kind)) choices.kind = ""; if (!TOPICS.some((t) => t[0] === choices.topic)) choices.topic = "";
  return { html: listPage(entries, choices), title: "", choices, entries };
}

if (typeof document !== "undefined") start();
async function start() {
  const view = document.getElementById("view"); let all = [], now = {};
  const theme = document.getElementById("theme"); const label = () => { theme.textContent = window.BioLangTheme.get() === "dark" ? "Light" : "Dark"; };
  theme.addEventListener("click", () => window.BioLangTheme.toggle()); document.addEventListener("biolang:theme", label); label();
  const show = (top) => { now = page(all, location.search); view.innerHTML = now.html; document.title = now.title ? `${now.title} | BioLang Registry` : "BioLang Registry"; signatures(now.entry); if (top !== undefined) scrollTo(0, top); };
  const go = (url) => { history.replaceState({ ...history.state, top: scrollY }, ""); history.pushState({ inside: true }, "", url); show(0); view.focus({ preventScroll: true }); };
  // A choice in the list changes the list alone: the search box and the place on the page stay.
  const choose = (change, replace) => { const c = { ...now.choices, ...change }; now.choices = c; history[replace ? "replaceState" : "pushState"](history.state, "", address(c)); document.getElementById("filters").innerHTML = filters(now.entries, c); document.getElementById("results").innerHTML = results(now.entries, c); const n = said(now.entries, c); document.getElementById("count").textContent = n; document.getElementById("said").textContent = n; };
  async function signatures(e) {
    if (!e?.package?.functions.length) return;
    try { const answer = await fetch(e.manifest.replace("https://registry.biolang.dev/", "/")); const list = (await answer.json()).package?.exports; if (list?.length && now.entry === e) document.getElementById("functions").innerHTML = functionList(list); } catch { /* the names are there already */ }
  }
  view.addEventListener("click", (event) => {
    const copy = event.target.closest("[data-copy]");
    if (copy) { navigator.clipboard.writeText(copy.previousElementSibling.textContent).then(() => { copy.textContent = "Copied"; document.getElementById("said").textContent = "Copied"; }, () => { copy.textContent = "Select it"; }); setTimeout(() => { copy.textContent = "Copy"; }, 1500); return; }
    const a = event.target.closest("a[href^='/']"); if (!a || a.pathname !== "/" || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
    event.preventDefault();
    if (a.hasAttribute("data-back") && history.state?.inside) return history.back();
    if (a.closest("#filters")) { const p = new URLSearchParams(a.search); const which = a.closest(".kinds") ? "kinds" : "topics"; choose({ kind: p.get("kind") ?? "", topic: p.get("topic") ?? "" }); document.querySelector(`.${which} [aria-current]`)?.focus({ preventScroll: true }); return; }
    go(a.href);
  });
  view.addEventListener("input", (event) => { if (event.target.id === "q") choose({ q: event.target.value.trim() }, true); });
  view.addEventListener("change", (event) => { if (event.target.id === "topic") { choose({ topic: event.target.value }); document.getElementById("topic").focus(); } });
  view.addEventListener("submit", (event) => { event.preventDefault(); document.activeElement.blur(); });
  addEventListener("keydown", (event) => { if (event.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { const q = document.getElementById("q"); if (q) { event.preventDefault(); q.focus(); } } });
  addEventListener("popstate", (event) => { if (all.length) show(event.state?.top ?? 0); });
  try {
    const answer = await fetch("/v1/index.json", { cache: "no-cache" }); if (!answer.ok) throw new Error(`it answered ${answer.status}`);
    const index = await answer.json(); if (index.schema !== 1 || !Array.isArray(index.entries)) throw new Error("its index has a form this page does not know"); all = index.entries; history.scrollRestoration = "manual"; show(history.state?.top);
  } catch (error) { view.innerHTML = `<article class="moved"><h1>The registry could not be read</h1><p>${esc(error.message)}. Check your connection, then reload the page.</p></article>`; }
}
