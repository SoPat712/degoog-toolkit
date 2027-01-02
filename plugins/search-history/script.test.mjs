import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";
import { offerHistory } from "./search-box.client.js";
import { add, clear, keepAtMost, latest, remove } from "./store.client.js";

const source = await readFile(new URL("./script.js", import.meta.url), "utf8");
const entries = Array.from({ length: 3 }, (_, i) => ({
  id: String(i),
  entry: `query ${i}`,
  timestamp: "2026-01-01T12:00:00Z",
}));

class FakeElement {
  constructor(id = "") {
    this.id = id;
    this.dataset = {};
    this.style = { display: "block", setProperty() {} };
    this.innerHTML = "";
    this.parentElement = null;
    this.inner = null;
  }
  querySelector(selector) {
    return selector === "#history-plugin-root" ? this.inner : null;
  }
  querySelectorAll() {
    return [];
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
    return selector === "form" ? this.form : null;
  }
}

function loadScript(elements = {}, { stored = entries, confirm = () => false } = {}) {
  const storage = new Map([["search_history", JSON.stringify(stored)]]);
  const observers = [];
  class FakeMutationObserver {
    constructor(callback) {
      this.callback = callback;
      this.disconnected = false;
      observers.push(this);
    }
    observe() {}
    disconnect() {
      this.disconnected = true;
    }
    // Insert nodes the way core does, then deliver the records like a real
    // observer would (nothing once disconnected).
    insert(node, root = node) {
      elements[root.id] = root;
      if (!this.disconnected) this.callback([{ addedNodes: [node] }]);
    }
  }
  const context = vm.createContext({
    __PLUGIN_ID__: "test-history",
    HTMLElement: FakeElement,
    HTMLInputElement: FakeInput,
    Node: FakeElement,
    MutationObserver: FakeMutationObserver,
    window: { confirm },
    document: {
      readyState: "loading",
      body: new FakeElement(),
      documentElement: { lang: "en" },
      activeElement: null,
      addEventListener() {},
      getElementById: (id) => elements[id] ?? null,
      querySelector: () => null,
    },
    localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
  });
  vm.runInContext(
    `${source}\nglobalThis.__history = { initHistoryPage, bindHistorySearchInput, renderHistoryDropdown };`,
    context,
  );
  return { api: context.__history, observers, storage };
}

function keyEvent(key) {
  return {
    key,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {},
    stopImmediatePropagation() {},
  };
}

test("renders every !history root inserted during the session", () => {
  const { api, observers } = loadScript();
  api.initHistoryPage();
  assert.equal(observers.length, 1);
  const [observer] = observers;

  const first = new FakeElement("history-plugin-root");
  first.innerHTML = "Loading…";
  observer.insert(first);
  assert.match(first.innerHTML, /query 2/);

  // The plugin's own re-render adds nodes inside the root; that must not loop.
  const rendered = first.innerHTML;
  observer.insert(new FakeElement(), first);
  assert.equal(first.innerHTML, rendered);

  // A second !history replaces the results list with a fresh root.
  const second = new FakeElement("history-plugin-root");
  second.innerHTML = "Loading…";
  const wrapper = new FakeElement();
  wrapper.inner = second;
  observer.insert(wrapper, second);
  assert.match(second.innerHTML, /query 2/);
});

test("Clear history asks first, then empties the whole list", () => {
  const asked = [], answers = [false, true];
  const { api, observers, storage } = loadScript({}, { confirm: (text) => { asked.push(text); return answers.shift(); } });
  api.initHistoryPage();
  const root = new FakeElement("history-plugin-root"), button = new FakeInput("clear");
  root.querySelector = (selector) => (selector === "[data-history-clear]" && root.innerHTML.includes("data-history-clear") ? button : null);
  observers[0].insert(root);

  button.listeners.click();
  assert.equal(JSON.parse(storage.get("search_history")).length, 3, "Cancel keeps everything");
  assert.match(root.innerHTML, /query 2/);

  button.listeners.click();
  assert.deepEqual(JSON.parse(storage.get("search_history")), []);
  assert.match(root.innerHTML, /No history yet/);
  assert.doesNotMatch(root.innerHTML, /data-history-clear|query/);
  assert.deepEqual(asked, Array(2).fill("Are you sure you want to clear your search history?"));
});

test("Tab leaves the history dropdown without submitting a search (new version)", () => {
  const dropdown = new FakeElement("ac-dropdown-results");
  const item = new FakeElement();
  item.dataset.text = "query 2";
  dropdown.querySelector = (selector) => (selector.includes("ac-item--history") ? item : null);
  dropdown.parentElement = { classList: { toggle() {} } };
  const input = new FakeInput("results-search-input"), { form } = input;
  input.closest = (selector) => (selector === "form" ? form : new FakeElement("bar"));
  globalThis.document = { addEventListener() {} };
  offerHistory(input, dropdown, () => {});

  const tab = keyEvent("Tab");
  input.listeners.keydown(tab);
  assert.equal(tab.defaultPrevented, false);
  assert.equal(form.submits, 0);

  const enter = keyEvent("Enter");
  input.listeners.keydown(enter);
  assert.equal(enter.defaultPrevented, true);
  assert.equal(input.value, "query 2");
  assert.equal(form.submits, 1);
});

test("a click opens the history in a box that already has the focus", () => {
  const dropdown = new FakeElement("ac-dropdown-home");
  dropdown.replaceChildren = () => {};
  dropdown.parentElement = { classList: { toggle() {} } };
  const input = new FakeInput("search-input"), bar = new FakeElement("bar");
  bar.contains = (element) => element === input;
  input.closest = () => bar;
  globalThis.document = { addEventListener() {}, activeElement: input };
  globalThis.localStorage = { getItem: () => JSON.stringify(entries), setItem() {} };
  let drawn = 0;
  offerHistory(input, dropdown, () => { drawn++; });

  input.value = "half a sea";
  input.listeners.click();
  assert.equal(drawn, 0, "only an empty box shows it");
  input.value = "";
  input.listeners.click();
  assert.equal(drawn, 1);
});

test("the stored history keeps the newest searches, each of them once", () => {
  const storage = new Map();
  globalThis.localStorage = { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  const names = () => latest().map(({ entry }) => entry);

  for (const search of ["One", " two ", "", "!history", "!History 2", "three", "ONE"]) add(search);
  assert.deepEqual(names(), ["One", "three", "two"]);
  assert.deepEqual(latest(1).map(({ entry }) => entry), ["One"]);

  keepAtMost(2);
  assert.deepEqual(names(), ["One", "three"]);
  add("four");
  assert.deepEqual(names(), ["four", "One"]);

  remove(latest()[0].id);
  assert.deepEqual(names(), ["One"]);
  clear();
  assert.deepEqual(names(), []);
  storage.set("search_history", "{broken");
  assert.deepEqual(names(), []);
});

test("Tab leaves the history dropdown without submitting a search", () => {
  const dropdown = new FakeElement("ac-dropdown-results");
  const item = new FakeElement();
  item.dataset.entry = "query 2";
  dropdown.querySelector = (selector) => (selector.includes("ac-item--history") ? item : null);
  dropdown.querySelectorAll = (selector) => (selector.includes("ac-item--history") ? [item] : []);
  const input = new FakeInput("results-search-input");
  const { api } = loadScript({ "ac-dropdown-results": dropdown });
  api.bindHistorySearchInput(input);

  const tab = keyEvent("Tab");
  input.listeners.keydown(tab);
  assert.equal(tab.defaultPrevented, false);
  assert.equal(input.value, "");
  assert.equal(input.form.submits, 0);

  // Enter on the highlighted entry still runs that search.
  const enter = keyEvent("Enter");
  input.listeners.keydown(enter);
  assert.equal(enter.defaultPrevented, true);
  assert.equal(input.value, "query 2");
  assert.equal(input.form.submits, 1);
});

test("history dropdown rows stay out of the tab order", () => {
  const dropdown = new FakeElement("ac-dropdown-results");
  dropdown.querySelector = (selector) => (selector === ".ac-item--history" ? new FakeElement() : null);
  const input = new FakeInput("results-search-input");
  const { api } = loadScript({ "ac-dropdown-results": dropdown });
  api.renderHistoryDropdown(entries, input, dropdown);

  assert.match(dropdown.innerHTML, /ac-item--history/);
  assert.doesNotMatch(dropdown.innerHTML, /tabindex="0"/);
  assert.equal(dropdown.innerHTML.match(/tabindex="-1"/g).length, entries.length * 2);
});
