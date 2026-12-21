"use strict";
// This browser's saved key, codes and marks: where each lives, and checks as each is read.

const slot = (session, field) => `bu:${session.sid}:${session.name}:${field}`;
function forget(session, ...fields) {
  for (const field of fields) session.store.del(slot(session, field));
}
const hasSlot = (session, field) => session.store.get(slot(session, field)) !== null;

const DAMAGED = "The saved data for this session is damaged; press Forget everything.";

// why: the store lives outside this file and can be changed by hand, so a saved value is checked
// as it is read: a damaged one is one plain refusal, not an error deep in a later step
function saved(session, field, valid) {
  const text = session.store.get(slot(session, field));
  const value = jsonOf(text);
  if (text === null || valid(value)) return value;
  refuse("damaged", DAMAGED);
}

// why: two tabs sharing one store can both find a field empty and fill it; it is read again
// after the slow making, so the first value written is kept and both tabs show the same code
function keep(session, field, value, valid) {
  const key = slot(session, field);
  if (session.store.get(key) === null) session.store.set(key, JSON.stringify(value));
  return saved(session, field, valid);
}

const isKeys = (value) => typeof value?.jwk?.d === "string" && goodKey(value.pub, value.rand);
const isCodes = (value) => Array.isArray(value) && value.length === 2 &&
  value.every((code) => typeof code === "string");
// why 9: the X25519 base point, so the secret shared with it is the key's own public key
const BASE_POINT = Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? 9 : 0));

// why: a saved value can be changed by hand into one of the right shape; a key that does not
// import, or is not the private half of the saved public key, would fail deep in a later step
async function keyHolds({ jwk, pub }) {
  const privateKey = await crypto.subtle.importKey("jwk", jwk, X25519, false, ["deriveBits"]);
  const base = await crypto.subtle.importKey("raw", BASE_POINT, X25519, true, []);
  const shared = await crypto.subtle.deriveBits({ ...X25519, public: base }, privateKey, 256);
  return toB64(shared) === pub;
}

async function savedKeys(session) {
  const keys = saved(session, "key", isKeys);
  if (keys === null) return null;
  const holds = await keyHolds(keys).catch(() => false);
  return holds ? keys : refuse("damaged", DAMAGED);
}

// why: the saved C and R are posted as they are, so they must read back as my own codes
async function ownCode(session, text, kind) {
  const read = CODE.test(text) ? await codeIn(text) : null;
  const sameCode = read?.text === text && read.kind === kind;
  return sameCode && read.sid === session.sid && read.name === session.name;
}

async function savedCodes(session) {
  const codes = saved(session, "r", isCodes);
  if (codes === null) return null;
  const ours = await ownCode(session, codes[0], "C") && await ownCode(session, codes[1], "R");
  return ours ? codes : refuse("damaged", DAMAGED);
}
