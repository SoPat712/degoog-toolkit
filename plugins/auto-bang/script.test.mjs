import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";
import { findBangs, typedBang } from "./bangs.client.js";
import { suggestBangs } from "./search-box.client.js";

const source = await readFile(new URL("./script.js", import.meta.url), "utf8");

class FakeElement {
  constructor(id = "") {
    this.id = id;
    this.dataset = {};
    this.style = { display: "block" };
    this.parentElement = null;
  }
  addEventListener() {}
}

class FakeInput extends FakeElement {
  constructor(id) {
    super(id);
    this.value = "";
    this.listeners = {};
    this.form = { submits: 0, requestSubmit() { this.submits++; } };
  }
  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }
  closest(selector) {
    return selector === "form" ? this.form : this.bar;
  }
  setSelectionRange() {}
  focus() {}
}

function oldVersion(value) {
  const item = new FakeElement();
  item.dataset.trigger = "weather";
  item.remove = () => {};
  const dropdown = new FakeElement("ac-dropdown-results");
  dropdown.dataset.autoBangActive = "true";
  dropdown.querySelector = () => null;
  dropdown.querySelectorAll = (selector) => (selector === ".ac-item--bang" ? [item] : []);
  const input = new FakeInput("results-search-input");
  input.value = value;

  const context = vm.createContext({
    __PLUGIN_ID__: "test-auto-bang",
    HTMLElement: FakeElement,
    HTMLInputElement: FakeInput,
    window: {},
    document: {
      readyState: "loading",
      addEventListener() {},
      getElementById: (id) => (id === dropdown.id ? dropdown : null),
    },
  });
  vm.runInContext(`${source}\nglobalThis.bindBangSearchInput = bindBangSearchInput;`, context);
  context.bindBangSearchInput(input);
  return { input, dropdown };
}

function newVersion(value) {
  const item = new FakeElement();
  item.dataset.text = "!weather";
  const dropdown = new FakeElement("ac-dropdown-results");
  dropdown.parentElement = { classList: { toggle() {} } };
  dropdown.querySelector = (selector) => (selector === ".ac-item" ? item : null);
  const input = new FakeInput("results-search-input");
  input.value = value;
  input.bar = new FakeInput("bar");
  const list = { el: { isConnected: true }, remove() { this.el.isConnected = false; } };

  globalThis.document = { addEventListener() {} };
  suggestBangs(input, dropdown, { commands: [{ trigger: "weather", name: "Weather" }], most: 6 }, () => list);
  input.bar.listeners.input();
  return { input, dropdown };
}

const inBoth = (name, check) => {
  test(`${name} (old version)`, () => check(oldVersion("!wea")));
  test(`${name} (new version)`, () => check(newVersion("!wea")));
};

function keyEvent(key, extra = {}) {
  return {
    key,
    ...extra,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {},
    stopImmediatePropagation() {},
  };
}

inBoth("Tab completes the bang into the input without searching", (box) => {
  const { input, dropdown } = box;
  const tab = keyEvent("Tab");
  input.listeners.keydown(tab);

  assert.equal(tab.defaultPrevented, true);
  assert.equal(input.value, "!weather ");
  assert.equal(input.form.submits, 0);
  assert.equal(dropdown.style.display, "none");
});

inBoth("Shift+Tab keeps its normal focus movement", (box) => {
  const { input } = box;
  const shiftTab = keyEvent("Tab", { shiftKey: true });
  input.listeners.keydown(shiftTab);

  assert.equal(shiftTab.defaultPrevented, false);
  assert.equal(input.value, "!wea");
  assert.equal(input.form.submits, 0);
});

inBoth("Enter still runs the chosen bang", (box) => {
  const { input } = box;
  const enter = keyEvent("Enter");
  input.listeners.keydown(enter);

  assert.equal(enter.defaultPrevented, true);
  assert.equal(input.value, "!weather ");
  assert.equal(input.form.submits, 1);
});

test("only a bang still being typed gets suggestions", () => {
  assert.deepEqual(["!", "!We", "!we ", "!we rome", "we", "x!we", ""].map(typedBang), ["", "we", null, null, null, null, null]);
});

test("the closest bangs come first", () => {
  const commands = [
    { trigger: "answers", name: "Weekly answers" },
    { trigger: "unweighted", name: "Averages" },
    { trigger: "forecast", name: "Forecast", aliases: ["wea"] },
    { trigger: "weather", name: "Weather", aliases: ["we"] },
    { trigger: "web", name: "Web" },
    { trigger: "autobang", name: "We explain bangs" },
  ];
  const found = (typed, most = 9) => findBangs(typed, commands, most).map(({ trigger }) => trigger);
  assert.deepEqual(found("we"), ["weather", "web", "forecast", "answers", "unweighted"]);
  assert.deepEqual(found("web"), ["web"]);
  assert.deepEqual(found("we", 2), ["weather", "web"]);
  assert.deepEqual(found("", 3), ["answers", "unweighted", "forecast"]);
  assert.deepEqual(found("zzz"), []);
});
