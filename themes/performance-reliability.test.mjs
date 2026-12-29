import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { gzipSync } from "node:zlib";

const themesDir = path.resolve("themes");

test("LiterallyGoogle preloads compact Latin fonts and keeps other scripts on demand", async () => {
  const themeDir = path.join(themesDir, "literallygoogle");
  const fontsDir = path.join(themeDir, "fonts", "google-sans", "static");
  const css = await readFile(path.join(themeDir, "style.css"), "utf8");
  const layout = await readFile(path.join(themeDir, "layout.html"), "utf8");

  for (const file of ["GoogleSans-Regular.woff2", "GoogleSans-Medium.woff2"]) {
    const filePath = path.join(fontsDir, file);
    const [info, bytes] = await Promise.all([stat(filePath), readFile(filePath)]);
    assert.ok(info.size <= 64_000, `${file} is ${info.size} bytes`);
    assert.equal(bytes.subarray(0, 4).toString("ascii"), "wOF2");
    assert.match(layout, new RegExp(`fonts/google-sans/static/${file}`));
  }
  // First paint waits on app.js, so preloaded fonts must not outrank it.
  assert.match(layout, /if \(as === "font"\) \{[^}]*link\.fetchPriority = "low";/);
  assert.doesNotMatch(layout, /<link\s+rel="preload"[^>]*as="font"/);

  for (const weight of ["Regular", "Medium"]) {
    for (const script of ["CyrillicGreek", "Indic", "Misc"]) {
      const file = `GoogleSans-${weight}-${script}.woff2`;
      const filePath = path.join(fontsDir, file);
      const [info, bytes] = await Promise.all([stat(filePath), readFile(filePath)]);
      assert.equal(bytes.subarray(0, 4).toString("ascii"), "wOF2");
      assert.match(css, new RegExp(file));
      assert.doesNotMatch(layout, new RegExp(file));
      // Russian or Greek results should not cost the Indic glyph set.
      if (script === "CyrillicGreek") assert.ok(info.size <= 40_000, `${file} is ${info.size} bytes`);
    }
  }

  // Google Sans has no Arabic letters, so an Arabic page must not download a
  // face only to fall back to the system font anyway.
  const ranges = [...css.matchAll(/unicode-range:\s*([^;]+);/g)].flatMap(([, list]) =>
    list.split(",").map((part) => {
      const [start, end = start] = part.trim().replace(/^U\+/i, "").split("-");
      return [parseInt(start, 16), parseInt(end, 16)];
    }),
  );
  assert.ok(ranges.length > 0);
  for (const [start, end] of ranges) {
    assert.ok(end < 0x0600 || start > 0x06ff, `range ${start.toString(16)}-${end.toString(16)} covers Arabic`);
    assert.ok(end < 0xfb50 || start > 0xfeff || (start === 0xfeff && end === 0xfeff), "Arabic presentation forms");
  }
  assert.match(css, /unicode-range:\s*U\+0000-024F/);
});

test("theme result lists defer offscreen layout with matching geometry", async () => {
  for (const folder of ["literallygoogle", "literallyapple"]) {
    const css = await readFile(path.join(themesDir, folder, "style.css"), "utf8");
    assert.match(css, /@supports \(content-visibility:\s*auto\)/, folder);
    assert.match(css, /#results-list > \.result-item\s*\{[^}]*content-visibility:\s*auto/s, folder);
    assert.match(css, /contain-intrinsic-block-size:\s*auto 9rem/, folder);
  }
});

test("theme behavior and style assets keep compressed size headroom", async () => {
  for (const folder of ["literallygoogle", "literallyapple"]) {
    for (const file of ["style.css", "image-filters.css", path.join("scripts", "search.js"), path.join("scripts", "image-filters.js"), path.join("scripts", "result-about.js")]) {
      const bytes = await readFile(path.join(themesDir, folder, file));
      const compressed = gzipSync(bytes).length;
      assert.ok(
        compressed <= 52_000,
        `${folder}/${file} gzips to ${compressed} bytes`,
      );
    }
  }
});

for (const folder of ["literallygoogle", "literallyapple"]) {
  test(`${folder}: failed thumbnails preserve the result and avoid retrying the same URL`, async () => {
    const source = await readFile(path.join(themesDir, folder, "scripts/search.js"), "utf8");
    const start = source.indexOf("function handleMediaAssetError(event) {");
    const end = source.indexOf('document.addEventListener("error", handleMediaAssetError, true);', start);
    class Element {}
    class Image extends Element {}
    const card = { hidden: false }, messages = [];
    const wrap = Object.assign(new Element(), {
      classList: { add() {} }, querySelector: () => messages[0], appendChild: value => messages.push(value),
    });
    let requests = 0, sourceUrl = "/api/proxy/image?original";
    const img = Object.assign(new Image(), {
      dataset: { fallback: sourceUrl }, classList: { contains: name => name === "image-thumb" },
      closest: selector => selector === ".image-card" ? card : wrap, getAttribute: () => sourceUrl,
    });
    Object.defineProperty(img, "src", { get: () => sourceUrl, set: value => { sourceUrl = value; requests++; } });
    const settled = [];
    const context = vm.createContext({ HTMLElement: Element, HTMLImageElement: Image, document: { createElement: () => ({}) }, getLgTranslation: () => "Thumbnail unavailable", getLaTranslation: () => "Thumbnail unavailable", showImageThumb: value => settled.push(value) });
    new vm.Script(source.slice(start, end)).runInContext(context);
    context.handleMediaAssetError({ target: img }); context.handleMediaAssetError({ target: img });
    assert.equal(card.hidden, false); assert.equal(requests, 0);
    assert.equal(messages.length, 1); assert.equal(messages[0].textContent, "Thumbnail unavailable");
    assert.equal(settled[0], card, "a failed thumbnail settles its box like a loaded one");
    img.dataset.fallback = "/api/proxy/image?different-thumbnail";
    context.handleMediaAssetError({ target: img });
    assert.equal(requests, 1); assert.equal(sourceUrl, img.dataset.fallback);
  });

  test(`${folder}: a picture that is showing never moves`, async () => {
    const [source, css] = await Promise.all([
      readFile(path.join(themesDir, folder, "scripts/search.js"), "utf8"),
      readFile(path.join(themesDir, folder, "style.css"), "utf8"),
    ]);
    const start = source.indexOf("const THUMB_WAIT_MS = 500;");
    const end = source.indexOf("function markImageThumbLoaded(img) {", start);
    assert.ok(start > 0 && end > start);
    let now = 0;
    const frames = [];
    // Cards of 200px under each other, the first one at `top`.
    const column = (top, count) => {
      const cards = Array.from({ length: count }, (_, index) => {
        const classes = new Set();
        const wrap = { classList: { contains: name => classes.has(name), add: name => classes.add(name) } };
        const at = top + index * 200;
        return { classes, isConnected: true, querySelector: () => wrap, getBoundingClientRect: () => ({ top: at, bottom: at + 200 }) };
      });
      cards.forEach((card, index) => Object.assign(card, { previousElementSibling: cards[index - 1] ?? null, nextElementSibling: cards[index + 1] ?? null }));
      return cards;
    };
    const context = vm.createContext({
      window: { innerHeight: 800 }, performance: { now: () => now }, setTimeout: () => 1, clearTimeout() {},
      requestAnimationFrame: callback => frames.push(callback),
    });
    new vm.Script(source.slice(start, end)).runInContext(context);
    const arrive = (...cards) => { cards.forEach(card => context.showImageThumb(card)); if (frames.length) frames.shift()(); };
    const look = card => (card.classes.has("loaded") ? (card.classes.has("lg-thumb-natural") ? "own shape" : "4:3") : "waiting");

    const [first, second, third, , below] = column(0, 6);
    context.showImageThumb(third);
    context.showImageThumb(second);
    assert.equal(frames.length, 1, "every picture that arrives in one frame is measured together");
    frames.shift()();
    assert.deepEqual([second, third].map(look), ["waiting", "waiting"], "both wait for the one above them");
    arrive(below);
    assert.equal(look(below), "own shape", "one below the screen waits for nothing");
    now = 100;
    arrive(first);
    assert.deepEqual([first, second, third].map(look), ["own shape", "own shape", "own shape"], "they appear from the top down");
    context.showImageThumb(first);
    assert.equal(frames.length, 0, "a picture that is showing is not measured again");

    const [slow, quick] = column(0, 2);
    arrive(quick);
    now += 600;
    arrive(quick, slow);
    assert.deepEqual([slow, quick].map(look), ["own shape", "own shape"], "one that arrives in time still counts");
    const [late, shown] = column(0, 2);
    arrive(shown);
    now += 600;
    context.scheduleThumbs();
    frames.shift()();
    assert.equal(look(shown), "own shape", "nothing waits forever");
    arrive(late);
    assert.equal(look(late), "4:3", "a late one keeps its place, so the picture below it stays put");
    const [scrolledPast] = column(-900, 1);
    arrive(scrolledPast);
    assert.equal(look(scrolledPast), "4:3", "above the screen it keeps its place too");

    assert.match(css, /contain-intrinsic-block-size:\s*auto calc\(75cqi \+ var\(--lg-image-info-block/);
    assert.match(css, /#results-list \.image-column\s*\{[^}]*container-type:\s*inline-size/);
    assert.match(css, /#results-list \.image-thumb\s*\{[^}]*aspect-ratio:\s*4 \/ 3;[^}]*object-fit:\s*cover/);
    assert.match(css, /\.lg-thumb-natural \.image-thumb\s*\{[^}]*aspect-ratio:\s*auto/);
  });

  test(`${folder}: preview reuses a loaded thumbnail without changing the original source`, async () => {
    const source = await readFile(path.join(themesDir, folder, "scripts/search.js"), "utf8");
    const start = source.indexOf("    function fitPreviewImage(panel) {");
    const end = source.indexOf("    function syncMeta(panel) {", start);
    assert.ok(start > 0 && end > start);
    const style = () => ({ removeProperty(key) { delete this[key.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())]; } });
    const classes = new Set(), attrs = new Map();
    const img = { src: "https://images.example/original.jpg", complete: false, naturalWidth: 0, naturalHeight: 0, style: style(), getAttribute: () => img.src };
    let thumb = { src: "/api/proxy/image?thumbnail", currentSrc: "https://search.example/api/proxy/image?thumbnail", complete: true, naturalWidth: 200, naturalHeight: 100 };
    const wrap = { style: style(), clientWidth: 400, closest: () => ({ clientWidth: 400 }), classList: { add: key => classes.add(key), remove: key => classes.delete(key) }, setAttribute: (key, value) => attrs.set(key, value), removeAttribute: key => attrs.delete(key) };
    const panel = { querySelector: selector => selector === "#media-preview-img" ? img : wrap };
    const context = vm.createContext({ window: { innerHeight: 900 }, document: { querySelector: () => thumb } });
    new vm.Script(source.slice(start, end)).runInContext(context);
    context.fitPreviewImage(panel);
    assert.equal(classes.has("lg-preview-pending"), true);
    assert.equal(attrs.get("aria-busy"), "true");
    assert.equal(wrap.style.minHeight, "200px");
    assert.ok(wrap.style.backgroundImage.includes(thumb.currentSrc));
    assert.equal(img.src, "https://images.example/original.jpg");

    // Switching to an unchecked thumbnail must not retain the preceding photo.
    thumb = { complete: false }; context.fitPreviewImage(panel);
    assert.equal(classes.has("lg-preview-pending"), false);
    assert.equal(wrap.style.backgroundImage, undefined);

    thumb = { src: "/api/proxy/image?next", complete: true, naturalWidth: 100, naturalHeight: 200 };
    context.fitPreviewImage(panel);
    assert.equal(classes.has("lg-preview-pending"), true);
    img.complete = true; img.naturalWidth = 1600; img.naturalHeight = 800;
    context.fitPreviewImage(panel);
    assert.equal(classes.has("lg-preview-pending"), false);
    assert.equal(attrs.has("aria-busy"), false);
    assert.equal(wrap.style.backgroundImage, undefined); assert.equal(wrap.style.minHeight, undefined);
    assert.equal(img.style.width, "400px"); assert.equal(img.style.height, "200px");

    img.complete = false; context.fitPreviewImage(panel);
    img.style.display = "none"; context.fitPreviewImage(panel);
    assert.equal(classes.has("lg-preview-pending"), false, "a failed original/fallback must not leave a stale pending photo");
  });
}

// "#page:has(.x) > *" makes the browser look at every element again whenever
// anything on the page changes. Naming what the rule is about keeps that small.
test("no theme rule looks inside the page to style an unnamed element", async () => {
  const split = (text, isEnd) => {
    const parts = [""];
    let depth = 0;
    for (const char of text) {
      if ("([".includes(char)) depth++;
      if (")]".includes(char)) depth--;
      if (depth === 0 && isEnd(char)) parts.push("");
      else parts[parts.length - 1] += char;
    }
    return parts.map((part) => part.trim()).filter(Boolean);
  };
  const named = (compound) => /[.#[]|^[a-z]/i.test(compound.replace(/:(?:not|has)\((?:[^()]|\([^()]*\))*\)/g, ""));
  const unnamed = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "").split(/[{};]/)
    .flatMap((rule) => (rule.includes(":has(") ? split(rule, (char) => char === ",") : []))
    .filter((selector) => {
      const compounds = split(selector, (char) => /[\s>+~]/.test(char));
      return compounds.slice(0, -1).some((part) => part.includes(":has(")) && !named(compounds.at(-1));
    });

  assert.equal(unnamed("#a:has(.b) > *{} .row:has(> .c) > :not(.c){} #a:has(.b) .c{} .c:has(.d){}").length, 2);
  for (const file of ["literallygoogle/style.css", "literallygoogle/phone.css", "literallyapple/style.css"]) {
    assert.deepEqual(unnamed(await readFile(path.join(themesDir, file), "utf8")), [], file);
  }
});
