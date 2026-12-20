"use strict";
const P = 2n ** 255n - 19n;
const X25519 = { name: "X25519" };
const B64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2,3})?$/;
const SID = String.raw`[a-z0-9-]{1,20}-[A-Za-z0-9]{4}`;
const NAME = String.raw`[\p{L}\p{M}\p{N}-]{1,20}`;
// why: at most 4 fields, so a long hostile paste is searched in linear time, not quadratic
const TAIL = String.raw`((?:\.[A-Za-z0-9+/-]+){0,4})\.([A-Za-z0-9+/]{6})`;
const CODE = new RegExp(String.raw`BU1\.(${SID})\.(${NAME})\.([SKCR])${TAIL}`, "u");

function refuse(code, text) {
  throw Object.assign(new Error(text), { code, text });
}

const toB64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=+$/, "");

// why: one spelling per value, so a copied key cannot pass as new by changing its unused bits
function fromB64(text) {
  const bytes = Uint8Array.from(B64.test(text) ? atob(text) : "", (c) => c.charCodeAt(0));
  return toB64(bytes) === text ? bytes : null;
}

const sha256 = (text) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
// why: JSON of an array of strings is unambiguous (["1","12"] and ["11","2"] differ), and
// Python's json.dumps gives the same bytes, so an outside check can recompute every hash
const hashOf = (fields) => sha256(JSON.stringify(fields));
const hexOf = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
// why: hashes list names in UTF-8 byte order, as Python sorts them; JS "<" compares UTF-16
// units, which puts characters outside the BMP in another order
const nameKey = (name) => String.fromCharCode(...new TextEncoder().encode(name));
const compareNames = (a, b) => (nameKey(a) > nameKey(b)) - (nameKey(a) < nameKey(b));

// why: the check only catches a code damaged in copying; anyone can recompute it, so it says
// nothing about who wrote the code
async function makeCode(sid, name, kind, fields) {
  const body = ["BU1", sid, name, kind, ...fields].join(".").normalize("NFC");
  return `${body}.${toB64(await sha256(body)).slice(0, 6)}`;
}

async function readChat(chat) {
  const found = chat.normalize("NFC").replace(/\r\n/g, "\n").match(new RegExp(CODE, "gu"));
  const codes = [];
  const notes = [];
  for (const text of new Set(found)) {
    const [, sid, name, kind, rest] = CODE.exec(text);
    const code = { text, sid, name, kind, fields: rest.split(".").slice(1) };
    if ((await makeCode(sid, name, kind, code.fields)) === text) codes.push(code);
    else notes.push(`A code from ${name} is damaged or cut; ask them to post it again.`);
  }
  return { codes, notes };
}

// why: X25519 ignores the top bit and reduces mod p, so a key has other spellings that would
// pass the same-key check; read as 256 bits, only the spelling below p (top bit clear) gets in
const canonical = (bytes) => bytes?.length === 32 && BigInt(`0x${hexOf(bytes.toReversed())}`) < P;

function checkKeys(keyCodes) {
  const members = [];
  for (const { name, fields } of keyCodes) {
    const [pub, rand] = fields.map(fromB64);
    const valid = fields.length === 2 && rand?.length === 16 && canonical(pub);
    const again = members.find((m) => m.name === name);
    const twin = members.find((m) => m.pub === fields[0]);
    if (again) refuse("second-key", `${name} posted two different keys; start a new session.`);
    if (twin) refuse("same-key", `${twin.name} and ${name} share a key; start a new session.`);
    if (!valid) refuse("bad-key", `The key from ${name} is not valid; start a new session.`);
    members.push({ name, pub: fields[0], rand: fields[1] });
  }
  return members;
}

// why: the private key waits in the store as a JWK from the K to the C, so it is extractable
async function newKeys() {
  const pair = await crypto.subtle.generateKey(X25519, true, ["deriveBits"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const pub = toB64(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { jwk, pub, rand: toB64(crypto.getRandomValues(new Uint8Array(16))) };
}

const keyCode = (sid, name, keys) => makeCode(sid, name, "K", [keys.pub, keys.rand]);

const byName = (members) => [...members].sort((a, b) => compareNames(a.name, b.name));
const memberFields = (members) => byName(members).flatMap((m) => [m.name, m.pub, m.rand]);

// why: the names, keys and random values go into the hash with the shared secret, so a key
// copied or posted under another name gives another pair key and so other masks
async function pairKey(jwk, mine, other) {
  const own = await crypto.subtle.importKey("jwk", jwk, X25519, false, ["deriveBits"]);
  const theirs = await crypto.subtle.importKey("raw", fromB64(other.pub), X25519, true, []);
  const algorithm = { name: "X25519", public: theirs };
  // why: a small-order key gives an all-zero secret, which Web Crypto refuses (OperationError)
  const bits = await crypto.subtle.deriveBits(algorithm, own, 256).catch(() => null);
  if (!bits) refuse("no-secret", `The key from ${other.name} cannot be used; start a new session.`);
  const seed = await hashOf([toB64(bits), ...memberFields([mine, other])]);
  return crypto.subtle.importKey("raw", seed, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

const listHash = async (members) => toB64((await hashOf(memberFields(members))).slice(0, 16));

// Node tests load this same file the page loads as a classic script; only Node has `module`.
if (typeof module !== "undefined") module.exports = { toB64, fromB64, hashOf, compareNames,
  makeCode, readChat, canonical, checkKeys, newKeys, keyCode, pairKey, listHash };
