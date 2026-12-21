"use strict";
// Each test is one break-round finding, kept as the case that failed before its fix.
const test = require("node:test");
const assert = require("node:assert/strict");
const { advance, startCode, readChat } = require("../core.js");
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
