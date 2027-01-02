// The browser every check-*-browser.mjs opens. PLAYWRIGHT_BROWSER picks the
// engine: chromium (the default), webkit (Safari's) or firefox.
const playwright = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const name = process.env.PLAYWRIGHT_BROWSER || "chromium";

// Cards may ask outside services from the browser, and Speedtest measures against
// real servers. Nothing listens at this proxy, so a check reaches this computer only.
const NOWHERE = { server: "http://127.0.0.1:9", bypass: "127.0.0.1,localhost" };

export const launchBrowser = () => {
  const engine = (playwright.default ?? playwright)[name] ?? playwright[name];
  if (!engine) throw new Error(`Unknown PLAYWRIGHT_BROWSER: ${name}`);
  return engine.launch({ proxy: NOWHERE });
};
