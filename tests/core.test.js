"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

test("core.js loads in Node and exports an object", () => {
  assert.equal(typeof require("../core.js"), "object");
});

test("index.html loads only classic scripts and every file it names exists", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const tags = html.match(/<(script|link)\b[^>]*>/g) || [];
  assert.ok(tags.some((t) => t.startsWith("<script")), "no script tag found");
  for (const tag of tags) {
    assert.doesNotMatch(tag, /type\s*=\s*["']?module/i, tag);
    const ref = /\b(?:src|href)\s*=\s*["']([^"']+)["']/.exec(tag);
    if (ref) assert.ok(fs.existsSync(path.join(root, ref[1])), `missing file: ${ref[1]}`);
  }
});
