"use strict";
// Each test is an attack by one member (usually dee) who holds the whole chat and her own
// store, and posts codes she built by hand. Commits and masks are recomputed here from the
// formulas in the design, with node:crypto and Web Crypto; the pair keys and list hashes they
// start from come from core.js, whose tests in keys.test.js check them against node:crypto.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { advance, readChat, makeCode, newKeys, keyCode, pairKey, listHash } = require("../core.js");
const { memoryStore, makeGroup, post, start, turn, playOut } = require("./test_group.js");

const M = 2n ** 64n;
const b64 = (bytes) => Buffer.from(bytes).toString("base64").replace(/=+$/, "");
const parse = async (code) => (await readChat(code)).codes[0];
const commitOf = (sid, name, salt, masked) => {
  const json = JSON.stringify([sid, name, "C", salt, masked]);
  return b64(createHash("sha256").update(json, "utf8").digest().subarray(0, 16));
};
const shifted = (masked, delta) =>
  masked.split("-").map((v, i) => ((BigInt(v) + BigInt(delta[i] ?? 0)) % M + M) % M).join("-");
const everyone = async (group) => {
  const outs = [];
  for (const person of group.people) outs.push(await advance(group.chat, person, person.store));
  return outs;
};
function refusedNaming(outs, code, name) {
  for (const out of outs) {
    assert.equal(out.refusal?.code, code, JSON.stringify(out.refusal));
    assert.match(out.refusal.text, new RegExp(`\\b${name}\\b`));
    assert.equal(out.result, null);
  }
}
const round = async (group, edit) => {
  for (const person of group.people) await turn(group, person, edit);
};

// dee's real C and R, read from her own store after she pressed Next at the commit
async function deeHolds(group) {
  const sid = (await parse(group.chat)).sid;
  const dee = group.people.find((p) => p.name === "dee");
  const [c, r] = JSON.parse(dee.store.get(`bu:${sid}:dee:r`));
  return { sid, c: await parse(c), r: await parse(r) };
}

// dee posts a C built by `forge` in place of her own, and keeps the matching R in her store in
// place of her real one, as a changed page would, so her page reveals the forged R
function deeForges(group, forge) {
  return async (person, code) => {
    if (person.name !== "dee" || !code.includes(".C.")) return [code];
    const { sid, c, r } = await deeHolds(group);
    const [cFields, rFields] = forge(sid, c, r);
    const forged = [await makeCode(sid, "dee", "C", cFields),
      await makeCode(sid, "dee", "R", rFields)];
    person.store.set(`bu:${sid}:dee:r`, JSON.stringify(forged));
    return [forged[0]];
  };
}

// dee commits to her real masked vector moved by `delta`, then reveals that, all well formed
function forgeDee(group, delta) {
  return deeForges(group, (sid, c, r) => {
    const masked = shifted(r.fields[0], delta);
    const salt = r.fields[1];
    return [[c.fields[0], c.fields[1], commitOf(sid, "dee", salt, masked)], [masked, salt]];
  });
}

test("dee posts a second R with another answer and salt: refused, naming her", async () => {
  const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
  await start(group, "pay", "T", { min: 0, max: 100 });
  for (let i = 0; i < 3; i++) await round(group);
  const real = (await readChat(group.chat)).codes.find((c) => c.kind === "R" && c.name === "dee");
  const other = b64(Buffer.alloc(16, 7));
  post(group, "dee", await makeCode(real.sid, "dee", "R", [shifted(real.fields[0], [5]), other]));
  refusedNaming(await everyone(group), "twice", "dee");
});

test("dee changes her answer after the commit: an R not matching her C is refused", async () => {
  for (const salt of ["same", "new"]) {
    const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
    await start(group, "pay", "T", { min: 0, max: 100 });
    const edit = async (person, code) => {
      if (person.name !== "dee" || !code.includes(".R.")) return [code];
      const r = await parse(code);
      const newSalt = salt === "same" ? r.fields[1] : b64(Buffer.alloc(16, 9));
      return [await makeCode(r.sid, "dee", "R", [shifted(r.fields[0], [25]), newSalt])];
    };
    for (let i = 0; i < 3; i++) await round(group, edit);
    refusedNaming(await everyone(group), "changed", "dee");
  }
});

test("eve posts a key after the first commit: a note, and the result is still right", async () => {
  const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
  await start(group, "pay", "T", { min: 0, max: 100 });
  const sid = (await parse(group.chat)).sid;
  await round(group);
  await turn(group, group.people[0]);
  post(group, "eve", await keyCode(sid, "eve", await newKeys()));
  const outs = await playOut(group);
  for (const out of outs.values()) {
    assert.equal(out.result.total, 100n);
    assert.deepEqual(out.members, ["ana", "ben", "cy", "dee"]);
    assert.ok(out.notes.some((note) => /\beve\b/.test(note)), out.notes.join(" | "));
  }
  const late = await advance(group.chat, { name: "eve", answer: 1, ready: true }, memoryStore());
  assert.equal(late.refusal.code, "too-late");
});

test("eve posts a K as ana with a hidden character: left out with a note, result right", async () => {
  const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
  await start(group, "pay", "T", { min: 0, max: 100 });
  const sid = (await parse(group.chat)).sid;
  post(group, "eve", await keyCode(sid, "ana\uFE0F", await newKeys()));
  const outs = await playOut(group);
  for (const out of outs.values()) {
    assert.equal(out.result?.total, 100n, JSON.stringify(out.refusal));
    assert.deepEqual(out.members, ["ana", "ben", "cy", "dee"]);
    assert.ok(out.notes.some((note) => note.includes("ana<U+FE0F>")), out.notes.join(" | "));
  }
});

test("a commit for another member count or list hash is refused, naming its poster", async () => {
  const cases = [
    ["ben", (fields) => [String(Number(fields[0]) - 1), fields[1], fields[2]]],
    ["ben", (fields) => ["4.0", fields[1], fields[2]]],
    ["ben", (fields, other) => [fields[0], other, fields[2]]],
    ["ana", (fields, other) => [fields[0], other, fields[2]]],
  ];
  for (const [poster, change] of cases) {
    const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
    await start(group, "pay", "T", { min: 0, max: 100 });
    await round(group);
    const keys = (await readChat(group.chat)).codes.filter((c) => c.kind === "K");
    const three = keys.slice(0, 3).map(({ name, fields: [pub, rand] }) => ({ name, pub, rand }));
    const otherHash = await listHash(three);
    const edit = async (person, code) => {
      if (person.name !== poster || !code.includes(".C.")) return [code];
      const c = await parse(code);
      return [await makeCode(c.sid, poster, "C", change(c.fields, otherHash))];
    };
    await round(group, edit);
    refusedNaming(await everyone(group), "member-list", poster);
  }
});

test("dee copies ana's public key into her own K: refused, naming both", async () => {
  const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
  await start(group, "pay", "T", { min: 0, max: 100 });
  const edit = async (person, code) => {
    if (person.name !== "dee") return [code];
    const ana = (await readChat(group.chat)).codes.find((c) => c.name === "ana" && c.kind === "K");
    return [await makeCode(ana.sid, "dee", "K", [ana.fields[0], (await parse(code)).fields[1]])];
  };
  await round(group, edit);
  for (const out of await everyone(group)) {
    assert.equal(out.refusal.code, "same-key");
    assert.match(out.refusal.text, /\bana\b.*\bdee\b/);
  }
});

test("ana's store is cleared before or after her C: a plain refusal, no new answer", async () => {
  for (const rounds of [1, 2]) {
    const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
    await start(group, "pay", "T", { min: 0, max: 100 });
    for (let i = 0; i < rounds; i++) await round(group);
    const ana = { ...group.people[0], store: memoryStore() };
    const out = await advance(group.chat, ana, ana.store);
    assert.equal(out.refusal.code, "lost");
    assert.match(out.refusal.text, /^[^\n]+\.$/);
    assert.equal(out.next, null);
    assert.deepEqual(ana.store.keys(), []);
  }
});

test("dee forges her masked vector: counts outside 0..n or not adding to n refused", async () => {
  const cases = [
    ["P", [0, 0, 1, 2], [3, 0, 0], "bad-result"],
    ["P", [0, 0, 1, 2], [0, 0, -2], "bad-result"],
    ["B", [0, 0, 1, 2], [1, 0, 0], "bad-result"],
    ["P", [0, 0, 1, 2], [1, -1, 0], null],
    ["T", [10, 20, 30, 40], [1000], "bad-result"],
    ["T", [10, 20, 30, 40], [-101], "bad-result"],
  ];
  for (const [job, answers, delta, code] of cases) {
    const group = makeGroup(["ana", "ben", "cy", "dee"], answers);
    const options = job === "T" ? { min: 0, max: 100 } : { labels: ["a", "b", "c"] };
    await start(group, "forged", job, options);
    for (let i = 0; i < 3; i++) await round(group, await forgeDee(group, delta));
    const outs = await everyone(group);
    if (code) {
      for (const out of outs) assert.equal(out.refusal?.code, code, `${job} ${delta}`);
      continue;
    }
    // a lie that keeps every count in 0..n and the sum at n is not caught: a stated limit
    for (const out of outs) assert.deepEqual(out.result.counts, [3, 0, 1]);
  }
});

test("ben and dee try every one-hot answer and mask against ana's C: no match", async () => {
  const group = makeGroup(["ana", "ben", "dee"], [2, 0, 1]);
  const labels = ["w", "x", "y", "z"];
  await start(group, "vote", "P", { labels });
  await round(group);
  await turn(group, group.people[0]);
  const { codes } = await readChat(group.chat);
  const sid = codes[0].sid;
  const members = codes.filter((c) => c.kind === "K").map(({ name, fields: [pub, rand] }) => {
    return { name, pub, rand };
  });
  const hash = await listHash(members);
  const target = codes.find((c) => c.kind === "C" && c.name === "ana").fields[2];
  const masksWith = async (name) => {
    const { store } = group.people.find((p) => p.name === name);
    const { jwk } = JSON.parse(store.get(`bu:${sid}:${name}:key`));
    const key = await pairKey(jwk, members.find((m) => m.name === name), members[0]);
    return Promise.all(labels.map(async (_, i) => {
      const data = new TextEncoder().encode(JSON.stringify([sid, hash, "P", String(i)]));
      return Buffer.from(await crypto.subtle.sign("HMAC", key, data)).readBigUInt64BE(0);
    }));
  };
  const [ben, dee] = [await masksWith("ben"), await masksWith("dee")];
  const maskSets = [[], [ben], [dee], [ben, dee]];
  const candidates = labels.flatMap((_, v) => maskSets.map((set) => labels.map((__, i) => {
    return set.reduce((sum, masks) => (sum + masks[i]) % M, BigInt(i === v)).toString();
  }).join("-")));
  const seen = codes.flatMap((c) => c.fields).filter((f) => Buffer.from(f, "base64").length === 16);
  const salts = [...seen, b64(Buffer.alloc(16))];
  const matches = (salt) => candidates.filter((m) => commitOf(sid, "ana", salt, m) === target);
  for (const salt of salts) assert.deepEqual(matches(salt), [], salt);
  for (let i = 0; i < 3; i++) await round(group);
  const anaR = (await readChat(group.chat)).codes.find((c) => c.kind === "R" && c.name === "ana");
  const realSalt = anaR.fields[1];
  assert.deepEqual(matches(realSalt), [candidates[2 * maskSets.length + 3]]);
});

test("eve posts a K under ana's name before ana's own: ana is refused, nobody gets a total", async () => {
  const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
  await start(group, "pay", "T", { min: 0, max: 100 });
  const sid = (await parse(group.chat)).sid;
  const [ana] = group.people;
  await advance(group.chat, ana, ana.store);
  post(group, "eve", await keyCode(sid, "ana", await newKeys()));
  for (const person of group.people.slice(1)) await turn(group, person);
  for (let i = 0; i < 3; i++) await round(group);
  const outs = await everyone(group);
  assert.equal(outs[0].refusal?.code, "other-key", JSON.stringify(outs[0]));
  for (const out of outs) assert.equal(out.result, null, JSON.stringify(out.result));
});

test("eve, not a member, posts a C and an R: both left out with a note; fingerprints agree", async () => {
  const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
  await start(group, "pay", "T", { min: 0, max: 100 });
  const before = (await playOut(group)).get("ana").result.fingerprint;
  const { codes } = await readChat(group.chat);
  const sid = codes[0].sid;
  const [count, hash] = codes.find((c) => c.kind === "C").fields;
  const salt = b64(Buffer.alloc(16, 3));
  post(group, "eve", await makeCode(sid, "eve", "C", [count, hash, commitOf(sid, "eve", salt, "5")]));
  post(group, "eve", await makeCode(sid, "eve", "R", ["5", salt]));
  for (const out of await everyone(group)) {
    assert.equal(out.result?.total, 100n, JSON.stringify(out.refusal));
    assert.equal(out.result.fingerprint, before);
    assert.equal(out.notes.filter((note) => /\beve\b/.test(note)).length, 2, out.notes.join(" | "));
  }
});

test("dee's R matches her C but holds no numbers, or has no fields: refused, naming her", async () => {
  const salt = b64(Buffer.alloc(16, 5));
  const forged = {
    "not numbers": (sid, c) => [[...c.fields.slice(0, 2), commitOf(sid, "dee", salt, "abc")],
      ["abc", salt]],
    "no fields": (sid, c) => [c.fields, []],
  };
  for (const [what, forge] of Object.entries(forged)) {
    const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
    await start(group, "pay", "T", { min: 0, max: 100 });
    for (let i = 0; i < 3; i++) await round(group, deeForges(group, forge));
    const outs = await everyone(group);
    assert.ok(outs.every((out) => out.refusal?.code === "bad-reveal"), what);
    refusedNaming(outs, "bad-reveal", "dee");
  }
});

// eve hand-makes a start code with these labels (base64 of the text) and posts it
const LABELS = [
  ["not JSON", "not json"],
  ["cut JSON", "[\"a\","],
  ["the same label twice", '["yes","yes"]'],
  ["an empty label", '["yes",""]'],
  ["labels that are not text", '[{"x":1},{"y":2}]'],
  ["a number label", '["yes",1]'],
  ["labels alike but for a hidden character", '["yes","yes\u200b"]'],
  ["a label that shows its text reversed", '["no","\u202eon","yes"]'],
];

test("a start code whose labels are not valid is refused, naming its poster", async () => {
  for (const [what, text] of LABELS) {
    const labels = b64(Buffer.from(text, "utf8"));
    const chat = `eve: ${await makeCode("vote-abcd", "eve", "S", ["P", labels])}`;
    const out = await advance(chat, { name: "ana", answer: 0, ready: true }, memoryStore());
    assert.equal(out.refusal?.code, "bad-start", what);
    refusedNaming([out], "bad-start", "eve");
  }
});

// one character inside the fields of dee's code of `kind` is changed in the chat, as a judge
// editing the chat box would; gives back her intact code, so she can post it again
async function editDee(group, kind) {
  const { codes } = await readChat(group.chat);
  const code = codes.find((c) => c.kind === kind && c.name === "dee").text;
  const at = code.indexOf(`.${kind}.`) + 5;
  const edited = code.slice(0, at) + (code[at] === "Q" ? "R" : "Q") + code.slice(at + 1);
  group.chat = group.chat.replace(code, edited);
  return code;
}

const EDITS = [
  ["her R after the result", "R", (group) => playOut(group)],
  ["her K after the commits", "K", async (group) => [await round(group), await round(group)]],
  ["her C after the result", "C", (group) => playOut(group)],
];

test("one character of dee's code edited in the chat: the others are refused, naming her",
  async () => {
  for (const [what, kind, play] of EDITS) {
    const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
    await start(group, "pay", "T", { min: 0, max: 100 });
    await play(group);
    await editDee(group, kind);
    const outs = await everyone(group);
    refusedNaming(outs.slice(0, 3), "edited", "dee");
    assert.match(outs[0].refusal.text, /in this session is damaged or was changed/, what);
  }
});

// why a note: anyone can post a damaged C under any name, so a refusal would let one junk line
// stop the session; her missing C only keeps the others waiting for her
test("dee's C damaged: a note for all, her own page gives it again, then all finish",
  async () => {
  const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
  await start(group, "pay", "T", { min: 0, max: 100 });
  await round(group);
  await round(group);
  const intact = await editDee(group, "C");
  const outs = await everyone(group);
  for (const out of outs.slice(0, 3)) {
    assert.equal(out.refusal, null, JSON.stringify(out.refusal));
    assert.deepEqual(out.step.waitingFor, ["dee"]);
    assert.ok(out.notes.some((note) => /\bdee\b.*damaged/.test(note)), out.notes.join(" | "));
  }
  assert.equal(outs[3].next, intact, JSON.stringify(outs[3].refusal));
  assert.ok(outs[3].notes.some((note) => /\bdee\b.*damaged/.test(note)), outs[3].notes.join(" | "));
  post(group, "dee", outs[3].next);
  for (const out of (await playOut(group)).values()) {
    assert.equal(out.result?.total, 100n, JSON.stringify(out.refusal));
  }
});

test("a damaged K and C under a name with no intact code: notes only, result right", async () => {
  const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
  await start(group, "pay", "T", { min: 0, max: 100 });
  const sid = (await parse(group.chat)).sid;
  await round(group);
  for (const kind of ["K", "C"]) {
    const junk = await makeCode(sid, "zed", kind, [b64(Buffer.alloc(16, 5))]);
    post(group, "eve", junk.slice(0, -1) + (junk.endsWith("Q") ? "R" : "Q"));
  }
  for (const out of (await playOut(group)).values()) {
    assert.equal(out.result?.total, 100n, JSON.stringify(out.refusal));
    assert.ok(out.notes.some((note) => /\bzed\b/.test(note)), out.notes.join(" | "));
  }
});

test("dee's K gone after the commits: member-list, without blaming the first committer",
  async () => {
    const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
    await start(group, "pay", "T", { min: 0, max: 100 });
    await round(group);
    await round(group);
    const { codes } = await readChat(group.chat);
    group.chat = group.chat.replace(codes.find((c) => c.kind === "K" && c.name === "dee").text, "");
    const text = "The keys in the chat do not match the member list in ana's commit: a key code " +
      "is missing or changed, or ana committed to another list; start a new session.";
    for (const out of await everyone(group)) {
      assert.deepEqual(out.refusal, { code: "member-list", text });
    }
  });

test("a damaged copy beside the intact code, or with a hidden name: notes only, result right",
  async () => {
    const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
    await start(group, "pay", "T", { min: 0, max: 100 });
    const sid = (await parse(group.chat)).sid;
    const fake = await keyCode(sid, "ana\uFE0F", await newKeys());
    post(group, "eve", fake.slice(0, -1) + (fake.endsWith("Q") ? "R" : "Q"));
    await round(group);
    await round(group);
    post(group, "dee", await editDee(group, "C"));
    for (const out of (await playOut(group)).values()) {
      assert.equal(out.result?.total, 100n, JSON.stringify(out.refusal));
      assert.ok(out.notes.some((note) => /\bdee\b.*damaged/.test(note)), out.notes.join(" | "));
      assert.ok(out.notes.some((note) => note.includes("ana<U+FE0F>")), out.notes.join(" | "));
    }
  });

test("a damaged code from an older session is a note, and the new session finishes", async () => {
  const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
  await start(group, "first", "T", { min: 0, max: 100 });
  await playOut(group);
  await editDee(group, "R");
  await start(group, "again", "T", { min: 0, max: 100 });
  for (const out of (await playOut(group)).values()) {
    assert.equal(out.result?.total, 100n, JSON.stringify(out.refusal));
    assert.ok(out.notes.some((note) => /\bdee\b.*damaged/.test(note)), out.notes.join(" | "));
  }
});
