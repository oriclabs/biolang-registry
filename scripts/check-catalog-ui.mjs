// The catalogue's pages, made from the real index without a browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { address, find, key, listed, page, topicsOf } from "../registry/site.js";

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
  assert.equal(shown.entry, e); assert(!/undefined|\[object|NaN/.test(shown.html), `${key(e)} has a hole in its page`);
  assert(shown.html.includes(e.manifestSha256)); if (e.package && !e.package.bundled) assert(shown.html.includes(`bl install ${e.name}`));
  assert(!topicsOf(e).includes("other") || !e.categories.length, `${key(e)}: give ${e.categories} a topic in registry/site.js`);
}
assert.equal(page(all, "?entry=rnaseq").entry.name, "rnaseq");
assert.match(page(all, "?entry=nobody/nothing@1.0.0").html, /Not in the registry/);
// A name is its own best match; words may be in any order; markup stays text.
assert.equal(find(entries, { q: "variants" })[0].name, "variants");
assert.equal(find(entries, { q: "cell single" }).length, find(entries, { q: "single cell" }).length);
assert(!page(all, `?q=${encodeURIComponent('"><img src=x>')}`).html.includes("<img"));
console.log(`registry catalogue checked: ${entries.length} entries, each with its page`);
