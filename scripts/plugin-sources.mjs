// For tests that look for something in a plugin's code, wherever in its folder that code is.
import { readdirSync, readFileSync } from "node:fs";

const PLUGINS = new URL("../plugins/", import.meta.url);
const IN_BROWSER = /\.client\.jsx?$|^(?:script|card)\.js$/;

const filesIn = (folder, path = "") => {
  try {
    return readdirSync(new URL(`${folder}/${path}`, PLUGINS)).filter((file) => /\.(?:ts|jsx?|mjs)$/.test(file) && !file.endsWith(".test.mjs")).map((file) => path + file);
  } catch {
    return [];
  }
};

export const pluginFolders = readdirSync(PLUGINS, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);

/** What degoog runs: both versions of the plugin and what they share, as [path, code]. */
export const serverFiles = (folder) => [...filesIn(folder), ...filesIn(folder, "deprecated/")]
  .filter((file) => !IN_BROWSER.test(file))
  .map((file) => [`${folder}/${file}`, readFileSync(new URL(`${folder}/${file}`, PLUGINS), "utf8")]);

export const serverSource = (folder) => serverFiles(folder).map(([, code]) => code).join("\n");

/** What the browser runs, as [path, code]. */
export const browserFiles = (folder) => filesIn(folder)
  .filter((file) => IN_BROWSER.test(file))
  .map((file) => [`${folder}/${file}`, readFileSync(new URL(`${folder}/${file}`, PLUGINS), "utf8")]);
