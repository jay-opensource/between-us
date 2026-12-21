"use strict";
// Checks the code rules on every script in the root: lines of 100 characters or less, functions
// of 20 lines or less, 4 parameters at most, nesting 3 deep at most, and no top-level name in two
// scripts. The checker is proved on fixture strings first, then run on the real files.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const MAX = { line: 100, fnLines: 20, params: 4, depth: 3 };

function skipQuoted(s, i) {
  for (let k = i + 1; k < s.length; k++) {
    if (s[k] === "\\") k++;
    else if (s[k] === s[i] || s[k] === "\n") return k + 1;
  }
  return s.length;
}

function skipTemplate(s, i) {
  let depth = 0;
  while (i < s.length) {
    if (s[i] === "\\") i += 2;
    else if (depth === 0 && s[i] === "`") return i + 1;
    else if (depth > 0 && s[i] === "`") i = skipTemplate(s, i + 1);
    else if (s[i] === "$" && s[i + 1] === "{") { depth++; i += 2; }
    else if (depth > 0 && s[i] === "{") { depth++; i++; }
    else if (depth > 0 && s[i] === "}") { depth--; i++; }
    else i++;
  }
  return i;
}

function skipRegex(s, i) {
  let inClass = false;
  for (let k = i + 1; k < s.length && s[k] !== "\n"; k++) {
    if (s[k] === "\\") k++;
    else if (s[k] === "[") inClass = true;
    else if (s[k] === "]") inClass = false;
    else if (s[k] === "/" && !inClass) return k + 1;
  }
  return i + 1;
}

// Same text with comments, strings, templates and regexes turned into spaces; newlines stay.
function clean(s) {
  const out = s.split("");
  let prev = "";
  for (let i = 0; i < s.length; ) {
    let end = i + 1;
    const two = s.slice(i, i + 2);
    if (two === "//") end = s.indexOf("\n", i) < 0 ? s.length : s.indexOf("\n", i);
    else if (two === "/*") end = s.indexOf("*/", i + 2) < 0 ? s.length : s.indexOf("*/", i + 2) + 2;
    else if (s[i] === '"' || s[i] === "'") end = skipQuoted(s, i);
    else if (s[i] === "`") end = skipTemplate(s, i + 1);
    else if (s[i] === "/" && (prev === "" || "(,=:[!&|?{};+-*%<>~^".includes(prev))) {
      end = skipRegex(s, i);
    }
    if (end > i + 1) {
      for (let k = i; k < end; k++) if (out[k] !== "\n") out[k] = " ";
      if (two !== "//" && two !== "/*") prev = "x";
    } else if (!/\s/.test(s[i])) prev = s[i];
    i = end;
  }
  return out.join("");
}

function openParenBefore(code, close) {
  let depth = 0;
  for (let k = close; k >= 0; k--) {
    if (code[k] === ")") depth++;
    else if (code[k] === "(" && --depth === 0) return k;
  }
  return -1;
}

function countParams(text) {
  let depth = 0;
  let count = 0;
  let any = false;
  for (const c of text) {
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    if (depth === 0 && c === ",") { count++; any = false; }
    else if (/\S/.test(c)) any = true;
  }
  return count + (any ? 1 : 0);
}

// If the "{" after `head` opens a function body: { at: where its head starts, params: count }.
function functionHead(head) {
  const arrow = head.endsWith("=>");
  const rest = arrow ? head.slice(0, -2).trimEnd() : head;
  if (rest.endsWith(")")) {
    const open = openParenBefore(rest, rest.length - 1);
    const named = /\bfunction\s*\*?\s*[\w$]*$/.test(rest.slice(0, open).trimEnd());
    if (!arrow && !named) return null;
    return { at: open, params: countParams(rest.slice(open + 1, -1)) };
  }
  const single = arrow && /[\w$]+$/.exec(rest);
  return single ? { at: single.index, params: 1 } : null;
}

function analyse(src) {
  const problems = [];
  src.split("\n").forEach((l, k) => {
    if (l.length > MAX.line) problems.push(`line ${k + 1}: ${l.length} characters`);
  });
  const code = clean(src);
  const lineAt = (pos) => code.slice(0, pos).split("\n").length;
  const stack = [];
  for (let i = 0; i < code.length; i++) {
    if (code[i] === "{") {
      const fn = functionHead(code.slice(0, i).trimEnd());
      const top = stack[stack.length - 1];
      const depth = fn || !top ? 0 : top.depth + 1;
      const line = fn ? lineAt(fn.at) : lineAt(i);
      if (fn && fn.params > MAX.params) problems.push(`line ${line}: ${fn.params} parameters`);
      if (depth > MAX.depth) problems.push(`line ${lineAt(i)}: nesting ${depth} deep`);
      stack.push({ fn: Boolean(fn), line, depth });
    } else if (code[i] === "}") {
      const block = stack.pop();
      const length = lineAt(i) - block.line + 1;
      if (block.fn && length > MAX.fnLines) problems.push(`line ${block.line}: ${length} lines`);
    }
  }
  return problems;
}

const body = (n) => "  x();\n".repeat(n);
const fnOf = (lines) => `function f() {\n${body(lines - 2)}}\n`;
const nested = (levels, inner) => {
  const open = "if (a) {\n".repeat(levels);
  return `function f() {\n${open}${inner}\n${"}\n".repeat(levels)}}\n`;
};

const fixtures = [
  ["20-line function passes", fnOf(20), 0],
  ["21-line function fails", fnOf(21), 1],
  ["20-line async function passes", "async " + fnOf(20), 0],
  ["21-line async function fails", "async " + fnOf(21), 1],
  ["20-line arrow passes", `const f = (a) => {\n${body(18)}};\n`, 0],
  ["21-line arrow fails", `const f = (a) => {\n${body(19)}};\n`, 1],
  ["21-line single-name arrow fails", `const f = a => {\n${body(19)}};\n`, 1],
  ["4 parameters pass", "function f(a, b, c, d) {\n}\n", 0],
  ["5 parameters fail", "function f(a, b, c, d, e) {\n}\n", 1],
  ["5 arrow parameters fail", "const f = (a, b, c, d, e) => {\n};\n", 1],
  ["a default value with a comma is one parameter", "function f(a = g(1, 2), b) {\n}\n", 0],
  ["depth 3 passes", nested(3, "x();"), 0],
  ["depth 4 fails", nested(4, "x();"), 1],
  ["a callback starts again at depth 0", nested(3, "g(() => {\n if (b) {\n x();\n }\n});"), 0],
  ["an if with a call in its test is not a function", "if (g(a, b, c, d, e)) {\n}\n", 0],
  ["a { in a string is not counted", nested(3, 'x = "{";'), 0],
  ["a { in a comment is not counted", nested(3, "// {\n/* { */"), 0],
  ["a { in a template and in ${} is not counted", nested(3, "x = `{ ${\"{\"} {`;"), 0],
  ["a { in a regex is not counted", nested(3, "x = /{/.test(y);"), 0],
  ["a } in a string does not close a function", fnOf(21).replace("x();", 'x("}");'), 1],
  ["a line of 100 characters passes", "x = '" + "a".repeat(93) + "';\n", 0],
  ["a line of 101 characters fails", "x = '" + "a".repeat(94) + "';\n", 1],
];

for (const [name, src, expected] of fixtures) {
  test(`checker: ${name}`, () => {
    assert.equal(analyse(src).length, expected, analyse(src).join("; "));
  });
}

const root = path.join(__dirname, "..");
const scripts = fs.readdirSync(root).filter((file) => file.endsWith(".js"));
const sourceOf = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("the rules are checked on every script in the root, core.js and ui.js among them", () => {
  assert.ok(scripts.includes("core.js") && scripts.includes("ui.js"), scripts.join(", "));
});

for (const file of scripts) {
  test(`${file} follows the code rules`, () => {
    assert.deepEqual(analyse(sourceOf(file)), []);
  });
}

// why: the page loads its scripts as classic scripts, which share one global scope, so a name
// declared at the top of two files is an error (const) or silently replaces the first (function)
const TOP = /^(?:async\s+)?(?:const|let|var|class|function\*?)\s+([\w$]+)/gm;
const topNames = (src) => [...clean(src).matchAll(TOP)].map((match) => match[1]);

test("checker: top-level names are found, and not in strings or comments", () => {
  const src = "const a = 1;\nasync function b() {\n  const inner = 2;\n}\n// const c\nlet d;\n";
  assert.deepEqual(topNames(src), ["a", "b", "d"]);
});

test("no two scripts in the root declare the same top-level name", () => {
  const seen = new Map();
  for (const file of scripts) {
    for (const name of topNames(sourceOf(file))) {
      assert.ok(!seen.has(name), `${name} is declared in ${seen.get(name)} and ${file}`);
      seen.set(name, file);
    }
  }
});
