import { checkSearch, configure, findFix, keepAsTyped, load, searchUrl, settingsSchema, wasChecked, withBasePath } from "../speller.ts";

let _skipUrl = "";
let _tpl = "";
let _fixedTpl = "";

const _esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const _fill = (tpl, values) =>
  tpl.replace(/\{\{(\w+)\}\}/g, (match, key) =>
    key in values ? _esc(values[key]) : match,
  );

export const plugin = {
  id: "spell-check",
  name: "Spell Check",
  description:
    "Suggests spelling fixes for searches with Yandex Speller, without holding searches up.",
  isClientExposed: false,
};

export const interceptor = {
  isClientExposed: false,
  name: "Spell Check",
  description: plugin.description,

  // Hook-level fields join the plugin's single Configure card, and core only
  // calls configure() at startup for hooks that declare a schema.
  settingsSchema,
  configure,
  async init(ctx) {
    load(ctx);
  },
  intercept: checkSearch,
};

export const slot = {
  isClientExposed: false,
  name: "Spell Check",
  description: "Shows a \"Did you mean\" suggestion, or what was searched instead.",
  position: "at-a-glance",
  // A fix is checked against the result titles, so the glance request made
  // before results arrive only marks this slot pending.
  waitForResults: true,

  async init(ctx) {
    _tpl = ctx.template ?? "";
    _fixedTpl = (await ctx.readFile?.("fixed.html")) ?? "";
    _skipUrl = withBasePath(ctx.routeUrl?.("skip") ?? "");
  },

  trigger: wasChecked,

  async execute(query, context) {
    const fix = _tpl ? await findFix(query, context?.results) : null;
    if (!fix) return { html: "" };
    const { original, corrected, isSearched } = fix;
    const html = _fill(isSearched ? _fixedTpl : _tpl, {
      corrected,
      original,
      search_url: searchUrl(isSearched ? original : corrected),
      skip_url: _skipUrl,
    });
    return { title: "", html };
  },
};

export const routes = [{ method: "post", path: "skip", handler: keepAsTyped }];
