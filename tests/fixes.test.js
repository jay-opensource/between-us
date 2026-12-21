"use strict";
// Each test is one break-round finding, kept as the case that failed before its fix.
const test = require("node:test");
const assert = require("node:assert/strict");
const { advance, startCode, readChat, makeCode, newKeys, toB64 } = require("../core.js");
const { memoryStore, makeGroup, post, start, turn, playOut } = require("./test_group.js");

const sidOf = async (chat) => (await readChat(chat)).codes[0].sid;
const OLD_CHAT = {
  code: "old-chat",
  text: "This chat is older than your own codes; paste the whole chat, up to now.",
};

const show = (out) => JSON.stringify(out.refusal) ?? `${out.next}`;

async function everyone(group, ready = false) {
  const outs = [];
  for (const p of group.people) outs.push(await advance(group.chat, { ...p, ready }, p.store));
  return outs;
}

test("after ana commits, an older chat is refused with her store unchanged", async () => {
  const group = makeGroup(["ana", "ben", "cy"], ["10", "20", "30"]);
  await start(group, "rent", "T", { min: 0, max: 100 });
  const older = group.chat;
  for (let i = 0; i < 2; i++) for (const p of group.people) await turn(group, p);
  const [ana] = group.people;
  const before = ana.store.keys();
  const out = await advance(older, { ...ana, ready: false }, ana.store);
  assert.deepEqual(out.refusal, OLD_CHAT);
  assert.equal(out.next, null);
  assert.deepEqual(ana.store.keys(), before);
  for (const out of (await playOut(group)).values()) {
    assert.equal(out.result?.total, 60n, JSON.stringify(out.refusal));
  }
});

test("after a result, an older chat holding only the start code makes no key", async () => {
  const group = makeGroup(["ana", "ben", "cy"], ["10", "20", "30"]);
  await start(group, "rent", "T", { min: 0, max: 100 });
  const older = group.chat;
  await playOut(group);
  const sid = await sidOf(group.chat);
  for (const p of group.people) {
    assert.deepEqual(p.store.keys(), [`bu:${sid}:${p.name}:done`]);
    const out = await advance(older, { ...p, ready: false }, p.store);
    assert.deepEqual([out.refusal, out.next], [OLD_CHAT, null]);
    assert.deepEqual(p.store.keys(), [`bu:${sid}:${p.name}:done`]);
  }
  for (const out of await everyone(group, true)) {
    assert.equal(out.result?.total, 60n, show(out));
    assert.equal(out.next, null);
  }
});

test("the mark of a finished session does not keep it current over a new start code",
  async () => {
    const group = makeGroup(["ana", "ben", "cy"], ["10", "20", "30"]);
    await start(group, "rent", "T", { min: 0, max: 100 });
    const older = group.chat;
    await playOut(group);
    const [ana] = group.people;
    await advance(older, { ...ana, ready: false }, ana.store);
    post(group, "ben", (await startCode("rent", "ben", "T", { min: 0, max: 100 })).next);
    const sid = (await readChat(group.chat)).codes.at(-1).sid;
    for (const out of await everyone(group)) {
      assert.ok(out.next?.startsWith(`BU1.${sid}.`), show(out));
    }
    const left = await advance(group.chat, { name: "ana", leave: true }, ana.store);
    assert.equal(left.refusal, null);
    assert.ok(ana.store.keys().some((key) => key.endsWith(":done")), ana.store.keys().join());
  });
test("a stray saved slot does not keep me in an old session, and Leave is not needed",
  async () => {
    const group = makeGroup(["ana", "ben", "cy"], ["5", "6", "7"]);
    await start(group, "old", "T", { min: 0, max: 100 });
    const oldSid = await sidOf(group.chat);
    await start(group, "new", "T", { min: 0, max: 100 });
    const newSid = (await readChat(group.chat)).codes.at(-1).sid;
    const ana = { name: "ana" };
    const store = memoryStore();
    store.set(`bu:${oldSid}:ana:x`, "1");
    const out = await advance(group.chat, ana, store);
    assert.ok(out.next?.startsWith(`BU1.${newSid}.ana.K.`), show(out));
  });

// one character in the fields of `name`'s code of `kind` is changed in the chat; gives back the
// intact code
async function damage(group, name, kind) {
  const { codes } = await readChat(group.chat);
  const code = codes.findLast((c) => c.kind === kind && c.name === name).text;
  const at = code.indexOf(`.${kind}.`) + 5;
  group.chat = group.chat.replace(code, code.slice(0, at) + (code[at] === "Q" ? "R" : "Q") +
    code.slice(at + 1));
  return code;
}

const totals = async (group) => [...(await playOut(group)).values()].map((out) =>
  out.result ? `${out.result.total}` : show(out));

test("a junk line under a member's name never stops the session", async () => {
  for (const kind of ["S", "K", "C", "R"]) {
    const group = makeGroup(["ana", "ben", "cy"], ["5", "6", "7"]);
    await start(group, "pay", "T", { min: 0, max: 100 });
    for (const p of group.people) await turn(group, p);
    post(group, "zed", `BU1.${await sidOf(group.chat)}.ben.${kind}.AAAAAA`);
    assert.deepEqual(await totals(group), ["18", "18", "18"], kind);
  }
});

test("a junk S or C under a member's name posted early is a note at every step, for all",
  async () => {
  for (const kind of ["S", "C"]) {
    const group = makeGroup(["ana", "ben", "cy"], ["5", "6", "7"]);
    await start(group, "pay", "T", { min: 0, max: 100 });
    post(group, "zed", `BU1.${await sidOf(group.chat)}.ben.${kind}.AAAAAA`);
    for (let i = 0; i < 3; i++) {
      for (const p of group.people) assert.equal((await turn(group, p)).refusal, null, kind);
    }
  }
});

test("my own R damaged after the result: my page says to post it again myself", async () => {
  const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
  await start(group, "pay", "T", { min: 0, max: 100 });
  await playOut(group);
  await damage(group, "dee", "R");
  const outs = await everyone(group);
  const text = "Your own code in this session is damaged or was changed in the chat; " +
    "post it again from your sent messages.";
  assert.deepEqual(outs[3].refusal, { code: "edited", text });
  for (const out of outs.slice(0, 3)) assert.match(out.refusal?.text, /A code from dee /);
});

test("my own K damaged after my commit: my page says to post it again myself", async () => {
  const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
  await start(group, "pay", "T", { min: 0, max: 100 });
  for (let i = 0; i < 2; i++) for (const p of group.people) await turn(group, p);
  const intact = await damage(group, "dee", "K");
  const outs = await everyone(group);
  assert.equal(outs[3].refusal?.code, "edited");
  assert.match(outs[3].refusal.text, /^Your own code /);
  post(group, "dee", intact);
  assert.deepEqual(await totals(group), ["100", "100", "100", "100"]);
});

test("a name edited in a C blames nobody: a note, and the poster's page gives the C again",
  async () => {
    const group = makeGroup(["ann", "anb", "cy"], ["1", "2", "3"]);
    await start(group, "pay", "T", { min: 0, max: 10 });
    for (const p of group.people) await turn(group, p);
    await turn(group, group.people[1]);
    const { codes } = await readChat(group.chat);
    const intact = codes.find((c) => c.kind === "C").text;
    group.chat = group.chat.replace(intact, intact.replace(".anb.C.", ".ann.C."));
    const outs = await everyone(group);
    for (const out of outs) assert.equal(out.refusal, null, show(out));
    assert.ok(outs[0].notes.some((note) => /\bann\b.*damaged/.test(note)), outs[0].notes.join());
    assert.equal(outs[1].next, intact);
  });

test("the starter's damaged K is a note before the commits and after: an S is not joining",
  async () => {
    const group = makeGroup(["ana", "ben", "cy", "dee"], ["1", "2", "3", "4"]);
    await start(group, "pay", "T", { min: 0, max: 10 });
    for (const p of group.people) await turn(group, p);
    await damage(group, "ana", "K");
    const outs = await everyone(group);
    for (const out of outs) assert.equal(out.refusal, null, show(out));
    assert.ok(outs[1].notes.some((note) => /\bana\b.*damaged/.test(note)), outs[1].notes.join());
    const others = { ...group, people: group.people.slice(1) };
    assert.deepEqual(await totals(others), ["9", "9", "9"]);
  });

test("a saved key with the posted public key but another random value is not mine",
  async () => {
    const group = makeGroup(["ana", "ben", "cy"], ["1", "2", "3"]);
    await start(group, "pay", "T", { min: 0, max: 10 });
    for (const p of group.people) await turn(group, p);
    const [ana] = group.people;
    const slot = `bu:${await sidOf(group.chat)}:ana:key`;
    const keys = JSON.parse(ana.store.get(slot));
    const rand = keys.rand.startsWith("A") ? `B${keys.rand.slice(1)}` : `A${keys.rand.slice(1)}`;
    ana.store.set(slot, JSON.stringify({ ...keys, rand }));
    const out = await advance(group.chat, ana, ana.store);
    assert.equal(out.refusal?.code, "other-key", show(out));
  });

const DAMAGED = {
  code: "damaged",
  text: "The saved data for this session is damaged; press Forget everything.",
};

// rounds of turns, then ana's saved `field` is changed by `change`, then she presses Next
async function savedChanged(rounds, field, change) {
  const group = makeGroup(["ana", "ben", "cy"], ["5", "6", "7"]);
  await start(group, "pay", "T", { min: 0, max: 100 });
  for (let i = 0; i < rounds; i++) for (const p of group.people) await turn(group, p);
  const [ana] = group.people;
  const slot = `bu:${await sidOf(group.chat)}:ana:${field}`;
  ana.store.set(slot, JSON.stringify(await change(JSON.parse(ana.store.get(slot)), group)));
  return advance(group.chat, ana, ana.store);
}

test("a saved key that does not import or is not the saved public key's: damaged", async () => {
  const other = await newKeys();
  const changes = [
    (keys) => ({ ...keys, jwk: { d: "AAAA" } }),
    (keys) => ({ ...keys, jwk: { ...keys.jwk, d: "AAAA" } }),
    (keys) => ({ ...keys, jwk: other.jwk }),
  ];
  for (const change of changes) {
    assert.deepEqual((await savedChanged(1, "key", change)).refusal, DAMAGED, `${change}`);
  }
});

test("a saved C and R that are not my own codes of this session: damaged", async () => {
  const changes = [
    () => ["hello", "world"],
    ([c, r]) => [r, c],
    ([c]) => [c, c],
    ([c, r]) => [c, `${r}.extra`],
    ([c, r]) => [c.replace(".ana.", ".ben."), r],
    async ([, r]) => [await makeCode("other-AAAA", "ana", "C", ["1"]), r],
  ];
  for (const change of changes) {
    assert.deepEqual((await savedChanged(2, "r", change)).refusal, DAMAGED, `${change}`);
  }
});

test("an option of 100 characters is taken, 101 or 200,000 is refused saying the limit",
  async () => {
    const text = "An option is at most 100 characters; shorten the long one.";
    assert.equal((await startCode("w", "ana", "P", { labels: ["a".repeat(100), "b"] })).refusal,
      null);
    for (const size of [101, 200000]) {
      const out = await startCode("w", "ana", "P", { labels: ["a".repeat(size), "b"] });
      assert.deepEqual(out.refusal, { code: "bad-start", text }, `${size}`);
    }
  });

test("a start code in the chat with an option over 100 characters names its poster",
  async () => {
    for (const size of [101, 200000]) {
      const labels = Buffer.from(JSON.stringify(["a".repeat(size), "b"])).toString("base64");
      const start = await makeCode("vote-abcd", "eve", "S", ["P", labels.replace(/=+$/, "")]);
      const out = await advance(`eve: ${start}\n`, { name: "ana" }, memoryStore());
      const text = "eve's start code is invalid; start a new session.";
      assert.deepEqual(out.refusal, { code: "bad-start", text }, `${size}`);
    }
    const labels = Buffer.from(JSON.stringify(["a".repeat(100), "b"])).toString("base64");
    const start = await makeCode("vote-abcd", "eve", "S", ["P", labels.replace(/=+$/, "")]);
    const out = await advance(`eve: ${start}\n`, { name: "ana" }, memoryStore());
    assert.ok(out.next?.startsWith("BU1.vote-abcd.ana.K."), show(out));
  });

test("base64 of any length, past what fits in one call's arguments", () => {
  for (const size of [0, 1, 4095, 4096, 4097, 300000]) {
    const bytes = Buffer.alloc(size, 7);
    assert.equal(toB64(bytes), bytes.toString("base64").replace(/=+$/, ""), `${size}`);
  }
});

test("a name must start with a letter or a digit, typed or read from the chat", async () => {
  const text = "A name is 1 to 20 letters, digits or dashes, starting with a letter or a digit, " +
    "with no spaces or hidden characters.";
  const group = makeGroup(["ana", "ben", "cy"], ["5", "6", "7"]);
  await start(group, "pay", "T", { min: 0, max: 100 });
  for (const name of ["\u0301", "\u0301ana", "-ana", "-"]) {
    const typed = await startCode("w", name, "T", { min: 0, max: 9 });
    assert.deepEqual(typed.refusal, { code: "bad-name", text }, name);
    const out = await advance(group.chat, { name }, memoryStore());
    assert.deepEqual(out.refusal, { code: "bad-name", text }, name);
  }
  for (const name of ["ana", "1ana", "ana-1", "\u00E9", "e\u0301"]) {
    assert.equal((await startCode("w", name, "T", { min: 0, max: 9 })).refusal, null, name);
  }
});

test("a code from a name that starts with a mark is left out, shown by code point", async () => {
  const group = makeGroup(["ana", "ben", "\u0301"], ["5", "6", "7"]);
  await start(group, "pay", "T", { min: 0, max: 100 });
  for (const p of group.people.slice(0, 2)) await turn(group, p);
  const sid = await sidOf(group.chat);
  const mark = await makeCode(sid, "\u0301", "K", ["x"]);
  for (const code of [mark, `${mark.slice(0, -1)}${mark.endsWith("Q") ? "R" : "Q"}`]) {
    const { codes, notes, damaged } = await readChat(`${group.chat}\nzed: ${code}`);
    assert.equal(codes.length, 3);
    const note = "Left out a code from <U+0301>: its name does not start with a letter or a digit.";
    assert.deepEqual([notes, damaged], [[note], []]);
  }
});

test("a chat of 5,000 distinct code-shaped lines is read; 5,001 is refused at once",
  async () => {
    const line = (i) => `BU1.pay-abcd.x${i}.K.AAAA.BBBB.CCCCCC\n`;
    const chat = (n) => `${Array.from({ length: n }, (_, i) => line(i)).join("")}`;
    const read = await advance(chat(5000), { name: "ana" }, memoryStore());
    assert.equal(read.refusal?.code, "no-start");
    const text = "This chat holds more than 5,000 codes; paste only the part with this session.";
    const started = Date.now();
    const refused = await advance(chat(500000), { name: "ana" }, memoryStore());
    assert.deepEqual(refused.refusal, { code: "too-many", text });
    assert.ok(Date.now() - started < 2000, `${Date.now() - started} ms`);
    assert.deepEqual((await advance(chat(5001), { name: "ana" }, memoryStore())).refusal,
      { code: "too-many", text });
    assert.equal((await advance(line(1).repeat(9000), { name: "ana" }, memoryStore()))
      .refusal?.code, "no-start");
  });

test("a typed start that is wrong says which part: the job, the options or the range",
  async () => {
    const cases = [
      ["X", { labels: ["a", "b"] }, "Choose a job: Total, Poll or Spread over bands."],
      [["P"], { labels: ["a", "b"] }, "Choose a job: Total, Poll or Spread over bands."],
      ["T", { min: 9000, max: 100 }, "The minimum is bigger than the maximum; swap them."],
      ["T", { min: -1, max: 9 }, "The minimum and the maximum are whole numbers from 0, in " +
        "digits, with no leading zeros."],
      ["T", { min: "01", max: 9 }, "The minimum and the maximum are whole numbers from 0, in " +
        "digits, with no leading zeros."],
      ["T", null, "The minimum and the maximum are whole numbers from 0, in digits, with no " +
        "leading zeros."],
      ["P", { labels: ["only"] }, "Give 2 to 20 options, one per line."],
      ["B", { labels: Array.from({ length: 21 }, (_, i) => `${i}`) },
        "Give 2 to 20 options, one per line."],
      ["P", null, "Give 2 to 20 options, one per line."],
      ["P", { labels: ["yes", "yes "] }, "Each option needs text that shows, with no " +
        "characters that turn text around, and no two may look alike."],
      ["P", { labels: ["no", "\u202Eon"] }, "Each option needs text that shows, with no " +
        "characters that turn text around, and no two may look alike."],
    ];
    for (const [job, options, text] of cases) {
      const out = await startCode("w", "ana", job, options);
      assert.deepEqual(out.refusal, { code: "bad-start", text }, `${job} ${text}`);
    }
  });

test("a typed range too big for any group says so without a group size", async () => {
  const text = "The top of the range is too big: added up for a group, the total would not fit; " +
    "use a smaller one.";
  for (const max of ["10000000000000000000000", 3074457345618258603n]) {
    const out = await startCode("w", "ana", "T", { min: 0, max });
    assert.deepEqual(out.refusal, { code: "too-big", text }, `${max}`);
  }
  assert.equal((await startCode("w", "ana", "T", { min: 0, max: 3074457345618258602n }))
    .refusal, null);
});

test("options that differ only in the width of a gap are one option; look-alike letters are not",
  async () => {
    const alike = [["a b", "a  b"], ["a b", "a\tb"], ["a b", "a\u00A0b"], ["a b", "a\n b"]];
    for (const labels of alike) {
      const out = await startCode("t", "ana", "P", { labels: [...labels, "c"] });
      assert.equal(out.refusal?.code, "bad-start", JSON.stringify(labels));
    }
    // a Cyrillic "о" is another letter to the code: a known limit, named in the README
    assert.equal((await startCode("t", "ana", "P", { labels: ["Mon", "M\u043En"] })).refusal,
      null);
    assert.equal((await startCode("t", "ana", "P", { labels: ["a b", "ab"] })).refusal, null);
  });

test("a finished session missing one R: the others are not told their key is lost",
  async () => {
    const group = makeGroup(["ana", "ben", "cy", "dee"], [10, 20, 30, 40]);
    await start(group, "pay", "T", { min: 0, max: 100 });
    await playOut(group);
    const { codes } = await readChat(group.chat);
    const bens = codes.find((c) => c.kind === "R" && c.name === "ben").text;
    // removed, or its session id changed, so it belongs to no session
    const moved = group.chat.replace(bens, bens.replace("BU1.pay-", "BU1.pax-"));
    for (const chat of [group.chat.replace(bens, ""), moved]) {
      const outs = await everyone({ ...group, chat });
      for (const out of [outs[0], ...outs.slice(2)]) {
        assert.equal(out.refusal, null, show(out));
        assert.deepEqual(out.step.waitingFor, ["ben"]);
      }
    }
  });

test("a junk line under a late, non-member name is a note: the session finishes", async () => {
  for (const kind of ["K", "C", "R"]) {
    const group = makeGroup(["ann", "ben", "cat"], ["3", "4", "5"]);
    await start(group, "pay", "T", { min: 0, max: 10 });
    for (const p of group.people) await turn(group, p);
    const zed = { name: "zed", answer: "1", ready: true, store: memoryStore() };
    const late = (await advance(group.chat, zed, zed.store)).next;
    await turn(group, group.people[0]);
    post(group, "zed", late);
    post(group, "mallory", `BU1.${await sidOf(group.chat)}.zed.${kind}.AAAAAA`);
    assert.deepEqual(await totals(group), ["12", "12", "12"], kind);
  }
});

test("after a result, an older chat with my K but not my R: old-chat, not a step to redo",
  async () => {
    const group = makeGroup(["ann", "ben", "cat"], ["1", "2", "3"]);
    await start(group, "old", "T", { min: 0, max: 9 });
    await playOut(group);
    const [ann] = group.people;
    const lines = group.chat.split("\n");
    const upTo = (kind) => lines.slice(0, lines.findIndex((l) => l.includes(`.ann.${kind}.`)));
    for (const kind of ["C", "R"]) {
      for (const ready of [false, true]) {
        const out = await advance(`${upTo(kind).join("\n")}\n`, { ...ann, ready }, ann.store);
        assert.deepEqual([out.refusal, out.next], [OLD_CHAT, null], `${kind} ${ready}`);
      }
    }
    const { codes } = await readChat(group.chat);
    const bens = codes.find((c) => c.kind === "R" && c.name === "ben").text;
    const outs = await everyone({ ...group, chat: group.chat.replace(bens, "") });
    assert.deepEqual(outs[1].refusal, OLD_CHAT);
    for (const out of [outs[0], outs[2]]) assert.deepEqual(out.step.waitingFor, ["ben"]);
  });

test("my own K damaged after I made my C but before posting it: the own-code sentence",
  async () => {
    const group = makeGroup(["ann", "ben", "cat"], ["1", "2", "3"]);
    await start(group, "ownk", "T", { min: 0, max: 9 });
    for (const p of group.people) await turn(group, { ...p, ready: false });
    const [ann] = group.people;
    const made = await advance(group.chat, ann, ann.store);
    assert.ok(made.next?.includes(".ann.C."), show(made));
    await damage(group, "ann", "K");
    const text = "Your own code in this session is damaged or was changed in the chat; " +
      "post it again from your sent messages.";
    assert.deepEqual((await advance(group.chat, ann, ann.store)).refusal, { code: "edited", text });
  });

test("the option limit counts what people see, however the text is spelled", async () => {
  const taken = [
    "\u00E9".repeat(60), "e\u0301".repeat(60), "\u00E9".repeat(100), "e\u0301".repeat(100),
    "\u0915\u093F".repeat(51), "\u0915\u093F".repeat(100), "\u{1F44D}\u{1F3FD}".repeat(100),
  ];
  for (const label of taken) {
    const out = await startCode("w", "ana", "P", { labels: [label, "b"] });
    assert.equal(out.refusal, null, `${[...label].length} code points`);
  }
  const text = "An option is at most 100 characters; shorten the long one.";
  for (const label of ["e\u0301".repeat(101), "a".repeat(101), "\u0915\u093F".repeat(101)]) {
    const out = await startCode("w", "ana", "P", { labels: [label, "b"] });
    assert.deepEqual(out.refusal, { code: "bad-start", text }, `${[...label].length} code points`);
  }
});

test("advance says my answer is fixed once my C is saved or posted, not when refused or left",
  async () => {
    const group = makeGroup(["ana", "ben", "cy"], ["100", "20", "30"]);
    await start(group, "lock", "T", { min: 0, max: 1000 });
    for (const p of group.people) await turn(group, p);
    const [ana, ben] = group.people;
    assert.equal((await advance(group.chat, { ...ana, ready: false }, ana.store)).committed, false);
    const made = await advance(group.chat, ana, ana.store);
    assert.equal(made.committed, true, "saved here, not yet posted");
    const again = await advance(group.chat, { ...ana, answer: "900" }, ana.store);
    assert.deepEqual([again.next, again.committed], [made.next, true]);
    post(group, "ana", made.next);
    assert.equal((await advance(group.chat, ana, ana.store)).committed, true, "posted");
    assert.equal((await advance(group.chat, { ...ben, ready: false }, ben.store)).committed, false);
    assert.equal((await advance("", ana, ana.store)).committed, false, "refused");
    const left = await advance(group.chat, { ...ana, leave: true }, ana.store);
    assert.equal(left.committed, false, "left");
  });
