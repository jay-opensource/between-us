"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { toB64, fromB64, hashOf, compareNames } = require("../core.js");

const sha = (text) => createHash("sha256").update(text, "utf8").digest();
const bytes = (n, seed) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + seed * 101) % 256);

test("base64 without padding matches Node's encoder and decodes back, for 0 to 40 bytes", () => {
  for (let n = 0; n <= 40; n++) {
    const data = bytes(n, n);
    const expected = Buffer.from(data).toString("base64").replace(/=+$/, "");
    assert.equal(toB64(data), expected);
    assert.deepEqual(fromB64(expected), data);
  }
  assert.equal(toB64(new Uint8Array([251, 255]).buffer), "+/8");
});

test("base64 refuses bad characters, bad lengths, padding and unused bits that are not zero", () => {
  const bad = ["a", "abcde", "ab=", "ab==", "a b", "ab!c", "ab-c", "ab_c", "AB", "AAB", "Zm9vYh"];
  for (const text of bad) assert.equal(fromB64(text), null, text);
  for (const text of ["", "AA", "AAE", "AAAA", "Zm9vYg"]) assert.notEqual(fromB64(text), null, text);
});

test("hashOf is SHA-256 over the UTF-8 bytes of the JSON array", async () => {
  const hex = async (fields) => Buffer.from(await hashOf(fields)).toString("hex");
  assert.equal(await hex(["1", "12"]), sha('["1","12"]').toString("hex"));
  assert.equal(await hex(["गौरव", "a\"b"]), sha('["गौरव","a\\"b"]').toString("hex"));
  assert.notEqual(await hex(["1", "12"]), await hex(["11", "2"]));
});

test("names compare in UTF-8 byte order, not in JS string order", () => {
  const bmp = "\uFF41";
  const astral = "\u{10400}";
  assert.equal(bmp < astral, false);
  assert.ok(compareNames(bmp, astral) < 0);
  assert.ok(compareNames(astral, bmp) > 0);
  assert.equal(compareNames("ana", "ana"), 0);
  const names = ["ben", astral, "ana", "José", bmp, "गौरव", "an", "தமிழ்", "Ana"];
  const byBytes = [...names].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  assert.deepEqual([...names].sort(compareNames), byBytes);
});
