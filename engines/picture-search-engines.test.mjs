import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as lens from "./google-lens/index.js";
import * as pinterest from "./pinterest-visual/index.js";
import * as saucenao from "./saucenao/index.js";

const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const picture = { bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), mime: "image/jpeg", base64: "/9j/2Q==", hash: "example" };
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
const page = (value, status = 200) => new Response(value, { status, headers: { "Content-Type": "text/html" } });

const engines = [
  { folder: "google-lens", module: lens, hosts: ["serpapi.com"], settings: { apiKey: "example-key" }, required: ["apiKey"], empty: [json({ image_id: "abc" }), json({ visual_matches: [] })] },
  { folder: "pinterest-visual", module: pinterest, hosts: ["api.pinterest.com"], settings: {}, required: [], empty: [json({ data: [] })] },
  { folder: "saucenao", module: saucenao, hosts: ["saucenao.com"], settings: {}, required: [], empty: [page('<div id="middle"></div>')] },
];

function make(module, settings, answers, extra = {}) {
  const engine = new module.default();
  engine.configure(settings);
  const calls = [];
  const context = {
    image: picture,
    lang: "de-DE",
    fetch: async (url, init = {}) => {
      calls.push({ url: String(url), init, body: init.body ? new TextDecoder("latin1").decode(init.body) : "" });
      const answer = answers.shift();
      if (!answer) throw new Error(`unexpected request to ${url}`);
      return answer;
    },
    userAgent: () => "Example/1.0",
    engineError: (status, message, details) => Object.assign(new Error(message), { status, ...details }),
    ...extra,
  };
  return { calls, run: (query = "", number = 1) => engine.executeSearch(query, number, "", context) };
}

for (const { folder, module, hosts, settings, required, empty } of engines) {
  test(`${folder} follows degoog's contract for picture engines`, async () => {
    const engine = new module.default();
    assert.equal(module.type, "images");
    assert.equal(module.input, "image");
    assert.deepEqual(module.outgoingHosts, hosts);
    assert.match(module.site, /^https:\/\//);
    assert.equal(engine.isClientExposed, false);
    const listed = manifest.engines.find((item) => item.path === `engines/${folder}`);
    assert.equal(listed?.name, engine.name);
    assert.ok(listed.description.split("\n\n")[0].length <= 260, "a short Store description");
    assert.equal(listed.minDegoogVersion, "1.1.0", "older versions can't search with a picture");
    // The first thing in the settings says who gets the picture.
    assert.equal(engine.settingsSchema[0].type, "info");
    assert.match(engine.settingsSchema[0].description, /Every picture you search with goes to/);
    assert.deepEqual(engine.settingsSchema.filter((field) => field.required).map((field) => field.key), required);
    for (const field of engine.settingsSchema) if (field.options) assert.equal(field.options.length, field.optionLabels.length, field.key);
    const source = await readFile(new URL(`./${folder}/index.js`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /setTimeout\(|AbortSignal\.timeout|new AbortController/, "degoog owns the time limit");
    assert.doesNotMatch(source, /[^?] fetch\(/, "requests go through context.fetch");
  });

  test(`${folder} sends nothing without a picture, past page one, or without a key it needs`, async () => {
    const off = make(module, {}, []);
    if (required.length) assert.deepEqual(await off.run(), []);
    const noPicture = make(module, settings, [], { image: undefined });
    assert.deepEqual(await noPicture.run("waves"), []);
    const second = make(module, settings, []);
    assert.deepEqual(await second.run("", 2), []);
    assert.equal(off.calls.length + noPicture.calls.length + second.calls.length, 0);
  });

  test(`${folder} sends the picture whole, and finds nothing without failing`, async () => {
    const { calls, run } = make(module, settings, [...empty]);
    assert.deepEqual(await run(), []);
    const { init, body } = calls[0];
    const boundary = init.headers["Content-Type"].match(/^multipart\/form-data; boundary=(\S+)$/)[1];
    const parts = body.split(`--${boundary}`);
    assert.equal(parts.at(-1), "--\r\n");
    assert.match(parts.at(-2), /name="(?:image|file)"; filename="image\.jpg"\r\nContent-Type: image\/jpeg\r\n\r\n\xff\xd8\xff\xd9\r\n$/);
  });

  test(`${folder} reports limits, faults and unreadable answers`, async () => {
    await assert.rejects(make(module, settings, [page("", 429)]).run(), { status: "rate_limited" });
    await assert.rejects(make(module, settings, [page("", 403)]).run(), { status: "blocked" });
    await assert.rejects(make(module, settings, [page("<p>Something else</p>")]).run(), { status: "parse_error" });
  });
}

const match = (number, extra = {}) => ({
  title: `Match ${number}`, link: `https://example.com/${number}`, source: "Example",
  thumbnail: `https://example.test/${number}-small.jpg`, image: `https://example.test/${number}.jpg`, ...extra,
});

test("Google Lens uploads the picture, then asks for similar ones", async () => {
  const { calls, run } = make(lens, { apiKey: " example-key " }, [
    json({ message: "Image uploaded successfully.", image_id: "abc123" }),
    json({ search_metadata: { status: "Success" }, visual_matches: [match(1, { price: { value: "$260*" } }), match(1), match(2, { link: "javascript:alert(1)" }), match(3, { image: undefined })] }),
  ]);
  const results = await run("blue shoes");
  assert.equal(calls[0].url, "https://serpapi.com/image");
  assert.equal(calls[0].init.method, "POST");
  assert.match(calls[0].body, /name="api_key"\r\n\r\nexample-key\r\n/);
  assert.deepEqual(Object.fromEntries(new URL(calls[1].url).searchParams), {
    engine: "google_lens", type: "visual_matches", image_id: "abc123", api_key: "example-key", hl: "de", q: "blue shoes",
  });
  assert.deepEqual(results, [
    { title: "Match 1", url: "https://example.com/1", snippet: "Example · $260*", source: "Google Lens", thumbnail: "https://example.test/1-small.jpg", imageUrl: "https://example.test/1.jpg" },
    { title: "Match 3", url: "https://example.com/3", snippet: "Example", source: "Google Lens", thumbnail: "https://example.test/3-small.jpg" },
  ]);
});

test("Google Lens can list the pages with the same picture, or both", async () => {
  const exact = make(lens, { apiKey: "example-key", results: "exact" }, [json({ image_id: "a" }), json({ exact_matches: [match(1, { image: undefined })] })]);
  assert.equal((await exact.run("words")).length, 1);
  assert.equal(new URL(exact.calls[1].url).searchParams.has("q"), false, "Lens takes no words for exact matches");

  const both = make(lens, { apiKey: "example-key", results: "both" }, [json({ image_id: "a" }), json({ exact_matches: [match(1)] }), json({ visual_matches: [match(1), match(2)] })]);
  assert.deepEqual((await both.run()).map(({ url }) => url), ["https://example.com/1", "https://example.com/2"]);

  const half = make(lens, { apiKey: "example-key", results: "both" }, [json({ image_id: "a" }), json({ error: "Try again" }, 500), json({ visual_matches: [match(2)] })]);
  assert.equal((await half.run()).length, 1, "one half failing keeps the other");
});

test("Google Lens explains what went wrong", async () => {
  const settings = { apiKey: "example-key" };
  const failing = (...answers) => make(lens, settings, answers).run();
  await assert.rejects(failing(json({ error: "Invalid API key." }, 401)), { status: "blocked", message: /refused the key/ });
  await assert.rejects(failing(json({ error: "Your account has run out of searches." }, 429)), { status: "rate_limited" });
  await assert.rejects(failing(json({ error: "Invalid image format." })), { status: "parse_error", message: /Invalid image format/ });
  await assert.rejects(failing(json({ image_id: "a" }), json({ search_metadata: { status: "Error" }, error: "Lens failed" })), { message: /Lens failed/ });
  const nothing = await failing(json({ image_id: "a" }), json({ search_metadata: { status: "Success" }, error: "Google Lens hasn't returned any results for this query." }));
  assert.deepEqual(nothing, []);
  const large = make(lens, settings, [], { image: { ...picture, bytes: new Uint8Array(500 * 1024 + 1) } });
  await assert.rejects(large.run(), { message: /over 500 KB/ });
  assert.equal(large.calls.length, 0);
});

// Node has no picture tools, so there a stand-in returns the sizes a real picture would.
async function withPictureTools(sizes, run) {
  const steps = [];
  class Image {
    resize(...size) { steps.push(size); return this; }
    jpeg({ quality }) { steps.push(quality); return this; }
    async bytes() {
      const size = sizes.shift();
      if (!size) throw new Error("unreadable");
      return new Uint8Array(size);
    }
  }
  const before = Object.getOwnPropertyDescriptor(globalThis, "Bun");
  Object.defineProperty(globalThis, "Bun", { value: { Image }, configurable: true, writable: true });
  try { await run(steps); } finally {
    if (before) Object.defineProperty(globalThis, "Bun", before);
    else delete globalThis.Bun;
  }
}

test("Google Lens makes a picture smaller when it's over SerpApi's limit", { skip: Boolean(globalThis.Bun) }, async () => {
  const LIMIT = 500 * 1024;
  const search = (size) => make(lens, { apiKey: "example-key" }, [json({ image_id: "a" }), json({ visual_matches: [match(1)] })], {
    image: { ...picture, bytes: new Uint8Array(size), mime: "image/png" },
  });

  await withPictureTools([], async (steps) => {
    const fits = search(LIMIT);
    assert.equal((await fits.run()).length, 1);
    assert.deepEqual(steps, [], "a picture that fits goes out as it is");
    assert.match(fits.calls[0].body, /filename="image\.png"/);
  });
  await withPictureTools([LIMIT + 1, LIMIT], async (steps) => {
    const large = search(LIMIT + 1);
    assert.equal((await large.run()).length, 1);
    assert.deepEqual(steps.filter(Number.isInteger), [85, 70], "it stops at the first size that fits");
    assert.match(large.calls[0].body, /filename="image\.jpg"\r\nContent-Type: image\/jpeg/);
    assert.ok(large.calls[0].init.body.length < LIMIT + 1024);
  });
  for (const sizes of [[LIMIT + 1, LIMIT + 1, LIMIT + 1], []]) {
    await withPictureTools(sizes, async () => {
      const stuck = search(LIMIT + 1);
      await assert.rejects(stuck.run(), { message: /over 500 KB/ });
      assert.equal(stuck.calls.length, 0);
    });
  }
});

test("Google Lens makes a real picture smaller", { skip: !globalThis.Bun?.Image }, async () => {
  // Noise barely compresses, so this 24-bit bitmap stays large at first.
  const side = 1200;
  const bitmap = new Uint8Array(54 + side * side * 3);
  const view = new DataView(bitmap.buffer);
  bitmap.set([0x42, 0x4d]);
  view.setUint32(2, bitmap.length, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, side, true);
  view.setInt32(22, side, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  let seed = 1;
  for (let index = 54; index < bitmap.length; index += 1) bitmap[index] = (seed = (seed * 48271) % 2147483647) & 255;
  const bytes = await new globalThis.Bun.Image(bitmap).jpeg({ quality: 90 }).bytes();
  assert.ok(bytes.length > 500 * 1024);

  const { calls, run } = make(lens, { apiKey: "example-key" }, [json({ image_id: "a" }), json({ visual_matches: [match(1)] })], { image: { ...picture, bytes } });
  assert.equal((await run()).length, 1);
  const sent = calls[0].init.body;
  assert.ok(sent.length < 501 * 1024);
  const start = calls[0].body.lastIndexOf("image/jpeg\r\n\r\n") + 14;
  const { width, height, format } = await new globalThis.Bun.Image(sent.slice(start)).metadata();
  assert.deepEqual({ width, height, format }, { width: 1024, height: 1024, format: "jpeg" });
});

const pin = (id, extra = {}) => ({
  type: "pin", id: String(id), title: null, description: null, link: null, domain: "Uploaded by user", promoter: null,
  image_medium_url: `https://example.test/474/${id}.jpg`, image_large_url: `https://example.test/1200/${id}.jpg`, ...extra,
});

test("Pinterest turns pins into results and leaves out ads", async () => {
  const pins = [
    pin(1, { title: "Wave", description: "A  large\nwave", link: "https://www.example.com/wave" }),
    pin(2),
    pin(3, { promoter: { id: "9" }, title: "An ad" }),
    pin(4, { link: "https://www.example.com/untitled" }),
    pin("not-a-number"),
  ];
  const { calls, run } = make(pinterest, {}, [json({ data: pins })]);
  const results = await run("secret words");
  assert.equal(calls[0].url, "https://api.pinterest.com/v3/visual_search/extension/image/");
  assert.equal(calls[0].init.method, "PUT");
  assert.doesNotMatch(calls[0].body, /secret words/);
  assert.deepEqual(results.map(({ title, url, snippet }) => [title, url, snippet]), [
    ["Wave", "https://www.example.com/wave", "A large wave"],
    ["Pinterest", "https://www.pinterest.com/pin/2/", ""],
    ["example.com", "https://www.example.com/untitled", "example.com"],
  ]);
  assert.equal(results[0].thumbnail, "https://example.test/474/1.jpg");
  assert.equal(results[0].imageUrl, "https://example.test/1200/1.jpg");

  const pinned = await make(pinterest, { opens: "pin" }, [json({ data: pins })]).run();
  assert.equal(pinned[0].url, "https://www.pinterest.com/pin/1/");
});

const row = ({ hidden = "", percent = "91.17%", title = "A wave", image = 'src="https://example.test/1.jpg?auth=a&amp;exp=1"', links }) => `
  <div class="result${hidden}"><table class="resulttable"><tr>
    <td class="resulttableimage"><div class="resultimage"><a href="https://saucenao.com/search.php?db=999"><img id="resImage0" ${image}></a></div></td>
    <td class="resulttablecontent"><div class="resultmatchinfo"><div class="resultsimilarityinfo">${percent}</div><div class="resultmiscinfo"></div></div>
      <div class="resultcontent"><div class="resulttitle"><strong>${title}</strong><br></div><div class="resultcontentcolumn">${links}</div></div></td>
  </tr></table></div>`;
const project = '<strong>ArtStation Project: </strong><a href="https://www.example.com/artwork/1">1</a><br>';
const author = '<strong>Author: </strong><a href="https://www.example.com/someone">Someone</a><br>';

test("SauceNAO's page gives the picture, its page and its author", async () => {
  const html = `<div id="middle">${[
    row({ links: project + author }),
    row({ title: "Delayed", image: 'src="images/static/blocked.gif" data-src="https://example.test/2.jpg"', links: '<a href="https://www.example.com/artwork/2">2</a>' }),
    row({ title: "Only an author", links: author }),
    row({ title: "No link", links: "" }),
    row({ hidden: " hidden", title: "A weak match", percent: "40%", links: '<a href="https://www.example.com/artwork/3">3</a>' }),
  ].join("")}</div>`;
  const { calls, run } = make(saucenao, { apiKey: " " }, [page(html)]);
  const results = await run("secret words");
  assert.match(calls[0].body, /name="hide"\r\n\r\n2\r\n/);
  assert.doesNotMatch(calls[0].body, /secret words|api_key/);
  assert.deepEqual(results.map(({ title, url, snippet, thumbnail }) => [title, url, snippet, thumbnail]), [
    ["A wave", "https://www.example.com/artwork/1", "91% · Someone", "https://example.test/1.jpg?auth=a&exp=1"],
    ["Delayed", "https://www.example.com/artwork/2", "91%", "https://example.test/2.jpg"],
    ["Only an author", "https://www.example.com/someone", "91% · Someone", "https://example.test/1.jpg?auth=a&exp=1"],
  ]);
});

test("SauceNAO's API answers with a key", async () => {
  const answer = {
    header: { status: 0, minimum_similarity: 55 },
    results: [
      { header: { similarity: "92.4", thumbnail: "https://example.test/1.jpg" }, data: { ext_urls: ["https://www.example.com/1"], title: "A wave", member_name: "Someone" } },
      { header: { similarity: "80.1", thumbnail: "https://example.test/2.jpg" }, data: { source: "A series", creator: ["First", "Second"], ext_urls: ["https://www.example.com/2"] } },
      { header: { similarity: "70", thumbnail: "https://example.test/3.jpg" }, data: { source: "https://www.example.com/3" } },
      { header: { similarity: "31", thumbnail: "https://example.test/4.jpg" }, data: { ext_urls: ["https://www.example.com/4"], title: "A weak match" } },
      { header: { similarity: "90", thumbnail: "https://example.test/5.jpg" }, data: { title: "No link" } },
    ],
  };
  const { calls, run } = make(saucenao, { apiKey: "example-key", adult: "unsure" }, [json(answer)]);
  assert.deepEqual((await run()).map(({ title, url, snippet }) => [title, url, snippet]), [
    ["A wave", "https://www.example.com/1", "92% · Someone"],
    ["A series", "https://www.example.com/2", "80% · First · A series"],
    ["www.example.com".slice(4), "https://www.example.com/3", "70%"],
  ]);
  for (const field of [/name="api_key"\r\n\r\nexample-key/, /name="output_type"\r\n\r\n2/, /name="hide"\r\n\r\n3/]) assert.match(calls[0].body, field);

  const keyed = { apiKey: "example-key" };
  await assert.rejects(make(saucenao, keyed, [json({}, 403)]).run(), { status: "blocked", message: /refused the key/ });
  await assert.rejects(make(saucenao, keyed, [json({ header: { status: -1, message: "No <b>API</b> usage" } })]).run(), { message: "SauceNAO: No API usage" });
  await assert.rejects(make(saucenao, keyed, [page("<p>")]).run(), { status: "parse_error" });
  const challenge = "<html><head><title>Just a moment...</title></head></html>";
  await assert.rejects(make(saucenao, keyed, [page(challenge, 403)]).run(), { status: "captcha" });
});
