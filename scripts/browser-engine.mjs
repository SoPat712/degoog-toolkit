// The browser every check-*-browser.mjs opens. PLAYWRIGHT_BROWSER picks the
// engine: chromium (the default), webkit (Safari's) or firefox.
const playwright = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const name = process.env.PLAYWRIGHT_BROWSER || "chromium";

export const launchBrowser = () => {
  const engine = (playwright.default ?? playwright)[name] ?? playwright[name];
  if (!engine) throw new Error(`Unknown PLAYWRIGHT_BROWSER: ${name}`);
  return engine.launch();
};
