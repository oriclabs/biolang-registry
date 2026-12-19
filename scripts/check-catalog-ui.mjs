import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(path.join(root, "registry", "index.html"), "utf8");
const required = [
  'id="search"', 'id="tabs"', 'id="cards"', 'id="detail"',
  "v1/index.json", "studio.biolang.dev", "searchParams.set('lesson',key(entry))", "data-entry", "data-kind",
  'target="biolang-studio"', "different lessons open as notebook tabs", "entry.series?.title",
  "entry.discoverability", "Problems this helps solve", "entry.discoverability.methods", "entry.discoverability.plots",
  "Checksum pinned", "Publisher verified", "kind-${entry.kind}",
  "['notebook','Notebooks']", "notebookSection(entry)", "bl notebook get",
];
for (const marker of required) {
  if (!html.includes(marker)) throw new Error(`registry catalogue is missing ${marker}`);
}
// Scripts from this site's own design folder are part of the page; anything
// loaded from another origin is not allowed.
if (/<script[^>]+src="(?:[a-z]+:)?\/\//i.test(html)) throw new Error("registry catalogue must not require external scripts");
const moduleScript = /<script type="module">([\s\S]*?)<\/script>/.exec(html)?.[1];
if (!moduleScript) throw new Error("registry catalogue module script is missing");
new Function(moduleScript);
// Without a 404 page, Cloudflare Pages answers every unknown address with the
// catalogue and status 200, so a client asking for a missing document gets HTML.
if (!readFileSync(path.join(root, "registry", "404.html"), "utf8").includes("Not in the registry")) throw new Error("registry/404.html is missing");
console.log("registry catalogue structure and script checked");
