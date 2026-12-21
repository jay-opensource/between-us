"use strict";
// Makes tests/fixture.json from real groups run through core.js (BU_WRITE_FIXTURE=1), and in a
// normal run checks that core.js still reads each saved chat to the saved result. The Python
// check (recompute_test.py) recomputes the same file with no help from core.js.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { advance } = require("../core.js");
const { memoryStore, makeGroup, start, playOut } = require("./test_group.js");

const FILE = path.join(__dirname, "fixture.json");
const NOTE = "These private keys were made for this test only. They protect nothing.";
// why these names: they sort differently in UTF-8 byte order than in UTF-16 order, or than by
// letter ("Zoë" before "ana" before "émile"; U+10400 after U+FF41), so a wrong sort shows
const SESSIONS = [
  { word: "total", job: "T", options: { min: 0, max: 1000000 },
    names: ["Åsa", "ana", "Ben", "Zoë", "émile"],
    answers: ["0", "17", "250000", "999999", "1"] },
  { word: "poll", job: "P", options: { labels: ["Tea", "Coffee", "Water"] },
    names: ["ana", "\uFF41na", "\u{10400}", "Cy"], answers: ["0", "2", "2", "2"] },
  { word: "bands", job: "B", options: { labels: ["low", "mid", "high", "top"] },
    names: ["dee", "eve", "fay", "gus", "hal"], answers: ["0", "1", "1", "3", "3"] },
];

// why the wrapped set: core deletes the private key at the commit, so this keeps a copy
function watchKeys(person, keys) {
  const set = person.store.set;
  person.store.set = (slot, value) => {
    if (slot.endsWith(":key")) keys.set(person.name, JSON.parse(value).jwk.d);
    set(slot, value);
  };
}

function sidOf(chat) {
  return /BU1\.([^.]+)\./.exec(chat)[1];
}

function expectedOf(result, labels) {
  const fingerprint = result.fingerprint;
  const total = `${result.total}`;
  return labels ? { counts: result.counts, fingerprint } : { total, fingerprint };
}

async function runSession(spec) {
  const group = makeGroup(spec.names, spec.answers);
  const keys = new Map();
  group.people.forEach((person) => watchKeys(person, keys));
  await start(group, spec.word, spec.job, spec.options);
  const outs = await playOut(group);
  const [first] = [...outs.values()];
  const member = (name, i) => ({ name, answer: spec.answers[i], d: keys.get(name) });
  const members = spec.names.map(member);
  const job = { kind: spec.job, ...spec.options };
  return { sid: sidOf(group.chat), chat: group.chat, job, members,
    expected: expectedOf(first.result, spec.options.labels) };
}

async function makeAll() {
  const sessions = [];
  for (const spec of SESSIONS) sessions.push(await runSession(spec));
  return { note: NOTE, sessions };
}

async function readAs(session, name) {
  const person = { name, ready: true };
  return (await advance(session.chat, person, memoryStore())).result;
}

test("BU_WRITE_FIXTURE=1 writes tests/fixture.json from real groups", {
  skip: process.env.BU_WRITE_FIXTURE === "1" ? false : "set BU_WRITE_FIXTURE=1 to write it",
}, async () => {
  fs.writeFileSync(FILE, `${JSON.stringify(await makeAll(), null, 2)}\n`);
});

test("core.js still reads each saved chat to the saved result and fingerprint", async () => {
  const fixture = JSON.parse(fs.readFileSync(FILE, "utf8"));
  assert.equal(fixture.sessions.length, SESSIONS.length);
  for (const session of fixture.sessions) {
    for (const { name } of session.members) {
      const result = await readAs(session, name);
      assert.ok(result, `${session.sid}: no result for ${name}`);
      assert.equal(result.fingerprint, session.expected.fingerprint, `${session.sid} ${name}`);
      assert.equal(`${result.total}`, `${session.expected.total ?? null}`);
      assert.deepEqual(result.counts, session.expected.counts ?? null);
    }
  }
});
