// The catalogue's pages, made from the real index without a browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RELEASED, SINCE, address, find, key, listed, page, range, topicsOf, usePackage } from "../registry/site.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(path.join(root, "registry", name), "utf8");
const all = JSON.parse(read("v1/index.json")).entries;
const entries = listed(all);
const html = read("index.html");

// Scripts and styles come from this site alone.
assert(!/<(?:script|link)[^>]+(?:src|href)="(?:[a-z]+:)?\/\//i.test(html), "the page must not load from another site");
// Without a 404 page, Cloudflare Pages answers every unknown address with the
// catalogue and status 200, so a client asking for a missing document gets HTML.
assert(read("404.html").includes("Not in the registry"), "registry/404.html is missing");

// The list has every entry once, and no lesson: those are on BioLang Learn.
const list = page(all, "").html;
for (const e of entries) assert.equal(list.split(`href="${address({ entry: key(e) })}"`).length - 1, 1, `${key(e)} must be in the list once`);
assert(entries.every((e) => e.kind !== "lesson") && !/lesson/i.test(list), "the list must not show lessons");
for (const e of all.filter((x) => x.kind === "lesson")) assert.match(page(all, `?entry=${encodeURIComponent(key(e))}`).html, /learn\.biolang\.dev/);
assert.match(page(all, "?kind=lesson").html, /learn\.biolang\.dev/);

// Every entry has its page, from its full address and from its name alone.
for (const e of entries) {
  const shown = page(all, `?entry=${encodeURIComponent(key(e))}`);
  assert.equal(shown.entry, e); assert.match(shown.html, /<h2>(Use|Open) it<\/h2>/); assert(!/undefined|\[object|NaN/.test(shown.html), `${key(e)} has a hole in its page`);
  assert(shown.html.includes(e.manifestSha256)); assert(!e.compatibility.biolang || shown.html.replace(/&lt;/g, "<").includes(range(e.compatibility.biolang)), `${key(e)} must show all of ${e.compatibility.biolang}`);
  assert(!topicsOf(e).includes("other") || !e.categories.length, `${key(e)}: give ${e.categories} a topic in registry/site.js`);
}
assert.equal(page(all, "?entry=rnaseq").entry.name, "rnaseq");

// Nothing is shown before the release that has it.
const bulk = entries.find((e) => e.name === "rnaseq"), clients = entries.find((e) => e.name === "apis");
const now = usePackage(bulk, "1.9.2"), later = usePackage(bulk, "1.10.0");
assert.match(now, /import &quot;rnaseq&quot; as rnaseq/); assert(!/bl install|\buse\(|\bUse\(|bl_use|registerPackage/.test(now), "1.9.2 cannot do this");
assert.match(later, /bl install rnaseq/); assert.match(later, /bl_use\(/); assert.match(later, /registerPackage/);
assert.match(usePackage(clients, "1.9.2"), /1\.10, which is not released yet/); assert(!/not released yet/.test(usePackage(clients, "1.10.0")));
if (RELEASED.localeCompare(SINCE.install, "en", { numeric: true }) < 0) assert(entries.every((e) => !page(all, `?entry=${key(e)}`).html.includes("bl install") && !/Used from<\/dt><dd>[^<]*SDKs/.test(page(all, `?entry=${key(e)}`).html)));

// A link to a version shows that version, or says it is not there.
assert.equal(range(">=1.9.1, <2.0.0"), "≥ 1.9.1 and < 2.0.0");
const pinned = page(all, "?entry=oriclabs/rnaseq@9.9.9"); assert.equal(pinned.entry, undefined); assert.match(pinned.html, /9\.9\.9 is not available/); assert(pinned.html.includes(`href="/?entry=${key(bulk)}"`));
const older = { ...bulk, version: "0.0.9", status: "stable" }, gone = { ...older, version: "0.0.8", status: "withdrawn" }, more = [...all, older, gone];
assert.equal(page(more, "?entry=oriclabs/rnaseq@0.0.9").entry, older); assert.equal(page(more, "?entry=oriclabs/rnaseq").entry, bulk);
assert.match(page(more, "?entry=oriclabs/rnaseq@0.0.8").html, /was withdrawn/); assert.match(page([gone], "?entry=oriclabs/rnaseq@0.0.8").html, /no other version/);
assert.match(page(all, "?entry=nobody/nothing@1.0.0").html, /Not in the registry/);
// A name is its own best match; words may be in any order; markup stays text.
assert.equal(find(entries, { q: "variants" })[0].name, "variants");
assert.equal(find(entries, { q: "cell single" }).length, find(entries, { q: "single cell" }).length);
assert(!page(all, `?q=${encodeURIComponent('"><img src=x>')}`).html.includes("<img"));
console.log(`registry catalogue checked: ${entries.length} entries, each with its page`);
