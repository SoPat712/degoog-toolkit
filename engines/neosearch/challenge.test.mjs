import assert from "node:assert/strict";
import test from "node:test";
import { solveChallenge } from "./challenge.js";

const id = "237B2BA649C9E441558E8E81D162BA7E288C7FCB52A35C47DF3C4C67EC19F835";
const wrap = (valueExpr, prefix, expected, proofId = id) => `const value = JSON.stringify((${valueExpr}));
const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('${prefix}:' + value));
export default { id: '${proofId}', answer: Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase() };`;

const samples = [
  {
    source: wrap(
      "[17, 3, 29, 11, 5].reduce((total, value, index) => Math.imul(total ^ value, index + 3), 7) >>> 0",
      "B5737D192D7CBB0B57B260FA36B2ED25",
      "919F7F865A39CB730926C960092693E520EB13099CB8B0D0F2B69F183B9CB720",
    ),
    answer: "919F7F865A39CB730926C960092693E520EB13099CB8B0D0F2B69F183B9CB720",
  },
  {
    source: wrap(
      "Array.from({ length: 8 }, (_, index) => ((value) => () => value * 7 + 3)(index)()).join('/')",
      "E5F1712862DA7F056AF66FAA1BCD0BB0",
      "0DAA21F614FBE933F56557EA32C35407A56C17386741EE3F13F470B24BF0BE7D",
    ),
    answer: "0DAA21F614FBE933F56557EA32C35407A56C17386741EE3F13F470B24BF0BE7D",
  },
];

const moreSamples = [
  [
    "Array.from('NeoSearch').reverse().map((letter, index) => letter.charCodeAt(0) ^ index)",
    "E13A1EA643DBCE5E025543C2A18D3EDA",
    "D15E300C45756CA2BB8AA3A317FB0EB13710F79A7DA050B12571D71A79ACE7F1",
    "F2571AEFDD40F0F65A3ED6ED1B674E6A0E088E6BE2FBEA46A65E2A147AFF3E0A",
  ],
  [
    "(() => { const bytes = new Uint8Array(8); const view = new DataView(bytes.buffer); view.setUint32(0, 0x1234abcd, true); view.setUint32(4, 0x76543210); return [...bytes]; })()",
    "821A8E2C6B6D17B82B3FCA71EDCC619E",
    "6798A3EF674C61F6D4606F1454A57DEE2B8E0279976721E3400CF04554740C34",
    "40A73A082658FAA596E3ADEC300B5CB4B99B10ED8A7B083A5DD53FF0ED84972A",
  ],
  [
    "'search-42-token-17'.replace(/([a-z]+)-(\\d+)/g, (_, word, number) => word.toUpperCase() + (Number(number) + 5))",
    "820B5A5110B4E64E7F0E6D62A8ED3C79",
    "C0C7F9A9D3D0BCD25CAFDCC967BCEC6C843AFC19F6BD1BBBCC8B5241DB1BD297",
    "43FA83AE1E00BEEC8ABCFC40F5C7C188CA637B5406758926D04C1C329269FB74",
  ],
  [
    "Array.from(new Set('javascript-challenge')).sort().join('')",
    "577FFC4E86ADD49A3EF3D914E36B3A4B",
    "5C8838EF160C8CE3A408E681560969F8DCEACF64664C4EA401ABE90AEEB6F76C",
    "40F19C96C763B6D1C34EC2A35198A1D303FA589345EBB96B9B9D718EBBEAF995",
  ],
];

test("solves the challenge expression shapes NeoSearch has used", () => {
  for (const sample of samples) {
    assert.deepEqual(solveChallenge(sample.source), { id, answer: sample.answer });
  }
  for (const [expr, prefix, proofId, answer] of moreSamples) {
    assert.deepEqual(solveChallenge(wrap(expr, prefix, answer, proofId)), { id: proofId, answer });
  }
});

test("accepts a literal proof object without computed code", () => {
  const proofId = "a".repeat(64), answer = "b".repeat(64);
  assert.deepEqual(solveChallenge(`export default { id: '${proofId}', answer: '${answer}' };`), { id: proofId, answer });
});

for (const [name, source] of [
  ["process access", `export default { id: '${"a".repeat(64)}', answer: (() => { process.exit(1); return '${"b".repeat(64)}'; })() };`],
  ["require", `const fs = require('node:fs'); export default { id: '${"a".repeat(64)}', answer: '${"b".repeat(64)}' };`],
  ["module import", `import('node:fs'); export default { id: '${"a".repeat(64)}', answer: '${"b".repeat(64)}' };`],
  ["fetch", `export default { id: '${"a".repeat(64)}', answer: (() => { fetch('https://example.test'); return '${"b".repeat(64)}'; })() };`],
  ["constructor escape", `const p = ({}).constructor.constructor('return process')(); export default { id: '${"a".repeat(64)}', answer: '${"b".repeat(64)}' };`],
  ["this escape", `export default { id: 'this.constructor.constructor("return process")()', answer: '${"b".repeat(64)}' };`],
  ["globalThis", `globalThis.process.exit(1); export default { id: '${"a".repeat(64)}', answer: '${"b".repeat(64)}' };`],
  ["infinite loop", `while (true) {} export default { id: '${"a".repeat(64)}', answer: '${"b".repeat(64)}' };`],
  ["oversized source", `export default { id: '${"a".repeat(64)}', answer: '${"b".repeat(64)}' };` + " ".repeat(20_000)],
  ["invalid regex", `const x = /(a+)+$/.test('aaaa'); export default { id: '${"a".repeat(64)}', answer: '${"b".repeat(64)}' };`],
]) {
  test(`rejects ${name} without touching the host`, () => {
    const before = process.exitCode;
    assert.throws(() => solveChallenge(source));
    assert.equal(process.exitCode, before);
  });
}
