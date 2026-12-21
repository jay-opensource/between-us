"use strict";
// What a person sees on the page, checked through ui.js's exports. Results come from real
// groups played with core.js; the expected lines are written out by hand.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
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

test("the step line says what each step waits for", () => {
  const who = ["ana", "ben", "cy"];
  const cases = [
    [{ n: 1, of: 3, waitingFor: [] }, null, "Step 1 of 3: no keys yet"],
    [{ n: 1, of: 3, waitingFor: who }, null, "Step 1 of 3: keys so far from ana, ben, cy"],
    [{ n: 2, of: 3, waitingFor: ["ana", "ben"] }, null, "Step 2 of 3: waiting for commits from ana, ben"],
    [{ n: 3, of: 3, waitingFor: ["cy"] }, null, "Step 3 of 3: waiting for reveals from cy"],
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
  const others = ["theme", "BU:caps", "xbu:a", "lang", "bux", "budget", "bu"];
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

test("ui.js and demo.js have no way to put HTML into the page", () => {
  const sinks = /innerHTML|outerHTML|insertAdjacentHTML|document\.write|DOMParser|srcdoc|eval\(/;
  for (const file of ["ui.js", "demo.js"]) {
    const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    assert.doesNotMatch(source, /setHTMLUnsafe|parseHTMLUnsafe|createContextualFragment/, file);
    assert.doesNotMatch(source, sinks, file);
    assert.doesNotMatch(source, /new Function|\balert\(|confirm\(|prompt\(/, file);
  }
});

const SHOWN = { chat: "c1", name: "ana" };

test("ready is true only when the tick is on and the chat and name are the ones shown", () => {
  const ready = (tick, chat, name, shown) => ui.tickView(tick, chat, name, shown).checked;
  assert.equal(ready(true, "c1", "ana", SHOWN), true);
  assert.equal(ready(false, "c1", "ana", SHOWN), false);
  assert.equal(ready(true, "c2", "ana", SHOWN), false);
  assert.equal(ready(true, "c1", "ana2", SHOWN), false);
  assert.equal(ready(true, "c1", "ana", null), false);
});

test("the tick is disabled, with a line to press Next, until the list was shown for this chat", () => {
  const need = "Press Next to see the member list for this chat.";
  assert.deepEqual(ui.tickView(true, "c1", "ana", null), { checked: false, disabled: true, hint: need });
  assert.equal(ui.tickView(false, "c2", "ana", SHOWN).disabled, true);
  const ok = ui.tickView(false, "c1", "ana", SHOWN);
  assert.equal(ok.disabled, false);
  assert.match(ok.hint, /^Tick it after each paste and Next/);
});

test("the me object takes ready from the tick and leave from the press", () => {
  const base = { name: "ana", answer: "5", tick: true, chat: "c1", shown: SHOWN, leave: false };
  assert.deepEqual(ui.meOf(base), { name: "ana", answer: "5", ready: true, leave: false });
  assert.equal(ui.meOf({ ...base, tick: false }).ready, false);
  assert.equal(ui.meOf({ ...base, chat: "c2" }).ready, false);
  assert.deepEqual(ui.meOf({ ...base, leave: true }), { name: "ana", answer: "5", ready: false, leave: true });
});

test("the line after Leave says so unless it was refused", () => {
  const left = "You left this session.";
  assert.equal(ui.leaveLine(true, { notes: [], step: null }), left);
  assert.equal(ui.leaveLine(true, { refusal: { text: "x" } }), "");
  assert.equal(ui.leaveLine(false, { notes: [] }), "");
});

test("at most 20 notes are shown, then one line with the rest", () => {
  const notes = Array.from({ length: 30000 }, (_, i) => `note ${i}`);
  const shown = ui.capNotes(notes);
  assert.equal(shown.length, 21);
  assert.deepEqual(shown.slice(19), ["note 19", "…and 29980 more notes."]);
  assert.equal(ui.capNotes(notes.slice(0, 20)).length, 20);
  assert.deepEqual(ui.capNotes(notes.slice(0, 21)).slice(20), ["…and 1 more notes."]);
});

// ui.js run as a browser would, in a vm with a fake document: advance is a stub that records
// what the page sends it, so the page's own wiring is tested, not only its pure parts.
function fakeNode() {
  const node = { value: "", checked: false, hidden: false, disabled: false, textContent: "" };
  const found = {};
  const heard = {};
  Object.assign(node, { heard, dataset: {}, children: [] });
  node.addEventListener = (type, fn) => (heard[type] ??= []).push(fn);
  node.replaceChildren = (...items) => void (node.children = items);
  node.append = (...items) => node.children.push(...items);
  node.querySelector = (selector) => (found[selector] ??= fakeNode());
  node.attributes = {};
  node.setAttribute = (key, value) => void (node.attributes[key] = value);
  node.removeAttribute = (key) => void delete node.attributes[key];
  node.focus = () => void (node.focused = true);
  // the spread makes the object in this realm, so deepEqual can compare it
  node.scrollIntoView = (how) => void (node.scrolled = { ...how });
  return node;
}

async function loadPage(reply, made = () => ({}), still = false) {
  const nodes = new Map();
  const body = fakeNode();
  const byId = (id) => nodes.get(id) ?? nodes.set(id, fakeNode()).get(id);
  const document = { body, getElementById: byId, createElement: fakeNode, querySelector: () => null };
  const calls = [];
  const advance = async (chat, me) => (calls.push({ chat, me }), reply(chat, me));
  const localStorage = fakeStorage();
  localStorage.clear = () => localStorage.map.clear();
  const context = { document, localStorage, navigator: {}, crypto: globalThis.crypto, advance };
  Object.assign(context, { startCode: async () => made(), setTimeout, clearTimeout, Date });
  context.matchMedia = (query) => ({ matches: still && query.includes("reduce") });
  vm.runInContext("", vm.createContext(context));
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "ui.js"), "utf8"), context);
  while (body.dataset.ready !== "yes") await new Promise((done) => setImmediate(done));
  const press = (id) => nodes.get(id).heard.click[0]();
  const type = (id, value) => {
    byId(id).value = value;
    for (const fn of byId(id).heard.input ?? []) fn();
  };
  return { byId, press, type, calls, localStorage, node: byId };
}

const listReply = () => ({ step: { n: 1, of: 3, waitingFor: ["ana"] }, members: ["ana", "ben"],
  notes: [], job: { kind: "T", min: 0n, max: 9n }, next: null, result: null, refusal: null });

test("the page sends ready only for the chat and name whose list it showed", async () => {
  const page = await loadPage(listReply);
  page.type("chat", "c1");
  page.type("name", "ana");
  page.byId("ready").checked = true;
  await page.press("next");
  assert.equal(page.calls[0].me.ready, false, "no list was shown yet");
  assert.equal(page.byId("ready").disabled, false);
  page.byId("ready").checked = true;
  await page.press("next");
  assert.equal(page.calls[1].me.ready, true);
  page.byId("ready").checked = false;
  await page.press("next");
  assert.equal(page.calls[2].me.ready, false, "the tick was off");
  page.byId("ready").checked = true;
  page.byId("chat").value = "c2";
  await page.press("next");
  assert.equal(page.calls[3].me.ready, false, "the chat changed without an input event");
  assert.equal(page.byId("ready").checked, false, "a tick that did not count is cleared");
});

test("a refused Next does not count as showing the member list", async () => {
  const page = await loadPage(() => ({ refusal: { code: "no-start", text: "no" }, notes: [] }));
  page.type("chat", "c1");
  page.type("name", "ana");
  await page.press("next");
  assert.equal(page.byId("ready").disabled, true);
  assert.match(page.byId("tick-hint").textContent, /^Press Next to see the member list/);
});

test("pasting a new chat or typing another name unticks and disables the tick", async () => {
  for (const id of ["chat", "name"]) {
    const page = await loadPage(listReply);
    page.type("chat", "c1");
    page.type("name", "ana");
    await page.press("next");
    page.byId("ready").checked = true;
    page.type(id, "other");
    assert.equal(page.byId("ready").checked, false, id);
    assert.equal(page.byId("ready").disabled, true, id);
    assert.match(page.byId("tick-hint").textContent, /^Press Next to see the member list/);
  }
});

test("Leave sends leave true and ready false even with the tick on", async () => {
  const page = await loadPage(listReply);
  page.type("chat", "c1");
  page.type("name", "ana");
  await page.press("next");
  page.byId("ready").checked = true;
  await page.press("leave");
  assert.equal(page.calls[1].me.leave, true);
  assert.equal(page.calls[1].me.ready, false);
  assert.equal(page.calls[0].me.leave, false);
  assert.equal(page.byId("ready").checked, false, "the new session's list is ticked on its own");
});

test("after Leave with no new session the page says so and clears the old code and result", async () => {
  const left = { step: null, members: [], notes: ["You left this session."], next: null,
    result: null };
  const again = await loadPage(() => left);
  again.byId("answer-part").hidden = false;
  again.byId("next-code").hidden = false;
  again.byId("result").hidden = false;
  await again.press("leave");
  assert.equal(again.byId("todo").textContent, "You left this session.");
  assert.equal(again.byId("next-code").hidden, true);
  assert.equal(again.byId("result").hidden, true);
  assert.equal(again.byId("answer-part").hidden, true);
  assert.equal(again.byId("step").hidden, true);
});

test("Leave and its hint show only while advance returns a session", async () => {
  const replies = [listReply(), { refusal: { code: "bad-name", text: "no" }, notes: [] },
    { ...listReply(), job: null }, { notes: [], step: null, job: null }];
  const page = await loadPage(() => replies.shift());
  for (const shown of [true, false, true, false]) {
    await page.press("next");
    assert.equal(page.byId("leave").hidden, !shown);
    assert.equal(page.byId("leave-hint").hidden, !shown);
  }
});

test("an old refusal goes once a new press succeeds", async () => {
  const replies = [{ refusal: { code: "no-start", text: "no start" }, notes: [] }, listReply()];
  const bad = { refusal: { code: "x", text: "bad" } };
  const starts = [bad, { next: "BU1.code" }, bad];
  const page = await loadPage(() => replies.shift(), () => starts.shift());
  await page.press("next");
  assert.equal(page.byId("refusal").textContent, "Refused: no start");
  await page.press("make");
  assert.equal(page.byId("refusal").hidden, false, "a refused Make leaves it");
  await page.press("make");
  assert.equal(page.byId("refusal").hidden, true);
  assert.equal(page.byId("outcome").hidden, true, "the outcome held only the refusal");
  await page.press("make");
  assert.equal(page.byId("start-refusal").hidden, false);
  await page.press("next");
  assert.equal(page.byId("start-refusal").hidden, true);
});

test("a refusal about a field goes to that field; any other stays by the button", () => {
  const next = { make: false, total: true };
  const make = { make: true, total: true };
  const cases = [["bad-name", next, "name"], ["bad-name", make, "name"], ["bad-word", make, "word"],
    ["bad-start", make, "range"], ["too-big", make, "range"],
    ["bad-start", { make: true, total: false }, "options"], ["bad-answer", next, "answer"],
    ["bad-answer", { make: false, total: false }, "choices"], ["bad-start", next, ""],
    ["bad-word", next, ""], ["bad-answer", make, ""], ["no-start", next, ""], ["lost", next, ""]];
  for (const [code, where, field] of cases) assert.equal(ui.fieldFor(code, where), field, code);
});

test("a name refusal shows by Your name, marks it and moves focus there until it is retyped",
  async () => {
    const text = "A name is 1 to 20 letters.";
    const page = await loadPage(() => ({ refusal: { code: "bad-name", text }, notes: [] }));
    await page.press("next");
    assert.equal(page.byId("name-error").textContent, text);
    assert.equal(page.byId("name").attributes["aria-invalid"], "true");
    assert.equal(page.byId("name").focused, true);
    assert.equal(page.byId("refusal").hidden, true);
    assert.equal(page.byId("outcome").hidden, true, "nothing else to show there");
    page.type("name", "ana");
    assert.equal(page.byId("name-error").hidden, true);
    assert.equal(page.byId("name").attributes["aria-invalid"], undefined);
  });

test("a refused start range shows by the range and marks both ends", async () => {
  const text = "The minimum is bigger than the maximum.";
  const page = await loadPage(listReply, () => ({ refusal: { code: "bad-start", text } }));
  page.byId("job").value = "T";
  await page.press("make");
  assert.equal(page.byId("range-error").textContent, text);
  for (const id of ["min", "max"]) assert.equal(page.byId(id).attributes["aria-invalid"], "true");
  assert.equal(page.byId("min").focused, true);
  assert.equal(page.byId("start-refusal").hidden, true);
  page.type("max", "9");
  assert.equal(page.byId("range-error").hidden, true);
  assert.equal(page.byId("min").attributes["aria-invalid"], undefined);
});

test("while Next reads the chat the page says so, and Next waits", async () => {
  let seen = null;
  const page = await loadPage(() => {
    seen = { line: page.byId("reading").textContent, next: page.byId("next").disabled };
    return listReply();
  });
  await page.press("next");
  assert.deepEqual(seen, { line: "Reading the chat…", next: true });
  assert.equal(page.byId("reading").hidden, true);
  assert.equal(page.byId("next").disabled, false);
});

test("a refused Leave does not say the person left", async () => {
  const refused = () => ({ refusal: { code: "x", text: "no" }, notes: [], step: null });
  const page = await loadPage(refused);
  await page.press("leave");
  assert.equal(page.byId("todo").textContent, "");
  assert.equal(page.byId("refusal").textContent, "Refused: no");
});

test("a huge pile of notes shows 20 and one line with the rest", async () => {
  const notes = Array.from({ length: 30000 }, (_, i) => `n${i}`);
  const page = await loadPage(() => ({ ...listReply(), notes }));
  await page.press("next");
  const lines = page.byId("notes").children.map((node) => node.textContent);
  assert.equal(lines.length, 21);
  assert.equal(lines[20], "…and 29980 more notes.");
});

test("Forget needs two presses, deletes only bu: keys and hides what it deleted", async () => {
  const page = await loadPage(listReply);
  const keep = ["theme", "lang"];
  for (const key of ["bu:a:ana:key", "bu:a:ana:r", ...keep]) page.localStorage.setItem(key, "v");
  await page.press("next");
  page.byId("outcome").hidden = false;
  page.press("forget");
  assert.equal(page.byId("forget").textContent, "Press again to forget every saved key and answer in this browser");
  assert.equal(page.localStorage.length, 4, "the first press deletes nothing");
  page.press("forget");
  assert.deepEqual([...page.localStorage.map.keys()].sort(), keep.sort());
  assert.equal(page.byId("forget").textContent, "Forget everything");
  assert.equal(page.byId("forgotten").textContent, "Deleted 2 saved items from this browser.");
  assert.equal(page.byId("outcome").hidden, true);
  assert.equal(page.byId("answer-part").hidden, true);
});

test("Forget and Leave clear the typed answer, the tick and the chosen option", async () => {
  const total = await loadPage(listReply);
  total.type("chat", "c1");
  total.type("name", "ana");
  await total.press("next");
  total.type("answer", "88888");
  total.byId("ready").checked = true;
  total.press("forget");
  total.press("forget");
  assert.equal(total.byId("answer").value, "", "Forget clears the number");
  assert.equal(total.byId("ready").checked, false, "Forget clears the tick");
  total.type("chat", "c2");
  await total.press("next");
  assert.equal(total.byId("answer").value, "", "the next question starts empty");
  assert.equal(total.calls.at(-1).me.answer, "", "and Next sends no answer");
  total.type("answer", "7");
  total.byId("ready").checked = true;
  await total.press("leave");
  assert.equal(total.byId("answer").value, "", "Leave clears the number, even into another session");
  assert.equal(total.byId("ready").checked, false);

  const poll = await loadPage(() => ({ ...listReply(), job: { kind: "P", labels: ["a", "b"] } }));
  poll.type("chat", "c1");
  poll.type("name", "ana");
  await poll.press("next");
  const before = poll.byId("choices").children;
  poll.press("forget");
  poll.press("forget");
  await poll.press("next");
  const after = poll.byId("choices").children;
  assert.equal(after.length, 2);
  assert.ok(after.every((node, i) => node !== before[i]), "the options are built again, none chosen");
});

test("a press brings the code to post into view, else the result, else nothing", () => {
  const result = { fingerprint: "AB" };
  assert.equal(ui.viewTarget({ next: "BU1.k", result: null }), "next-code");
  assert.equal(ui.viewTarget({ next: null, result }), "result");
  assert.equal(ui.viewTarget({ next: null, result: null, refusal: { text: "no" } }), "");
});

test("a Next that gives a code to post scrolls to it and moves focus to its Copy", async () => {
  for (const still of [false, true]) {
    const page = await loadPage(() => ({ ...listReply(), next: "BU1.k" }), undefined, still);
    await page.press("next");
    const box = page.byId("next-code");
    assert.deepEqual(box.scrolled, { block: "nearest", behavior: still ? "auto" : "smooth" });
    assert.equal(box.querySelector("[data-copy]").focused, true);
    assert.equal(page.byId("result").scrolled, undefined);
  }
});

const doneReply = () => ({ ...listReply(), step: { n: 3, of: 3, waitingFor: [] },
  result: { job: { kind: "T" }, total: 9n, average: "4.5", fingerprint: "AB12" } });

test("a result is brought into view, and Leave and its hint go with the session done",
  async () => {
    const page = await loadPage(doneReply);
    await page.press("next");
    assert.equal(page.byId("result").hidden, false);
    assert.deepEqual(page.byId("result").scrolled, { block: "nearest", behavior: "smooth" });
    assert.equal(page.byId("leave").hidden, true);
    assert.equal(page.byId("leave-hint").hidden, true);
  });

test("the start code goes once a Next finds a session in a chat that holds it", () => {
  const job = { kind: "T" };
  assert.equal(ui.startPosted(job, "BU1.s", "[9:00] ana: BU1.s"), true);
  assert.equal(ui.startPosted(null, "BU1.s", "[9:00] ana: BU1.s"), false, "no session found");
  assert.equal(ui.startPosted(job, "BU1.s", "[9:00] ana: BU1.old"), false, "not posted yet");
  assert.equal(ui.startPosted(job, "", "anything"), false, "no start code made");
});

test("after the starter's first Next only the current code says Post this", async () => {
  const page = await loadPage(listReply, () => ({ next: "BU1.start" }));
  await page.press("make");
  assert.equal(page.byId("start-code").hidden, false);
  page.type("chat", "[9:00] ben: hi");
  await page.press("next");
  assert.equal(page.byId("start-code").hidden, false, "the chat does not hold it yet");
  page.type("chat", "[9:00] ana: BU1.start");
  await page.press("next");
  assert.equal(page.byId("start-code").hidden, true);
  await page.press("make");
  assert.equal(page.byId("start-code").hidden, false, "a new start code shows again");
});

test("once the result is shown, the person's own number, option and tick are cleared",
  async () => {
    const total = await loadPage(doneReply);
    total.byId("answer").value = "48500";
    total.byId("ready").checked = true;
    await total.press("next");
    assert.equal(total.calls[0].me.answer, "48500");
    assert.equal(total.byId("answer").value, "");
    // why the tick: on with no option chosen, a later Next on a poll would stop at "Choose one"
    assert.equal(total.byId("ready").checked, false);
    const job = { kind: "P", min: 0n, max: 1n, labels: ["Mon", "Wed"] };
    const done = { job, total: null, counts: [1n, 0n], fingerprint: "AB12" };
    const replies = [{ ...listReply(), job }, { ...doneReply(), job, result: done }];
    const poll = await loadPage(() => replies.shift());
    await poll.press("next");
    const radios = () => poll.byId("choices").children.map((label) => label.children[0]);
    radios()[0].checked = true;
    await poll.press("next");
    assert.equal(poll.byId("result").hidden, false);
    assert.deepEqual(radios().map((radio) => radio.checked), [false, false]);
  });

const LOCKED = "Your answer is fixed in your commit code. To change it, press Leave this session " +
  "and start a new one.";
const codeShown = (page) => page.byId("next-code").querySelector("[data-code]").textContent;

test("after the commit the answer and the tick are locked with a line saying why, until Leave",
  async () => {
    const group = makeGroup(["ana", "ben", "cy"], ["100", "20", "30"]);
    await start(group, "lock", "T", { min: 0, max: 1000 });
    for (const p of group.people) await turn(group, p);
    const store = group.people[0].store;
    const page = await loadPage((chat, me) => advance(chat, me, store));
    page.type("chat", group.chat);
    page.type("name", "ana");
    await page.press("next");
    assert.equal(page.byId("answer").disabled, false);
    page.type("answer", "100");
    page.byId("ready").checked = true;
    await page.press("next");
    const sent = codeShown(page);
    assert.match(sent, /^BU1\.[^.]+\.ana\.C\./);
    page.type("answer", "900");
    await page.press("next");
    assert.equal(codeShown(page), sent);
    assert.equal(page.calls.at(-1).me.answer, "900");
    for (const id of ["answer", "choice-answer", "ready"]) {
      assert.equal(page.byId(id).disabled, true, id);
    }
    assert.equal(page.byId("tick-hint").textContent, LOCKED);
    await page.press("leave");
    assert.equal(page.byId("answer").disabled, false);
    assert.match(page.byId("tick-hint").textContent, /^Press Next to see the member list/);
  });

test("a locked answer opens again with the result and on Forget", async () => {
  const replies = [{ ...listReply(), committed: true }, { ...doneReply(), committed: true },
    { ...listReply(), committed: true }];
  const page = await loadPage(() => replies.shift());
  page.type("chat", "c1");
  page.type("name", "ana");
  for (const locked of [true, false, true]) {
    await page.press("next");
    assert.equal(page.byId("answer").disabled, locked);
    assert.equal(page.byId("choice-answer").disabled, locked);
  }
  page.press("forget");
  page.press("forget");
  assert.equal(page.byId("answer").disabled, false);
  assert.equal(page.byId("choice-answer").disabled, false);
  assert.notEqual(page.byId("tick-hint").textContent, LOCKED);
});

test("a refused Next hides the member list and answer, unless it is about the answer", async () => {
  const noStart = { refusal: { code: "no-start", text: "no start" }, notes: [] };
  const badAnswer = { refusal: { code: "bad-answer", text: "digits only" }, notes: [] };
  const replies = [listReply(), noStart, listReply(), badAnswer];
  const page = await loadPage(() => replies.shift());
  page.type("chat", "c1");
  page.type("name", "ana");
  await page.press("next");
  assert.equal(page.byId("answer-part").hidden, false);
  assert.equal(page.byId("members").textContent, "Members in the chat: ana, ben");
  await page.press("next");
  assert.equal(page.byId("answer-part").hidden, true);
  assert.equal(page.byId("ready").disabled, true, "the tick waits for a list shown again");
  await page.press("next");
  page.type("answer", "x");
  await page.press("next");
  assert.equal(page.byId("answer-part").hidden, false);
  assert.equal(page.byId("answer-error").textContent, "digits only");
  assert.equal(page.byId("answer").value, "x");
});
