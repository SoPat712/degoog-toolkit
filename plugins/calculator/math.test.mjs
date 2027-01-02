import assert from "node:assert/strict";
import test from "node:test";

import { splitGraphExpressions } from "./graph-engine.mjs";
import { analyze, finishedPart, formatResult, formulasOf, isIncomplete } from "./math.client.js";
import { parseSum } from "./parser.client.js";

const answer = (sum, angle) => analyze(sum, angle).valueAt();

test("typed sums are worked out", () => {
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
    ["square root of 49", 7],
    ["2(3+4)", 14],
    ["-2^2", -4],
    ["2^3^2", 512],
    ["5!", 120],
    ["max(2, 3)^2", 9],
  ];
  for (const [sum, expected] of cases) assert.ok(Math.abs(answer(sum) - expected) < 1e-9, `${sum}: ${answer(sum)}`);
  assert.equal(formatResult(answer("sin(90)", "deg")), "1");
  for (const sum of ["2Ans", "2 ans", "2ANS"]) assert.equal(analyze(sum).valueAt(undefined, 5), 10, sum);
  for (const sum of ["X^2", "x^2", "max(X, 2)^2"]) assert.equal(analyze(sum).valueAt(3), 9, sum);
  assert.equal(formatResult(answer("sin(90)", "rad")), "0.8939966636");
});

test("names and signs that are no maths are refused", () => {
  for (const text of ["constructor(1)", "prototype(1)", "__proto__(1)", "x.constructor", "x[0]", "x=1", "[1,2]", "'1'", "max.constructor(1)"]) {
    assert.throws(() => answer(text), text);
    assert.throws(() => parseSum(text, { max: Math.max }).evaluate({ x: 1 }), text);
  }
});

test("a sum that isn't finished yet gives what it can", () => {
  for (const text of ["2+", "sqrt(", "(2+3", "2*sin"]) assert.equal(isIncomplete(text), true, text);
  for (const text of ["2+2", "2)", "hello", "sin(x)"]) assert.equal(isIncomplete(text), false, text);
  assert.equal(finishedPart("2+3*"), "2+3");
  assert.equal(finishedPart("12/sqrt("), "12");
});

test("formulas are split the same way as in the old version", () => {
  for (const text of ["graph y=sin(x); f2(x)=x^2; 4", "max(x, 2); x; x^2; x^3; x^4", "plot x", "graph: x\n-x", ""]) {
    assert.deepEqual(formulasOf(text), splitGraphExpressions(text), text);
  }
});
