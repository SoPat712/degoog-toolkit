import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
const root = new URL('../', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('scripts/plugin-languages.json', root), 'utf8'));
const store = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
test('translation manifest covers every Store-listed plugin', () => {
  assert.deepEqual([...manifest.languages].sort(), ['de', 'en', 'es', 'fr', 'it', 'pt', 'ru', 'uk', 'zh']);
  assert.equal(manifest.fallback, 'en');
  assert.deepEqual(manifest.completedPlugins.map(folder => `plugins/${folder}`).sort(), store.plugins.map(plugin => plugin.path).sort());
});
function flatten(value, prefix = '') {
  if (typeof value === 'string') return { [prefix]: value };
  assert.ok(value && typeof value === 'object' && !Array.isArray(value), `Invalid translation at ${prefix}`);
  return Object.assign({}, ...Object.entries(value).map(([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key)));
}
// A plural map (an object whose keys are all plural forms, "other" included)
// holds only the forms its language uses, so it is checked against that
// language's plural rules instead of English's keys.
const PLURAL_FORM = /^(.+)\.(zero|one|two|few|many|other)$/;
function splitPlurals(catalog) {
  const children = {};
  for (const key of Object.keys(catalog)) {
    const parent = key.slice(0, key.lastIndexOf('.'));
    (children[parent] ||= []).push(key.slice(parent.length + 1));
  }
  const isPlural = parent => children[parent]?.includes('other') &&
    children[parent].every(child => /^(zero|one|two|few|many|other)$/.test(child));
  const plain = [];
  const plurals = {};
  for (const key of Object.keys(catalog)) {
    const match = key.match(PLURAL_FORM);
    if (match && isPlural(match[1])) (plurals[match[1]] ||= []).push(match[2]);
    else plain.push(key);
  }
  return { plain: plain.sort(), plurals };
}
function placeholders(value) {
  return [...new Set([...value.matchAll(/(?<!\{)\{([A-Za-z][\w]*)\}(?!\})/g)].map(match => match[1]))].sort();
}
for (const folder of manifest.completedPlugins) {
  test(`${folder}: nine catalogs, settings keys, placeholders, and template tokens`, async () => {
    const entry = store.plugins.find(item => item.path === `plugins/${folder}`);
    assert.ok(entry, `${folder} must be listed in the Store`);
    const base = new URL(`${entry.path}/`, root);
    const namespace = `plugin-${folder}`;
    const catalogs = Object.fromEntries(await Promise.all(manifest.languages.map(async language => {
      const content = JSON.parse(await readFile(new URL(`locales/${language}.json`, base), 'utf8'));
      assert.ok(content[namespace], `${folder}/${language}: namespace`);
      return [language, flatten(content[namespace])];
    })));
    const english = catalogs[manifest.fallback];
    const englishKeys = splitPlurals(english);
    for (const [language, catalog] of Object.entries(catalogs)) {
      const { plain, plurals } = splitPlurals(catalog);
      assert.deepEqual(plain, englishKeys.plain, `${folder}/${language}: keys`);
      assert.deepEqual(Object.keys(plurals).sort(), Object.keys(englishKeys.plurals).sort(), `${folder}/${language}: plural keys`);
      const forms = [...new Intl.PluralRules(language).resolvedOptions().pluralCategories].sort();
      for (const [key, categories] of Object.entries(plurals)) {
        assert.deepEqual(categories.sort(), forms, `${folder}/${language}/${key}: plural forms`);
      }
      for (const [key, value] of Object.entries(catalog)) {
        assert.ok(value.trim(), `${folder}/${language}/${key}: empty`);
        const reference = english[key] ?? english[key.replace(PLURAL_FORM, '$1.other')];
        assert.deepEqual(placeholders(value), placeholders(reference), `${folder}/${language}/${key}: placeholders`);
      }
    }
    const module = await import(new URL('index.js', base));
    const capabilities = [...new Set([module.default, module.slot, module.command, module.plugin].filter(Boolean))];
    for (const field of capabilities.flatMap(cap => cap.settingsSchema || [])) {
      for (const property of ['label', 'description']) {
        if (field[property]) assert.ok(english[`settings.${field.key}.${property}`], `${folder}: settings.${field.key}.${property}`);
      }
    }
    for (const filename of await readdir(base)) {
      if (!/\.(?:js|html)$/.test(filename)) continue;
      const source = await readFile(new URL(filename, base), 'utf8');
      for (const match of source.matchAll(/\{\{\s*t:([\w-]+)\.([\w.]+)(?:\s*[,}]|\s+\}\})/g)) {
        if (match[1] === namespace) assert.ok(english[match[2]], `${folder}/${filename}: unknown translation ${match[2]}`);
      }
    }
  });
}

// Someone can add a language one card at a time: lines that are missing show in English. What is there has to fit.
test("files for a language that isn't finished yet only hold lines that English has", async () => {
  const items = [...store.plugins.map(({ path }) => [path, `plugin-${path.split("/")[1]}`]), ...store.themes.map(({ path }) => [path, `theme-${path.split("/")[1]}`])];
  for (const [path, namespace] of items) {
    const folder = new URL(`${path}/locales/`, root);
    const read = async (file) => {
      const text = await readFile(new URL(file, folder), "utf8");
      try { return JSON.parse(text); } catch (error) { throw new Error(`${path}/locales/${file}: ${error.message}`); }
    };
    const english = flatten((await read("en.json"))[namespace]);
    for (const file of await readdir(folder)) {
      const language = file.replace(/\.json$/, "");
      if (manifest.languages.includes(language) && path.startsWith("plugins/")) continue;
      assert.equal(Intl.getCanonicalLocales(language)[0], language, `${path}/locales/${file}: name the file after the language's code`);
      const catalog = await read(file);
      assert.deepEqual(Object.keys(catalog), [namespace], `${path}/locales/${file}: the first name has to stay "${namespace}"`);
      for (const [key, value] of Object.entries(flatten(catalog[namespace]))) {
        const reference = english[key] ?? english[key.replace(PLURAL_FORM, "$1.other")];
        assert.ok(reference, `${path}/locales/${file}: English has no "${key}"`);
        assert.ok(value.trim(), `${path}/locales/${file}: "${key}" is empty`);
        assert.deepEqual(placeholders(value), placeholders(reference), `${path}/locales/${file}: "${key}" needs the same words in braces`);
      }
    }
  }
});
