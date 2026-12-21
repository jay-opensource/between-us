"use strict";
// What a person sees on the page, checked through ui.js's exports. Results come from real
// groups played with core.js; the expected lines are written out by hand.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { advance } = require("../core.js");
const { memoryStore, makeGroup, start, turn, playOut } = require("./test_group.js");
const ui = require("../ui.js");

const HOSTILE = "<img src=x onerror=alert(1)>";

// A Storage with the browser's methods; removing a key shifts the later indexes, as it does there.
function fakeStorage(entries = []) {
  const map = new Map(entries);
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => void map.set(key, String(value)),
    removeItem: (key) => void map.delete(key),
    map,
  };
}

async function finished(job, options, answers) {
  const group = makeGroup(["ana", "ben", "cy", "dee", "eve"].slice(0, answers.length), answers);
  await start(group, "ui", job, options);
  return (await playOut(group)).get("ana").result;
}

test("the step line says the step and who it waits for", () => {
  const cases = [
    [{ n: 1, of: 3, waitingFor: [] }, null, "Step 1 of 3: waiting for keys"],
    [{ n: 1, of: 3, waitingFor: ["ana", "ben", "cy"] }, null, "Step 1 of 3: waiting for ana, ben, cy"],
    [{ n: 2, of: 3, waitingFor: ["ana", "ben"] }, null, "Step 2 of 3: waiting for ana, ben"],
    [{ n: 3, of: 3, waitingFor: ["cy"] }, null, "Step 3 of 3: waiting for cy"],
    [{ n: 3, of: 3, waitingFor: [] }, { fingerprint: "x" }, "Step 3 of 3: done"],
  ];
  for (const [step, result, line] of cases) assert.equal(ui.stepLine(step, result), line);
});

test("with no code to post, the page says whether to answer or to wait", async () => {
  const group = makeGroup(["ana", "ben", "cy"], [1, 2, 3]);
  await start(group, "todo", "T", { min: 0, max: 9 });
  const [ana, ben, cy] = group.people;
  assert.equal(ui.todoLine(await turn(group, ana), "ana"), "");
  await turn(group, ben);
  await turn(group, cy);
  const unready = await advance(group.chat, { ...ana, ready: false }, ana.store);
  const give = /^When the member list shows everyone in the group, give your answer, tick "The/;
  assert.match(ui.todoLine(unready, "ana"), give);
  await turn(group, ana);
  const committed = await advance(group.chat, ana, ana.store);
  assert.equal(committed.step.n, 2);
  assert.match(ui.todoLine(committed, "ana"), /^Wait for the others' codes/);
  const refused = await advance("", ana, ana.store);
  assert.equal(ui.todoLine(refused, "ana"), "");
});

test("a total shows the total and the average", async () => {
  const result = await finished("T", { min: 0, max: 100 }, [3, 4, 6]);
  assert.deepEqual(ui.resultLines(result), ["Total: 13", "Average: 4.33"]);
});

test("a poll shows the count for each option, the option shown as typed", async () => {
  const result = await finished("P", { labels: ["tea", "coffee", HOSTILE] }, [2, 0, 2, 2]);
  assert.deepEqual(ui.resultLines(result), ["tea: 1", "coffee: 0", `${HOSTILE}: 3`]);
});

test("bands show the count for each band and the median band", async () => {
  const result = await finished("B", { labels: ["low", "mid", "high"] }, [0, 1, 2, 2, 1]);
  const lines = ["low: 1", "mid: 2", "high: 2", "Median band: mid"];
  assert.deepEqual(ui.resultLines(result), lines);
  assert.match(result.fingerprint, /^[A-Za-z0-9+/]{10}$/);
});

test("a refusal is one line after the word Refused, its text kept as it is", async () => {
  const out = await advance("", { name: "ana" }, memoryStore());
  const text = "There is no start code in the chat; start a session or paste the chat.";
  assert.equal(ui.refusalLine(out.refusal), `Refused: ${text}`);
  assert.equal(ui.refusalLine({ code: "x", text: `${HOSTILE}.` }), `Refused: ${HOSTILE}.`);
});

test("the members line, and the note for groups of 3 or 4", () => {
  const note = "With fewer than 5 people, the total says more about each person.";
  assert.equal(ui.membersLine([]), "No keys in the chat yet.");
  assert.equal(ui.membersLine(["ana", "ben"]), "Members in the chat: ana, ben");
  const sizes = [[2, ""], [3, note], [4, note], [5, ""]];
  for (const [n, line] of sizes) assert.equal(ui.smallNote(Array(n).fill("x")), line, `${n}`);
});

test("the answer hint says the range of a total", () => {
  const hint = ui.rangeLine({ kind: "T", min: 5n, max: 90n });
  assert.equal(hint, "A whole number from 5 to 90, digits only.");
});

test("options are one per line; blank lines and spaces at the ends are dropped", () => {
  const typed = "  tea \r\n\ncoffee\n   \n<b>juice</b>\n";
  assert.deepEqual(ui.linesOf(typed), ["tea", "coffee", "<b>juice</b>"]);
});

test("a poll with no option chosen is caught before the commit; a total is left to core", () => {
  const poll = { kind: "P", labels: ["a", "b"] };
  assert.equal(ui.missingChoice(poll, "", true), true);
  assert.equal(ui.missingChoice(poll, "", false), false);
  assert.equal(ui.missingChoice(poll, "0", true), false);
  assert.equal(ui.missingChoice({ kind: "T", min: 0n, max: 9n }, "", true), false);
});

test("the store wraps localStorage: get, set, del and keys", () => {
  const storage = fakeStorage([["other", "1"]]);
  const store = ui.localStore(storage);
  store.set("bu:a", "x");
  assert.equal(store.get("bu:a"), "x");
  assert.equal(store.get("missing"), null);
  assert.deepEqual(store.keys(), ["other", "bu:a"]);
  store.del("bu:a");
  assert.deepEqual(store.keys(), ["other"]);
});

test("four people sharing one localStorage finish a total through the wrapper", async () => {
  const storage = fakeStorage();
  const group = makeGroup(["ana", "ben", "cy", "dee"], [1, 2, 3, 4], ui.localStore(storage));
  await start(group, "tabs", "T", { min: 0, max: 9 });
  for (const out of (await playOut(group)).values()) assert.equal(out.result.total, 10n);
});

test("forgetting deletes every bu: key and nothing else", () => {
  const ours = ["bu:a-1:ana:key", "bu:a-1:ben:r", "bu:", "bu:x:y:key", "bu:z"];
  const others = ["theme", "BU:caps", "xbu:a", "lang"];
  const storage = fakeStorage([...ours, ...others].sort().map((key) => [key, "v"]));
  assert.equal(ui.forgetAll(storage), ours.length);
  assert.deepEqual([...storage.map.keys()].sort(), others.sort());
  assert.equal(ui.forgetAll(storage), 0);
});

test("Forget everything needs a second press within 5 seconds", () => {
  assert.equal(ui.forgetPress(0, 1000), "arm");
  assert.equal(ui.forgetPress(6000, 1000), "forget");
  assert.equal(ui.forgetPress(6000, 6000), "forget");
  assert.equal(ui.forgetPress(6000, 6001), "arm");
});

test("the key check passes with X25519 and fails without it", async () => {
  assert.equal(await ui.canMakeKeys(globalThis.crypto.subtle), true);
  assert.equal(await ui.canMakeKeys(undefined), false);
  const rejects = { generateKey: () => Promise.reject(new Error("NotSupportedError")) };
  assert.equal(await ui.canMakeKeys(rejects), false);
  const throws = { generateKey: () => { throw new TypeError("no X25519"); } };
  assert.equal(await ui.canMakeKeys(throws), false);
});

// A document that records what is made and throws if any HTML is parsed.
function fakeDocument() {
  const made = [];
  const element = (tag) => {
    const node = { tagName: tag.toUpperCase(), childNodes: [], className: "", textContent: "" };
    const nodeOf = (item) => (typeof item === "string" ? { text: item } : item);
    node.append = (...items) => node.childNodes.push(...items.map(nodeOf));
    for (const sink of ["innerHTML", "outerHTML"]) {
      Object.defineProperty(node, sink, { set: () => assert.fail(`${sink} was set`) });
    }
    node.insertAdjacentHTML = () => assert.fail("insertAdjacentHTML was used");
    made.push(node);
    return node;
  };
  return { made, createElement: element, createTextNode: (text) => ({ text }) };
}

test("an option label and a refusal holding HTML go into the page as text", () => {
  const doc = fakeDocument();
  globalThis.document = doc;
  try {
    const item = ui.choiceOf(HOSTILE, 2);
    assert.deepEqual(item.childNodes.map((node) => node.text ?? node.tagName), ["INPUT", HOSTILE]);
    assert.equal(item.childNodes[0].value, "2");
    const line = ui.textElement("p", ui.refusalLine({ code: "x", text: HOSTILE }));
    assert.equal(line.textContent, `Refused: ${HOSTILE}`);
    assert.deepEqual(doc.made.map((node) => node.tagName), ["INPUT", "LABEL", "P"]);
  } finally {
    delete globalThis.document;
  }
});

test("ui.js has no way to put HTML into the page", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "ui.js"), "utf8");
  const sinks = /innerHTML|outerHTML|insertAdjacentHTML|document\.write|DOMParser|srcdoc|eval\(/;
  assert.doesNotMatch(source, sinks);
  assert.doesNotMatch(source, /createContextualFragment|new Function|\balert\(|confirm\(|prompt\(/);
});
