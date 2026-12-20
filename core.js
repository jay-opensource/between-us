"use strict";
const B64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2,3})?$/;
const SID = String.raw`[a-z0-9-]{1,20}-[A-Za-z0-9]{4}`;
const NAME = String.raw`[\p{L}\p{M}\p{N}-]{1,20}`;
// why: at most 4 fields, so a long hostile paste is searched in linear time, not quadratic
const TAIL = String.raw`((?:\.[A-Za-z0-9+/-]+){0,4})\.([A-Za-z0-9+/]{6})`;
const CODE = new RegExp(String.raw`BU1\.(${SID})\.(${NAME})\.([SKCR])${TAIL}`, "u");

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
const nameKey = (name) => hexOf(new TextEncoder().encode(name));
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

// Node tests load this same file the page loads as a classic script; only Node has `module`.
if (typeof module !== "undefined") module.exports = { toB64, fromB64, hashOf, compareNames,
  makeCode, readChat };
