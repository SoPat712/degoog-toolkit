import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { slot } from "./index.js";
import safeMathParserModule from "./vendor/safe-math-parser.cjs";

slot.init({
  template:
    '<div data-result="{{display_result}}" data-graph="{{graph_mode}}"></div>',
});

test("loads the parser and executes calculator queries", async () => {
  assert.equal(slot.trigger("2+2"), true);
  const output = await slot.execute("2+2", { lang: "en-US" });
  assert.match(output.html, /data-result="4"/);
  assert.match(output.html, /data-graph="false"/);
});

test("supports additional scientific functions", async () => {
  assert.equal(slot.trigger("sinh(0)+abs(-4)"), true);
  const output = await slot.execute("sinh(0)+abs(-4)", { lang: "en-US" });
  assert.match(output.html, /data-result="4"/);
});

test("supports natural arithmetic wording", async () => {
  for (const query of ["what is 2+2", "2 plus 2", "8 divided by 2"]) {
    assert.equal(slot.trigger(query), true, query);
    const output = await slot.execute(query, { lang: "en-US" });
    assert.match(output.html, /data-result="4"/, query);
  }
});

test("supports explicit constants and multiple graph series", async () => {
  assert.equal(slot.trigger("graph 5"), true);
  assert.equal(slot.trigger("graph sin(x); cos(x); x/2"), true);

  const constant = await slot.execute("graph 5", { lang: "en-US" });
  const multiple = await slot.execute("graph sin(x); cos(x); x/2", {
    lang: "en-US",
  });

  assert.match(constant.html, /data-result=""/);
  assert.match(constant.html, /data-graph="true"/);
  assert.match(multiple.html, /data-graph="true"/);
});

test("safe parser rejects code-oriented and object traversal syntax", () => {
  const Parser = safeMathParserModule.Parser;
  const parser = new Parser();
  parser.functions.max = Math.max;

  for (const expression of [
    "constructor(1)",
    "prototype(1)",
    "__proto__(1)",
    "x.constructor",
    "x[0]",
    "x=1",
    "[1,2]",
    "'1'",
    "max.constructor(1)",
  ]) {
    assert.throws(() => parser.parse(expression), expression);
  }

  const parsed = parser.parse("max(2, 3)^2");
  assert.equal(parsed.evaluate({}), 9);
  assert.equal(parsed.toJSFunction, undefined);
  assert.throws(() => parser.parse("x").evaluate({ x: () => 1 }));
});

test("client observer initializes only newly inserted calculator roots", async () => {
  const clientScript = await readFile(
    new URL("./card.js", import.meta.url),
    "utf8",
  );

  assert.doesNotMatch(clientScript, /new MutationObserver\(initAll\)/);
  assert.match(clientScript, /new MutationObserver\(function \(records\)/);
  assert.match(clientScript, /record\.addedNodes/);
  assert.match(clientScript, /if \(addedRoots\.size === 0\) return/);
});

async function resultOf(query) {
  assert.equal(slot.trigger(query), true, query);
  const output = await slot.execute(query, { lang: "en-US" });
  return output.html.match(/data-result="([^"]*)"/)?.[1];
}

test("scientific notation is not read as the constant e", async () => {
  assert.equal(await resultOf("1e-9"), "1e-9");
  assert.equal(await resultOf("5e+2+1"), "501");
  assert.equal(await resultOf("3e-2*100"), "3");
  assert.equal(await resultOf("2e"), "5.4365636569");
  assert.equal(await resultOf("e^2"), "7.3890560989");
});

test("bare 'what is' questions without an operator stay quiet", async () => {
  for (const query of ["what is 1984", "what is x", "what is sin", "what is pi"]) {
    assert.equal(slot.trigger(query), false, query);
  }
  assert.equal(await resultOf("what is 2+2"), "4");
  assert.equal(await resultOf("10/4 * 3"), "7.5");
  assert.equal(await resultOf("1/2"), "0.5");
  assert.equal(await resultOf("calc 9/11"), "0.8181818182");
});

test("every bare pair of numbers with an operator is calculated", async () => {
  // Other panels may also show for "9/11" or "24/7"; the calculator answers
  // the arithmetic alongside them rather than guessing which one was meant.
  assert.equal(await resultOf("197/24"), "8.2083333333");
  assert.equal(await resultOf("22/7"), "3.1428571429");
  assert.equal(await resultOf("9/11"), "0.8181818182");
  assert.equal(await resultOf("24/7"), "3.4285714286");
  assert.equal(await resultOf("10-3"), "7");
  assert.equal(await resultOf("12x12"), "144");
  assert.equal(await resultOf("12X12"), "144");
  assert.equal(await resultOf("12 x 12"), "144");
  // A full date has nothing to calculate.
  for (const query of ["1/2/2024", "12-25-2024", "2024-12-25"]) {
    assert.equal(slot.trigger(query), false, query);
  }
  // Words make it something else.
  for (const query of ["4x4 truck", "2x4 lumber", "3x3 rubiks cube", "x264"]) {
    assert.equal(slot.trigger(query), false, query);
  }
});

test("a lone number with a sign or percent sign is not a calculation", () => {
  for (const query of ["-1", "+3", "100%", "50%", "-5%", "200 percent", "1,000", "3.14"]) {
    assert.equal(slot.trigger(query), false, query);
  }
});

test("percent, squared, cubed and square root of are read as maths words", async () => {
  assert.equal(await resultOf("what is 10 percent of 50"), "5");
  assert.equal(await resultOf("20 percent of 150"), "30");
  assert.equal(await resultOf("3 squared"), "9");
  assert.equal(await resultOf("(1+2) squared"), "9");
  assert.equal(await resultOf("2 cubed"), "8");
  assert.equal(await resultOf("square root of 49"), "7");
  for (const query of ["mind squared", "squared up", "square root of", "1 percent club"]) {
    assert.equal(slot.trigger(query), false, query);
  }
});

test("recognizes percent-of, root, times, and trailing equals queries", async () => {
  assert.equal(await resultOf("10% of 200"), "20");
  assert.equal(await resultOf("√16"), "4");
  assert.equal(await resultOf("sqrt 4"), "2");
  assert.equal(await resultOf("2 x 3"), "6");
  assert.equal(await resultOf("2 + 2 ="), "4");
  assert.equal(await resultOf("20% off 120"), "96");
  assert.equal(await resultOf("a third of 90"), "30");
  assert.equal(await resultOf("double 45"), "90");
  assert.equal(await resultOf("three times seven"), "21");
  assert.equal(await resultOf("4 to the 3rd power"), "64");
  for (const query of ["one two three", "three times a lady", "double dragon", "triple h", "10% on 50", "10% tax on 50", "100 lb to kg"]) {
    assert.equal(slot.trigger(query), false, query);
  }
});

test("adding or subtracting a percent scales the left operand", async () => {
  assert.equal(await resultOf("100 - 10%"), "90");
  assert.equal(await resultOf("100 + 10%"), "110");
  assert.equal(await resultOf("50 + 100 - 10%"), "135");
  assert.equal(await resultOf("(100 - 10%) * 2"), "180");
  assert.equal(await resultOf("100 - 10% - 10%"), "81");
  // Nothing on the left to scale: a lone percent is just its fraction.
  assert.equal(await resultOf("calc -10%"), "-0.1");
  assert.equal(await resultOf("2*-10%"), "-0.2");
});

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  let depth = 0;
  for (let index = source.indexOf("{", start); index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}" && --depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`Unterminated ${name}`);
}

test("browser normalizer matches the server for notation and percent rules", async () => {
  const { default: vm } = await import("node:vm");
  const source = await readFile(new URL("./card.js", import.meta.url), "utf8");
  const names = source.match(/var FUNCTION_NAMES =\s*("[^"]+")/)[1];
  const context = vm.createContext({});
  vm.runInContext(
    `var FUNCTION_NAMES = ${names};` +
      ["stripEquationPrefix", "applyRelativePercent", "normalizeExpression"]
        .map((name) => extractFunction(source, name))
        .join("\n"),
    context,
  );
  const Parser = safeMathParserModule.Parser;
  const evaluate = (expression) => new Parser().parse(expression).evaluate({ e: Math.E, pi: Math.PI });
  const cases = [
    ["1e-9", 1e-9],
    ["5e+2+1", 501],
    ["2e", 2 * Math.E],
    ["100 - 10%", 90],
    ["50 + 100 - 10%", 135],
    ["10% of 200", 20],
    ["10 percent of 50", 5],
    ["3 squared", 9],
    ["2 cubed", 8],
    ["2 x 3", 6],
    ["12x12", 144],
  ];
  for (const [input, expected] of cases) {
    const value = evaluate(context.normalizeExpression(input));
    assert.ok(Math.abs(value - expected) < 1e-9, `${input}: ${value}`);
  }
  // This bare parser registers no functions, so compare the rewrite itself.
  assert.equal(context.normalizeExpression("square root of 49"), "sqrt(49)");
});

test("client retries failed runtime downloads and drives the active calculator", async () => {
  const source = await readFile(new URL("./card.js", import.meta.url), "utf8");
  assert.match(source, /parserLoad = null;/);
  assert.match(source, /graphEngineLoad = null;/);
  assert.doesNotMatch(source, /var root = document\.querySelector\(ROOT_SELECTOR\);/);
  assert.match(source, /active\.closest\(ROOT_SELECTOR\)/);
  assert.match(source, /lastInteractedRoot/);
});

test("equals key text contrasts with the accent in dark mode", async () => {
  const css = await readFile(new URL("./style.css", import.meta.url), "utf8");
  const rule = css.match(/\.calc-btn--equals \{[^}]+\}/)[0];
  assert.match(rule, /color: var\(--bg\);/);
});
