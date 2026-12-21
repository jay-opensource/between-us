"use strict";
// The masked values in the R codes must look evenly spread, even when every answer is 0.
// A masked value is the answer plus or minus HMAC masks; if the masks were weak, a 0 answer
// would show as small numbers or as repeated bytes.
const test = require("node:test");
const assert = require("node:assert/strict");
const { readChat } = require("../core.js");
const { makeGroup, start, playOut } = require("./test_group.js");

const GROUPS = 12;
const PEOPLE = ["ana", "ben", "cy", "dee", "eve"];
const LABELS = Array.from({ length: 20 }, (_, i) => `option${i}`);
// why chi-square over byte values: each 64-bit value gives 8 bytes, 256 possible byte values,
// 255 degrees of freedom. Wilson-Hilferty puts the point where a fair source fails about
// 1 time in a million (p = 1e-6) at 377.1; 380 is a little above it, so a false failure is
// rarer than one in a million. Real masks have p about 0.5, near 255
const THRESHOLD = 380;

async function maskedValuesOf(group) {
  const { codes } = await readChat(group.chat);
  const reveals = codes.filter((code) => code.kind === "R");
  return reveals.flatMap((code) => code.fields[0].split("-").map(BigInt));
}

async function collect() {
  const values = [];
  for (let i = 0; i < GROUPS; i++) {
    const group = makeGroup(PEOPLE, PEOPLE.map(() => "0"));
    await start(group, "rand", "P", { labels: LABELS });
    await playOut(group);
    values.push(...await maskedValuesOf(group));
  }
  return values;
}

function bytesOf(value) {
  return Array.from({ length: 8 }, (_, i) => Number((value >> BigInt(8 * i)) & 255n));
}

function chiSquare(values) {
  const counts = new Array(256).fill(0);
  for (const value of values) for (const byte of bytesOf(value)) counts[byte]++;
  const expected = (values.length * 8) / 256;
  return counts.reduce((sum, seen) => sum + (seen - expected) ** 2 / expected, 0);
}

test("masked values are evenly spread when every answer is 0", async () => {
  const values = await collect();
  assert.equal(values.length, GROUPS * PEOPLE.length * LABELS.length);
  assert.ok(values.length >= 1000);
  assert.equal(new Set(values).size, values.length, "a masked value repeated");
  const chi = chiSquare(values);
  assert.ok(chi < THRESHOLD, `chi-square ${chi.toFixed(1)} is not below ${THRESHOLD}`);
});

test("the chi-square check does refuse values that are not spread evenly", () => {
  const small = Array.from({ length: 1200 }, (_, i) => BigInt(i % 50));
  const half = Array.from({ length: 1200 }, (_, i) => BigInt(i) * 0x0101010101010101n % 128n);
  for (const values of [small, half]) assert.ok(chiSquare(values) > THRESHOLD);
});
