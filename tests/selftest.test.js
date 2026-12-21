"use strict";
// Runs tests/selftest.test.html in headless Chrome or Edge and asserts its verdict is "ok".
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { findBrowser, dumpDom, SKIP } = require("./test_chrome.js");

const skip = findBrowser() ? false : SKIP;
const PAGE = path.join(__dirname, "selftest.test.html");

test("the self-test page shows the verdict ok in a real browser", { skip }, async () => {
  const dom = await dumpDom(PAGE, 15000);
  const verdict = /<span id="verdict">([^<]*)<\/span>/.exec(dom)?.[1];
  const lines = [...dom.matchAll(/<li class="(ok|failed)">([^<]*)<\/li>/g)].map((m) => m[2]);
  assert.equal(verdict, "ok", lines.join("\n"));
  assert.equal(lines.length, 5);
  assert.ok(lines.every((line) => line.startsWith("ok: ")), lines.join("\n"));
});
