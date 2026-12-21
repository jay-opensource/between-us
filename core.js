"use strict";
// The engine's entry: advance reads the whole pasted chat and gives the next code or the result.

// why the parts are classic scripts that use each other's names as they are: the page is opened
// from a file, where only classic scripts load, and they share one global scope. The page loads
// the parts before this file; in Node, where each file has its own scope, the block at the end
// runs them as classic scripts in the one global scope, in the same order, so tests run the
// code the page runs

// why: with no newer start code the session just left would still be current, and reading it
// would make a fresh key there or refuse for the key just deleted
const LEFT_NOTE = "You left this session. When someone posts a new start code, " +
  "paste the chat and press Next.";

// why: the result deletes my key and R, so this mark is what tells an older copy of a finished
// session's chat from a new session; it does not keep the session current (see currentSid)
function finish(session) {
  forget(session, "r", "key");
  session.store.set(slot(session, "done"), "1");
}

// why the first C ends step 1: until then a newcomer can still post a K and join, as nothing
// fixes the member list sooner (see readSession)
function stepOf(session, uncommitted) {
  if (!session.commits.length) return 1;
  return uncommitted.length ? 2 : 3;
}

async function walk(chatText, me, store) {
  const name = nameOf(me?.name);
  // a chat that is not text holds no codes, so it gets the plain "no start code" refusal
  const chat = await readChat(typeof chatText === "string" ? chatText : "");
  const left = me.leave === true ? leave(chat.codes, name, store) : null;
  if (left && left === currentSid(chat.codes, name, store)) return { notes: [LEFT_NOTE] };
  const session = await readSession(chat, name, store);
  const uncommitted = missing(session.commits, session.members);
  const unrevealed = missing(session.reveals, session.members);
  const stepNumber = stepOf(session, uncommitted);
  const done = stepNumber === 3 && !unrevealed.length;
  const next = await nextCode(session, me, done);
  const result = done ? await resultOf(session) : null;
  if (result) finish(session);
  const step = { n: stepNumber, of: 3, waitingFor: stepNumber < 3 ? uncommitted : unrevealed };
  const members = session.members.map((member) => member.name);
  const committed = hasSlot(session, "r") || Boolean(mineIn(session.commits, session));
  return { next, result, step, members, notes: notesOf(session, chat), job: session.job,
    committed };
}

const OLDER_CHAT = "This chat is older than your own codes; paste the whole chat, up to now.";

// why: my saved R, or my mark of a finished session, was made when my K was in the chat, so a
// chat without my K is an older copy; a key made for it would never be posted, or would be a
// second K, and stall the session or turn its result into a refusal
async function freshKeys(session) {
  const posted = hasSlot(session, "r") || hasSlot(session, "done");
  const isMine = (code) => code.sid === session.sid && code.name === session.name;
  const ownKDamaged = session.damaged.some((code) => isMine(code) && code.kind === "K");
  // why: my K is in the chat but damaged, so the chat is not older; I can post my K again
  if (posted && ownKDamaged) refuse("edited", OWN_EDITED);
  if (posted) refuse("old-chat", OLDER_CHAT);
  return keep(session, "key", await newKeys(), isKeys);
}

const mineIn = (list, session) => named(list, session.name);

// why done first: a finished session needs nothing more from me, and a key left over from an
// older chat must not be taken for mine
async function nextCode(session, me, done) {
  const late = "The member list of this session is fixed; join the next session.";
  if (session.commits.length && !mineIn(session.members, session)) refuse("too-late", late);
  if (done) return null;
  const keys = await savedKeys(session);
  if (!mineIn(session.keys, session)) {
    return keyCode(session.sid, session.name, keys ?? await freshKeys(session));
  }
  if (keys) return me.ready ? commit(session, me, keys) : null;
  return commitOrReveal(session);
}

// why the other commit: an R for another C (a tab whose late write won) would be called a
// changed answer
async function commitOrReveal(session) {
  const [commitCode, revealCode] = (await savedCodes(session)) ?? [];
  const lost = "Your key and answer are not in this browser";
  // why: with my R in the chat I have done my part; the step says who the session waits for.
  // My mark of a finished session means my C and R were in the chat, so this is an older copy
  if (!commitCode && mineIn(session.reveals, session)) return null;
  if (!commitCode && hasSlot(session, "done")) refuse("old-chat", OLDER_CHAT);
  if (!commitCode) restart("lost", lost);
  if (!mineIn(session.commits, session)) return commitCode;
  const allCommitted = !missing(session.commits, session.members).length;
  if (!allCommitted || mineIn(session.reveals, session)) return null;
  const otherCommit = "Your commit in this browser is not the one in the chat";
  if (mineIn(session.commits, session).text !== commitCode) restart("other-commit", otherCommit);
  return revealCode;
}

const advance = (chatText, me, store) => safely(walk(chatText, me, store));
const startCode = (word, name, job, options) => safely(makeStart(word, name, job, options));

// Node tests load this same file the page loads as a classic script; only Node has `module`.
if (typeof module === "object") {
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const { runInThisContext } = require("node:vm");
  const parts = ["refusals.js", "encoding.js", "names.js", "codes.js", "keys.js", "store.js",
    "jobs.js", "session.js", "result.js"];
  for (const part of parts) {
    const file = join(__dirname, part);
    runInThisContext(readFileSync(file, "utf8"), { filename: file });
  }
  module.exports = { toB64, fromB64, hashOf, compareNames, makeCode, readChat, canonical,
    checkKeys, newKeys, keyCode, pairKey, listHash, advance, startCode };
}
