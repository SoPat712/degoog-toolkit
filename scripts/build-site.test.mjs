import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "cheerio";
import { buildSite, renderGuide } from "./build-site.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const ADDRESS = "https://projects.joshpatra.me/degoog-toolkit/";
const store = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
const site = mkdtempSync(path.join(tmpdir(), "toolkit-site-"));
after(() => rmSync(site, { recursive: true, force: true }));

// Building also checks every link between guides, every picture and its description.
const guides = buildSite(site);
const html = readdirSync(site, { recursive: true }).filter((file) => file.endsWith(".html"));
const pages = new Map(html.map((file) => [file, load(readFileSync(path.join(site, file), "utf8"))]));

/** Each plugin's part of the guides: its heading up to the next one. */
const sections = new Map();
for (const guide of guides.filter((page) => /^docs\/plugins\/(?!README)/.test(page.file))) {
  const $ = load(guide.html);
  $("h2").each((_, heading) => sections.set($(heading).text(), $(heading).nextUntil("h2")));
}

test("every link and picture on the website leads somewhere", () => {
  for (const [file, $] of pages) {
    $("[href], [src]").each((_, element) => {
      const target = $(element).attr("href") ?? $(element).attr("src");
      const url = new URL(target, ADDRESS + file.replace(/index\.html$/, ""));
      if (!url.href.startsWith(ADDRESS)) {
        assert.equal(url.protocol, "https:", `${file}: ${target}`);
        assert.equal(element.name, "a", `${file} loads ${target} from another website`);
        return;
      }
      const served = path.join(url.href.slice(ADDRESS.length).split("#")[0]);
      const found = path.join(site, served);
      const page = existsSync(found) && statSync(found).isDirectory() ? path.join(served, "index.html") : served;
      assert.ok(existsSync(path.join(site, page)), `${file} links to ${target}, which doesn't exist`);
      const anchor = decodeURIComponent(url.hash.slice(1));
      if (anchor) assert.ok(pages.get(page)(`[id="${anchor}"]`).length, `${file} links to ${target}, which has no such heading`);
    });
  }
});

test("every page reads without scripts and describes itself", () => {
  for (const [file, $] of pages) {
    assert.equal($("script").length, 0, `${file} has a script`);
    assert.equal($("h1").length, 1, `${file} needs one title`);
    assert.ok($("title").text() && $('meta[name="description"]').attr("content"), `${file} has no title or description`);
    $("img").each((_, image) => assert.ok($(image).attr("alt"), `${file}: ${$(image).attr("src")} has no description`));
    if (file === "404.html") continue;
    const address = ADDRESS + file.replace(/index\.html$/, "");
    assert.equal($('link[rel="canonical"]').attr("href"), address);
    assert.equal($('meta[property="og:url"]').attr("content"), address);
  }
});

test("the README's links work", () => {
  assert.doesNotThrow(() => renderGuide("README.md"));
});

test("the guides mention everything in the Store, and nothing that left it", () => {
  const text = guides.map((page) => load(page.html).text()).join("\n");
  for (const { name } of [...store.plugins, ...store.engines, ...store.themes]) {
    assert.ok(text.includes(name), `no guide mentions ${name}`);
  }
  const plugins = store.plugins.map((plugin) => plugin.name).sort();
  assert.deepEqual([...sections.keys()].sort(), plugins, "docs/plugins/ needs one section per plugin, headed by its Store name");
  const $ = load(guides.find((page) => page.file === "docs/plugins/README.md").html);
  const rows = $("table").first().find("tbody tr td:first-child").map((_, cell) => $(cell).text()).get();
  assert.deepEqual(rows.sort(), plugins, "docs/plugins/README.md needs one row per plugin");
});

test("the searches and settings in the guides exist in the plugins", async () => {
  // Searches without a place use the default city, and "near me" the default position.
  const settings = { defaultCity: "Rome", defaultPlace: "Rome", hereApiKey: "example", defaultLat: "41.9", defaultLon: "12.5" };
  const translated = new Map();
  const overview = load(guides.find((page) => page.file === "docs/plugins/README.md").html);
  overview("table").eq(1).find("tbody tr").each((_, row) => {
    const [name, search] = overview(row).find("td").map((_, cell) => overview(cell).text()).get();
    translated.set(name, [search]);
  });
  for (const { name, path } of store.plugins) {
    assert.equal(translated.has(name), existsSync(new URL(`../${path}/phrases/`, import.meta.url)), `docs/plugins/README.md needs a search in another language for ${name}, or has one too many`);
  }
  for (const plugin of store.plugins) {
    const section = sections.get(plugin.name);
    assert.ok(section, `docs/plugins/ has no section "${plugin.name}"`);
    const module = await import(new URL(`../${plugin.path}/index.js`, import.meta.url));
    const parts = [...new Set(Object.values(module))].filter((part) => part && typeof part === "object" && !Array.isArray(part));
    const slots = parts.filter((part) => typeof part.trigger === "function");
    const commands = parts.filter((part) => typeof part.trigger === "string");
    const folder = new URL(`../${plugin.path}/`, import.meta.url);
    for (const slot of slots) {
      // Translate reads the ways to ask in other languages from its own folder.
      await slot.init?.({
        template: "", readFile: async (file) => readFileSync(new URL(file, folder), "utf8"),
        fetch: async () => new Response("", { status: 503 }), routeUrl: (route) => `/${route}`, apiBase: "",
        useCache: () => ({ get: async () => null, set: async () => {}, delete: async () => {}, clear: async () => {} }),
      });
      await slot.configure?.(settings);
    }

    const $ = load("");
    const searches = section.filter("ul.searches").find("li > code:first-child").map((_, code) => $(code).text()).get();
    searches.push(...(translated.get(plugin.name) ?? []));
    for (const search of searches) {
      const command = search.match(/^!(\S+)/)?.[1];
      const answers = command
        ? commands.some((part) => [part.trigger, ...(part.aliases ?? [])].includes(command))
        : (await Promise.all(slots.map((slot) => slot.trigger(search)))).some(Boolean);
      assert.ok(answers, `${plugin.name} doesn't answer "${search}"`);
    }

    const labels = new Set(parts.flatMap((part) => part.settingsSchema ?? []).filter((field) => field.type !== "info").map((field) => field.label));
    const described = section.find("tbody td:first-child").map((_, cell) => $(cell).text()).get();
    for (const label of described) assert.ok(labels.has(label), `${plugin.name} has no setting "${label}"`);
    for (const label of labels) assert.ok(section.text().includes(label), `the guide for ${plugin.name} leaves out the setting "${label}"`);
  }
});
