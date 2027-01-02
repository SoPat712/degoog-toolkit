// Loaded into degoog by check-real-degoog.mjs, before degoog itself: answers every
// request that would leave this computer. Without a file of saved answers each one
// gets a 503, as if the internet were down. DEGOOG_CHECK_ANSWERS names such a file.
// DEGOOG_CHECK_LIVE lists the services that may be asked for real, such as
// "api.open-meteo.com,api.frankfurter.dev". Each question goes out once and its answer
// is kept in the file, so a second degoog is told exactly the same.
// DEGOOG_CHECK_SLOW_CLOCK=1 slows degoog's clock down a thousand times.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { plugin } from "bun";

// Two versions of a card are opened minutes apart, and both should say "9 hr 11 min ago".
if (process.env.DEGOOG_CHECK_SLOW_CLOCK) {
  const started = Date.now();
  const now = () => Math.floor(started + performance.now() / 1000);
  globalThis.Date = new Proxy(Date, {
    construct: (real, given, asked) => Reflect.construct(real, given.length ? given : [now()], asked),
    get: (real, name) => (name === "now" ? now : Reflect.get(real, name)),
  });
}

const file = process.env.DEGOOG_CHECK_ANSWERS;
const live = new Set((process.env.DEGOOG_CHECK_LIVE ?? "").split(",").filter(Boolean));
const real = globalThis.fetch;
const saved = file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const LOCAL = new Set(["127.0.0.1", "localhost", "[::1]"]);
const NO_BODY = new Set([101, 204, 205, 304]);
const DOWN = { status: 503, type: "application/json", body: "e30=" };
// Pictures are never saved: one clear pixel stands in for all of them.
const PIXEL = { status: 200, type: "image/png", body: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==" };
const isPicture = (url) => /\.(?:png|jpe?g|webp|gif|svg)$/i.test(new URL(url).pathname);

const ask = async (url, init) => {
  const answer = await real(url, init);
  const body = Buffer.from(await answer.arrayBuffer()).toString("base64");
  return { status: answer.status, type: answer.headers.get("content-type") ?? "", body };
};

const answer = async (input, init = {}) => {
  const url = typeof input === "string" ? input : (input.url ?? String(input));
  const host = /^https?:/.test(url) ? new URL(url).hostname : "";
  if (!host || LOCAL.has(host)) return real(input, init);
  const method = (init.method ?? input.method ?? "GET").toUpperCase();
  const key = `${method} ${url} ${typeof init.body === "string" ? init.body : ""}`.trim();
  if (!saved[key] && live.has(host)) {
    saved[key] = await ask(url, init);
    writeFileSync(file, JSON.stringify(saved));
  }
  const { status, type, body } = saved[key] ?? (file && isPicture(url) ? PIXEL : DOWN);
  return new Response(NO_BODY.has(status) ? null : Buffer.from(body, "base64"), {
    status, headers: type ? { "content-type": type } : {},
  });
};
globalThis.fetch = Object.assign(answer, { preconnect() {} });

const DICE = /import\s*\{\s*randomInt as (\w+)\s*\}\s*from\s*"node:crypto";/;
// degoog takes its fetch from "bun", which can't be replaced from outside.
const BUN_FETCH = /import\s*\{\s*fetch(?:\s+as\s+(\w+))?\s*\}\s*from\s*"bun";?/;
plugin({
  name: "outside-answers",
  setup(build) {
    build.onLoad({ filter: /\/src\/server\/.*(?:net\/outgoing|transports\/builtins\/fetch\/index)\.ts$/ }, ({ path }) => {
      const source = readFileSync(path, "utf8");
      if (!BUN_FETCH.test(source)) throw new Error(`${path} gets its fetch another way now, so the check can't answer for the internet`);
      return { contents: source.replace(BUN_FETCH, (_, name = "fetch") => `const ${name} = globalThis.fetch;`), loader: "ts" };
    });
    // A die that always lands the same way, so two versions of a card can be compared.
    build.onLoad({ filter: /undecideds\/decide\.ts$/ }, ({ path }) => {
      const source = readFileSync(path, "utf8");
      if (!DICE.test(source)) throw new Error(`${path} rolls its dice another way now, so the check can't fix them`);
      return { contents: source.replace(DICE, "const $1 = () => 0;"), loader: "ts" };
    });
  },
});
