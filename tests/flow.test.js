"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { advance, startCode, readChat, makeCode, newKeys } = require("../core.js");
const { memoryStore, makeGroup, post, start, turn, playOut } = require("./test_group.js");

const NAMES = ["ana", "ben", "cy", "dee", "eve", "José", "गौरव", "தமிழ்", "fay", "gus"];
const names = (n) => Array.from({ length: n }, (_, i) => NAMES[i] ?? `p${i}`);
const codesIn = (chat) => chat.trim().split("\n").map((line) => line.split(": ")[1]);
const sidOf = (group) => codesIn(group.chat)[0].split(".")[1];
const fingerprintOf = (codes) => {
  const sorted = [...codes].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  return createHash("sha256").update(sorted.join("\n"), "utf8").digest("base64").slice(0, 10);
};
const refused = (out, code) => {
  assert.equal(out.refusal?.code, code, JSON.stringify(out.refusal));
  assert.deepEqual(Object.keys(out.refusal), ["code", "text"]);
  assert.match(out.refusal.text, /^[^\n]+\.$/);
  assert.equal(out.next, null);
  assert.equal(out.result, null);
};
const results = (outs) => [...outs.values()].map((out) => out.result);

// The average as "units.cents" is the nearest cent to total / n, halves going up.
function assertAverage(average, total, n) {
  const [units, cents] = average.split(".");
  assert.equal(cents.length, 2);
  const c = BigInt(units) * 100n + BigInt(cents);
  const off = 100n * total - c * BigInt(n);
  assert.ok(2n * off < BigInt(n) && 2n * off >= -BigInt(n), `${average} for ${total} / ${n}`);
}

// mulberry32, so a failing random group can be run again from its seed
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("a 5-person total is exact, and all five see the same result and fingerprint", async () => {
  const answers = [52000, 61000, 48500, 75250, 59999];
  const group = makeGroup(names(5), answers);
  await start(group, "team-pay", "T", { min: 0, max: 200000 });
  const outs = await playOut(group);
  for (const result of results(outs)) {
    assert.equal(result.total, 296749n);
    assert.equal(result.average, "59349.80");
    assert.deepEqual([result.counts, result.medianBand], [null, null]);
    assert.equal(result.fingerprint, fingerprintOf(codesIn(group.chat)));
  }
  const { codes } = await readChat(group.chat);
  const reveals = codes.filter((c) => c.kind === "R").map((c) => c.fields[0]);
  assert.equal(reveals.length, 5);
  for (const answer of answers) assert.ok(!reveals.includes(String(answer)));
});

test("the step counter says the step and names who it waits for", async () => {
  const group = makeGroup(["ana", "ben", "cy"], [1, 2, 3]);
  await start(group, "steps", "T", { min: 0, max: 10 });
  const [ana, ben, cy] = group.people;
  const stepOf = async (person) => (await advance(group.chat, person, person.store)).step;
  assert.deepEqual((await turn(group, ana)).step, { n: 1, of: 3, waitingFor: [] });
  await turn(group, ben);
  await turn(group, cy);
  const everyone = ["ana", "ben", "cy"];
  assert.deepEqual(await stepOf({ ...ana, ready: false }), { n: 1, of: 3, waitingFor: everyone });
  await turn(group, ben);
  assert.deepEqual(await stepOf(ana), { n: 2, of: 3, waitingFor: ["ana", "cy"] });
  await turn(group, ana);
  await turn(group, cy);
  await turn(group, cy);
  assert.deepEqual(await stepOf(ana), { n: 3, of: 3, waitingFor: ["ana", "ben"] });
  const outs = await playOut(group);
  for (const out of outs.values()) assert.deepEqual(out.step, { n: 3, of: 3, waitingFor: [] });
  assert.deepEqual(outs.get("ana").members, ["ana", "ben", "cy"]);
});

test("a poll gives the counts; bands give the counts and the median band", async () => {
  const cases = [
    ["P", ["tea", "coffee", "juice", "water"], [1, 1, 3, 0, 1], [1, 3, 0, 1], null],
    ["B", ["low", "mid", "high", "top", "max"], [4, 1, 0, 1, 3], [1, 2, 0, 1, 1], "mid"],
    ["B", ["low", "mid", "high", "top"], [3, 0, 2, 0], [2, 0, 1, 1], "low"],
    ["B", ["under 30k", "30-50k", "over 50k"], [2, 2, 1], [0, 1, 2], "over 50k"],
  ];
  for (const [job, labels, answers, counts, medianBand] of cases) {
    const group = makeGroup(names(answers.length), answers);
    await start(group, "vote", job, { labels });
    for (const result of results(await playOut(group))) {
      assert.deepEqual([result.counts, result.medianBand], [counts, medianBand]);
      assert.deepEqual([result.total, result.average], [null, null]);
      assert.deepEqual(result.job, { kind: job, labels });
    }
  }
});

// One random group, from its own seed, so it plays the same however the groups interleave.
async function randomGroup(g) {
  const random = seeded(20261220 + g);
  const below = (n) => Math.floor(random() * n);
  const big = (top) => ((BigInt(below(2 ** 32)) << 32n) | BigInt(below(2 ** 32))) % (top + 1n);
  const shuffle = (people) => people.map((p) => [random(), p]).sort((a, b) => a[0] - b[0])
    .map(([, p]) => p);
  const n = 3 + below(18);
  const kind = "TPB"[below(3)];
  const size = 2 + below(19);
  const labels = Array.from({ length: size }, (_, i) => `option ${i}`);
  const top = below(4) === 0 ? (2n ** 63n - 1n) / BigInt(n) : BigInt(below(10 ** 9));
  const min = big(top);
  const answer = () => (kind === "T" ? min + big(top - min) : below(size));
  const answers = Array.from({ length: n }, answer);
  const group = makeGroup(names(n), answers.map(String));
  await start(group, `g${g}`, kind, kind === "T" ? { min, max: top } : { labels });
  const outs = await playOut(group, { order: shuffle });
  const where = `group ${g}: ${kind} n=${n} answers ${answers.join(",")}`;
  for (const result of results(outs)) {
    assert.ok(result, where);
    if (kind === "T") {
      const total = answers.reduce((a, b) => a + b, 0n);
      assert.equal(result.total, total, where);
      assertAverage(result.average, total, n);
      continue;
    }
    const counts = labels.map((_, i) => answers.filter((a) => a === i).length);
    assert.deepEqual(result.counts, counts, where);
    assert.equal(result.counts.reduce((a, b) => a + b), n, where);
    const median = [...answers].sort((a, b) => a - b)[Math.ceil(n / 2) - 1];
    assert.equal(result.medianBand, kind === "B" ? labels[median] : null, where);
  }
  assert.equal(new Set(results(outs).map((r) => r.fingerprint)).size, 1, where);
}

const GROUPS = process.env.BU_LONG === "1" ? 1000 : 100;

test(`${GROUPS.toLocaleString("en-US")} random groups of 3 to 20 give exactly the brute-force totals and counts`, async (t) => {
  const began = Date.now();
  for (let g = 0; g < GROUPS; g += 10) {
    await Promise.all(Array.from({ length: 10 }, (_, k) => randomGroup(g + k)));
  }
  t.diagnostic(`${GROUPS.toLocaleString("en-US")} groups took ${((Date.now() - began) / 1000).toFixed(1)} s`);
});

test("the start code carries the session word, the job and the options or range", async () => {
  const total = (await startCode("team-pay", "ana", "T", { min: 0, max: 90000 })).next;
  const poll = (await startCode("lunch", "गौरव", "P", { labels: ["tea", "chai ☕"] })).next;
  const [t, p] = (await readChat(`${total}\n${poll}`)).codes;
  assert.match(t.sid, /^team-pay-[A-Za-z0-9]{4}$/);
  assert.deepEqual([t.name, t.kind, t.fields], ["ana", "S", ["T", "0", "90000"]]);
  assert.match(p.sid, /^lunch-[A-Za-z0-9]{4}$/);
  const labels = JSON.parse(Buffer.from(p.fields[1], "base64").toString("utf8"));
  assert.deepEqual([p.name, p.fields[0], labels], ["गौरव", "P", ["tea", "chai ☕"]]);
  const sids = new Set();
  for (let i = 0; i < 50; i++) sids.add((await startCode("w", "ana", "B", { labels })).next);
  assert.equal(sids.size, 50);
});

test("a bad word, name, job, option list or range is refused", async () => {
  const labels = ["a", "b"];
  const cases = [
    [["", "ana", "T", { min: 0, max: 9 }], "bad-word"],
    [["Team", "ana", "T", { min: 0, max: 9 }], "bad-word"],
    [["a b", "ana", "T", { min: 0, max: 9 }], "bad-word"],
    [["a.b", "ana", "T", { min: 0, max: 9 }], "bad-word"],
    [["x".repeat(21), "ana", "T", { min: 0, max: 9 }], "bad-word"],
    [["w", "", "P", { labels }], "bad-name"],
    [["w", "an a", "P", { labels }], "bad-name"],
    [["w", "ana:1", "P", { labels }], "bad-name"],
    [["w", "x".repeat(21), "P", { labels }], "bad-name"],
    [["w", "ana", "X", { labels }], "bad-start"],
    [["w", "ana", "P", { labels: ["only"] }], "bad-start"],
    [["w", "ana", "B", { labels: [] }], "bad-start"],
    [["w", "ana", "B", { labels: Array(21).fill("x") }], "bad-start"],
    [["w", "ana", "P", { labels: ["yes", "yes"] }], "bad-start"],
    [["w", "ana", "P", { labels: ["yes", ""] }], "bad-start"],
    [["w", "ana", "P", { labels: ["yes", " "] }], "bad-start"],
    [["w", "ana", "B", { labels: ["low", 2] }], "bad-start"],
    [["w", "ana", "B", { labels: ["low", null] }], "bad-start"],
    [["w", "ana", "P", { labels: [{ x: 1 }, { y: 2 }] }], "bad-start"],
    [["w", "ana", "P", { labels: ["yes", "yes\u200B"] }], "bad-start"],
    [["w", "ana", "P", { labels: ["no", "\u202Eon", "yes"] }], "bad-start"],
    [["w", "ana", "P", { labels: ["\u200Fyes", "no"] }], "bad-start"],
    [["w", "ana", "P", { labels: ["yes \u2067no\u2069", "no"] }], "bad-start"],
    [["w", "ana", "B", { labels: ["low", "\u061Chigh"] }], "bad-start"],
    [["w", "ana", "P", { labels: ["\u3164", "yes"] }], "bad-start"],
    [["w", "ana", "P", { labels: ["yes", "yes "] }], "bad-start"],
    [["w", "ana", "P", { labels: ["José", "Jose\u0301"] }], "bad-start"],
    [["w", "ana", "T", { min: 10, max: 9 }], "bad-start"],
    [["w", "ana", "T", { min: -1, max: 9 }], "bad-start"],
    [["w", "ana", "T", { min: 0, max: 1.5 }], "bad-start"],
    [["w", "ana", "T", { min: 0, max: "nine" }], "bad-start"],
    [["w", "ana", "T", { min: "01", max: 9 }], "bad-start"],
    [["w", "ana", "T", { min: 0, max: 3074457345618258603n }], "too-big"],
    [["w", "ana", "T", { min: 0, max: 2n ** 64n }], "too-big"],
  ];
  for (const [args, code] of cases) refused(await startCode(...args), code);
  assert.equal((await startCode("w", "ana", "T", { min: 5, max: 5 })).refusal, null);
  const family = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}";
  const emoji = [["\u2764\uFE0F love", "\u{1F355} pizza"], ["\u2764\uFE0F", family]];
  for (const labels of [["yes", "Yes"], ...emoji]) {
    assert.equal((await startCode("w", "ana", "P", { labels })).refusal, null);
  }
  const top = 3074457345618258602n;
  assert.equal(3n * top, 2n ** 63n - 2n);
  assert.equal((await startCode("w", "ana", "T", { min: 0, max: top })).refusal, null);
});

test("a bad name, no start code and an answer outside the range are refused", async () => {
  const store = memoryStore();
  const ana = { name: "ana", answer: 1, ready: true };
  refused(await advance("", ana, store), "no-start");
  refused(await advance("hello\nlunch?", ana, store), "no-start");
  const group = makeGroup(["ana", "ben", "cy"], [5, 11, "4.5"]);
  await start(group, "range", "T", { min: 0, max: 10 });
  refused(await advance(group.chat, { name: "an a" }, store), "bad-name");
  for (const person of group.people) await turn(group, person);
  const outs = [];
  for (const person of group.people) outs.push(await turn(group, person));
  assert.match(outs[0].next, /\.C\./);
  refused(outs[1], "bad-answer");
  refused(outs[2], "bad-answer");
  const cy = { ...group.people[2], ready: false };
  const waiting = await advance(group.chat, cy, cy.store);
  assert.deepEqual([waiting.next, waiting.refusal, waiting.step.n], [null, null, 2]);
});

test("a name with a hidden character is refused wherever it is typed", async () => {
  const group = makeGroup(["ana", "ben", "cy"], [1, 2, 3]);
  await start(group, "hidden", "T", { min: 0, max: 9 });
  for (const name of ["ana\uFE0F", "ana\u034F", "\u3164", "an\u200Ba", "\u{E0100}ana"]) {
    refused(await startCode("w", name, "T", { min: 0, max: 9 }), "bad-name");
    refused(await advance(group.chat, { name, answer: 1, ready: true }, memoryStore()), "bad-name");
  }
});

test("a group that types a word straight after every code still finishes", async () => {
  const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
  const opening = await startCode("pay", "ana", "T", { min: 0, max: 100000 });
  post(group, "ana", `${opening.next}.Thanks`);
  const outs = await playOut(group, { edit: (person, code) => [`${code}.Thanks`] });
  const codes = codesIn(group.chat).map((code) => code.replace(/\.Thanks$/, ""));
  for (const out of outs.values()) {
    assert.equal(out.result?.total, 100n, JSON.stringify(out.refusal));
    assert.equal(out.result.fingerprint, fingerprintOf(codes));
    assert.deepEqual(out.notes, []);
  }
});

test("nothing raw escapes advance: an unexpected error is one plain refusal", async () => {
  const group = makeGroup(["ana", "ben", "cy"], [1, 2, 3]);
  await start(group, "odd", "T", { min: 0, max: 9 });
  const broken = { keys() { throw new Error("SecurityError: storage is disabled"); } };
  const me = { name: "ana", answer: 1, ready: true };
  const out = await advance(group.chat, me, broken);
  refused(out, "broken");
  const keys = ["next", "result", "step", "members", "refusal", "notes", "job", "committed"];
  assert.deepEqual(Object.keys(out), keys);
});

test("pressing Next twice gives the same K, the same C and the same R", async () => {
  const group = makeGroup(["ana", "ben", "cy", "dee"], [3, 1, 4, 1]);
  await start(group, "twice", "T", { min: 0, max: 9 });
  const [ana] = group.people;
  const twice = async () => {
    const first = await advance(group.chat, ana, ana.store);
    assert.equal((await advance(group.chat, ana, ana.store)).next, first.next);
    return first.next;
  };
  const kinds = [];
  for (let round = 0; round < 3; round++) {
    kinds.push((await twice()).split(".")[3]);
    post(group, "ana", await twice());
    for (const person of group.people.slice(1)) await turn(group, person);
  }
  assert.deepEqual(kinds, ["K", "C", "R"]);
  assert.equal((await advance(group.chat, ana, ana.store)).next, null);
});

test("after the C the store holds no key field, only the stored R", async () => {
  const group = makeGroup(["ana", "ben", "cy"], [1, 2, 3]);
  await start(group, "keys", "T", { min: 0, max: 9 });
  for (const person of group.people) await turn(group, person);
  const sid = sidOf(group);
  for (const p of group.people) assert.deepEqual(p.store.keys(), [`bu:${sid}:${p.name}:key`]);
  for (const person of group.people) await turn(group, person);
  for (const p of group.people) assert.deepEqual(p.store.keys(), [`bu:${sid}:${p.name}:r`]);
});

test("four people sharing one store never overwrite each other", async () => {
  const shared = memoryStore();
  const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 45], shared);
  await start(group, "one-browser", "T", { min: 0, max: 100 });
  const sid = sidOf(group);
  const fields = (field) => group.people.map((p) => `bu:${sid}:${p.name}:${field}`);
  for (const person of group.people) await turn(group, person);
  assert.deepEqual(shared.keys(), fields("key"));
  for (const person of group.people) await turn(group, person);
  assert.deepEqual(shared.keys(), fields("r"));
  for (const result of results(await playOut(group))) assert.equal(result.total, 105n);
  assert.deepEqual(shared.keys(), fields("done"));
});

test("a member mid-way finishes the session after a second and a prank start code", async () => {
  const group = makeGroup(["ana", "ben", "cy", "dee"], [1, 2, 3, 4]);
  await start(group, "first", "T", { min: 0, max: 9 });
  for (const person of group.people) await turn(group, person);
  post(group, "ben", (await startCode("second", "ben", "P", { labels: ["a", "b"] })).next);
  for (const person of group.people) await turn(group, person);
  const prank = (await startCode("prank", "eve", "T", { min: 0, max: 1 })).next;
  post(group, "eve", prank);
  const outs = await playOut(group);
  for (const result of results(outs)) assert.equal(result.total, 10n);
  assert.match(outs.get("ana").notes.join(" "), /other sessions/);
  for (const person of group.people) {
    const after = await advance(group.chat, person, person.store);
    assert.equal(after.next.split(".")[1], prank.split(".")[1]);
    assert.match(after.next, /\.K\./);
  }
  const newcomer = await advance(group.chat, { name: "fay" }, memoryStore());
  assert.equal(newcomer.next.split(".")[1], prank.split(".")[1]);
});

test("n x max = 2^63 - 1 is allowed and exact; 2^63 or more is refused at the commit", async () => {
  const max = 1317624576693539401n;
  assert.equal(7n * max, 2n ** 63n - 1n);
  const group = makeGroup(names(7), Array(7).fill(String(max)));
  await start(group, "huge", "T", { min: 0, max });
  for (const result of results(await playOut(group))) {
    assert.equal(result.total, 2n ** 63n - 1n);
    assert.equal(result.average, `${max}.00`);
  }
  for (const [n, top] of [[7, max + 1n], [8, 2n ** 60n]]) {
    const over = makeGroup(names(n), Array(n).fill("0"));
    await start(over, "huge", "T", { min: 0, max: top });
    for (const person of over.people) await turn(over, person);
    refused(await turn(over, over.people[0]), "too-big");
  }
});

test("a group of 2 is refused at the commit, and so is a group of 21", async () => {
  for (const n of [2, 21]) {
    const group = makeGroup(names(n), Array(n).fill(0));
    await start(group, "size", "P", { labels: ["yes", "no"] });
    for (const person of group.people) assert.match((await turn(group, person)).next, /\.K\./);
    refused(await turn(group, group.people[0]), "group-size");
  }
});

test("ana in two browsers before her K is posted: the one without that K is refused", async () => {
  const group = makeGroup(["ana", "ben", "cy"], [10, 20, 30]);
  await start(group, "two", "T", { min: 0, max: 3074457345618258602n });
  const [ana] = group.people;
  const elsewhere = { ...ana, store: memoryStore() };
  const posted = await advance(group.chat, ana, ana.store);
  await advance(group.chat, elsewhere, elsewhere.store);
  post(group, "ana", posted.next);
  for (const person of group.people.slice(1)) await turn(group, person);
  refused(await advance(group.chat, elsewhere, elsewhere.store), "other-key");
  for (const result of results(await playOut(group))) assert.equal(result.total, 60n);
});

// Where two refusals apply at once, the one checked first is the one the person sees.
test("a range too big for 4 people is refused before ana's answer that is not a number",
  async () => {
    const group = makeGroup(names(4), ["abc", "1", "1", "1"]);
    await start(group, "big", "T", { min: 0, max: 3074457345618258602n });
    for (const person of group.people) await turn(group, person);
    refused(await turn(group, group.people[0]), "too-big");
  });

test("a group of 2 where ana's saved key was swapped: other-key, before the group size",
  async () => {
    const group = makeGroup(["ana", "ben"], [1, 1]);
    await start(group, "pair", "T", { min: 0, max: 9 });
    for (const person of group.people) await turn(group, person);
    const [ana] = group.people;
    ana.store.set(`bu:${sidOf(group)}:ana:key`, JSON.stringify(await newKeys()));
    refused(await turn(group, ana), "other-key");
  });

test("after ana commits, an older chat with her damaged K from another session: old-chat",
  async () => {
    const group = makeGroup(["ana", "ben", "cy"], [1, 2, 3]);
    await start(group, "now", "T", { min: 0, max: 9 });
    const startOnly = group.chat;
    for (let i = 0; i < 2; i++) for (const person of group.people) await turn(group, person);
    const keys = await newKeys();
    const otherK = await makeCode("old-wxyz", "ana", "K", [keys.pub, keys.rand]);
    const damaged = otherK.slice(0, -1) + (otherK.endsWith("A") ? "B" : "A");
    const older = `[20/12/2026, 13:00:00] ana: ${damaged}\n${startOnly}`;
    const [ana] = group.people;
    refused(await advance(older, ana, ana.store), "old-chat");
  });

test("two tabs sharing one store that press Next at the same moment show the same K", async () => {
  const group = makeGroup(["ana", "ben", "cy"], [10, 20, 30]);
  await start(group, "tabs", "T", { min: 0, max: 100 });
  const [ana] = group.people;
  const tabs = await Promise.all([1, 2].map(() => advance(group.chat, ana, ana.store)));
  assert.equal(tabs[0].next, tabs[1].next);
  post(group, "ana", tabs[0].next);
  for (const result of results(await playOut(group))) assert.equal(result.total, 60n);
});

// Ways a session stops for good: each posts the first start code and leaves ana, ben and cy
// holding a key or an R for it.
const STUCK = {
  "dee commits and never reveals": async (group) => {
    await start(group, "first", "T", { min: 0, max: 9 });
    for (let i = 0; i < 2; i++) for (const person of group.people) await turn(group, person);
    for (const person of group.people.slice(0, 3)) await turn(group, person);
  },
  "a stranger's key is refused": async (group) => {
    const sid = (await readChat(await start(group, "first", "T", { min: 0, max: 9 }))).codes[0].sid;
    for (const person of group.people.slice(0, 3)) await turn(group, person);
    const top = Buffer.alloc(32, 0xff).toString("base64").replace(/=+$/, "");
    const rand = Buffer.alloc(16, 1).toString("base64").replace(/=+$/, "");
    post(group, "eve", await makeCode(sid, "eve", "K", [top, rand]));
  },
  "a start code's range is too big": async (group) => {
    post(group, "eve", await makeCode("first-abcd", "eve", "S", ["T", "0", `${2n ** 62n}`]));
    for (let i = 0; i < 2; i++) for (const person of group.people) await turn(group, person);
  },
};

test("a member can leave a session that cannot finish; the newest start code then counts", async () => {
  for (const [what, stick] of Object.entries(STUCK)) {
    const group = makeGroup(["ana", "ben", "cy", "dee"], [1, 2, 3, 4]);
    await stick(group);
    const again = (await startCode("again", "ana", "T", { min: 0, max: 9 })).next;
    post(group, "ana", again);
    const sid = again.split(".")[1];
    const three = { ...group, people: group.people.slice(0, 3) };
    for (const person of three.people) {
      assert.equal((await advance(three.chat, person, person.store)).next, null, what);
      const out = await turn(three, { ...person, leave: true });
      assert.match(out.next ?? "", new RegExp(`^BU1\\.${sid}\\.${person.name}\\.K\\.`), what);
      assert.deepEqual(person.store.keys(), [`bu:${sid}:${person.name}:key`], what);
    }
    for (const result of results(await playOut(three))) assert.equal(result.total, 6n, what);
  }
});

test("leaving with no newer start code gives no code, keeps nothing and says what to do",
  async () => {
    const note = "You left this session. When someone posts a new start code, paste the chat " +
      "and press Next.";
    const left = { next: null, result: null, step: null, members: [], refusal: null,
      notes: [note], job: null, committed: false };
    for (const posted of [false, true]) {
      const group = makeGroup(["ana", "ben", "cy"], [1, 2, 3]);
      await start(group, "pay", "T", { min: 0, max: 9 });
      const [ana] = group.people;
      await (posted ? turn(group, ana) : advance(group.chat, ana, ana.store));
      assert.deepEqual(await advance(group.chat, { ...ana, leave: true }, ana.store), left);
      assert.deepEqual(ana.store.keys(), [], `posted: ${posted}`);
    }
  });

test("a missing or wrong-typed name, chat, word or options gets its own refusal", async () => {
  const group = makeGroup(["ana", "ben", "cy"], [1, 2, 3]);
  await start(group, "typed", "T", { min: 0, max: 9 });
  for (const me of [null, undefined, "ana", {}, { name: 5 }, { name: ["ana"] }]) {
    refused(await advance(group.chat, me, memoryStore()), "bad-name");
    refused(await startCode("w", me?.name, "T", { min: 0, max: 9 }), "bad-name");
  }
  for (const chat of [null, undefined, 5, ["BU1"]]) {
    refused(await advance(chat, { name: "ana" }, memoryStore()), "no-start");
  }
  for (const word of [null, undefined, 7]) {
    refused(await startCode(word, "ana", "T", { min: 0, max: 9 }), "bad-word");
  }
  for (const options of [null, undefined]) {
    for (const job of ["T", "P", "B"]) refused(await startCode("w", "ana", job, options), "bad-start");
  }
  refused(await startCode("w", "ana", ["P"], { labels: ["a", "b"] }), "bad-start");
});

test("a damaged saved value is refused: press Forget everything", async () => {
  const cases = [
    [0, "key", "{bad"], [0, "key", "{}"], [0, "key", ""],
    [1, "key", "{bad"], [1, "key", "{}"], [1, "key", "null"],
    [2, "r", "{bad"], [2, "r", "{}"], [2, "r", "[1,2]"],
  ];
  for (const [rounds, field, value] of cases) {
    const group = makeGroup(["ana", "ben", "cy"], [1, 2, 3]);
    await start(group, "saved", "T", { min: 0, max: 9 });
    for (let i = 0; i < rounds; i++) for (const person of group.people) await turn(group, person);
    const [ana] = group.people;
    ana.store.set(`bu:${sidOf(group)}:ana:${field}`, value);
    const out = await advance(group.chat, ana, ana.store);
    refused(out, "damaged");
    const text = "The saved data for this session is damaged; press Forget everything.";
    assert.equal(out.refusal.text, text, `${field} ${value}`);
  }
});

test("an answer that is not plain digits is refused saying so; leading zeros are read", async () => {
  const group = makeGroup(["ana", "ben", "cy"], [1, 2, 3]);
  await start(group, "digits", "T", { min: 0, max: 100000 });
  for (const person of group.people) await turn(group, person);
  const [ana] = group.people;
  const text = "Type a whole number from 0 to 100000, digits only.";
  for (const answer of ["1,000", " 7", "7 ", "7.0", "+7", "-1", "1e3", "0x10", "", "100001"]) {
    const out = await advance(group.chat, { ...ana, answer }, ana.store);
    refused(out, "bad-answer");
    assert.equal(out.refusal.text, text, JSON.stringify(answer));
  }
  assert.match((await advance(group.chat, { ...ana, answer: "05" }, ana.store)).next, /\.C\./);
});

test("two tabs sharing one store that press Next at once at the commit post the same C", async () => {
  for (const posted of [0, 1]) {
    const group = makeGroup(["ana", "ben", "cy"], [10, 20, 30]);
    await start(group, "tabs", "T", { min: 0, max: 100 });
    for (const person of group.people) await turn(group, person);
    const [ana] = group.people;
    const tabs = await Promise.all([1, 2].map(() => advance(group.chat, ana, ana.store)));
    assert.equal(tabs[0].next, tabs[1].next);
    post(group, "ana", tabs[posted].next);
    for (const result of results(await playOut(group))) assert.equal(result.total, 60n);
  }
});

test("a saved R whose C is not the one posted is refused, not revealed", async () => {
  const group = makeGroup(["ana", "ben", "cy"], [10, 20, 30]);
  await start(group, "late", "T", { min: 0, max: 100 });
  for (const person of group.people) await turn(group, person);
  const [ana] = group.people;
  const [key] = ana.store.keys();
  const elsewhere = memoryStore(new Map([[key, ana.store.get(key)]]));
  await advance(group.chat, ana, elsewhere);
  for (const person of group.people) await turn(group, person);
  const r = key.replace(/key$/, "r");
  ana.store.set(r, elsewhere.get(r));
  refused(await advance(group.chat, ana, ana.store), "other-commit");
});

test("advance returns the session's job, so the page can show the range or the options", async () => {
  const poll = makeGroup(["ana", "ben", "cy"], [0, 1, 1]);
  await start(poll, "lunch", "P", { labels: ["soup", "<b>salad</b>"] });
  const first = await turn(poll, poll.people[0]);
  assert.deepEqual(first.job, { kind: "P", labels: ["soup", "<b>salad</b>"] });
  const total = makeGroup(["ana", "ben", "cy"], [5, 6, 7]);
  await start(total, "pay", "T", { min: "5", max: "90" });
  for (const out of (await playOut(total)).values()) {
    assert.deepEqual(out.job, { kind: "T", min: 5n, max: 90n });
  }
  const out = await advance("no codes here", poll.people[0], memoryStore());
  refused(out, "no-start");
  assert.equal(out.job, null);
});
