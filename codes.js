"use strict";
// Codes: the BU1 code format, making a code, and reading every code out of a pasted chat.

const SID = String.raw`[a-z0-9-]{1,20}-[A-Za-z0-9]{4}`;

// why: at most 4 fields, so a long hostile paste is searched in linear time, not quadratic
const FIELDS_AND_CHECK = String.raw`((?:\.[A-Za-z0-9+/-]+){0,4})\.([A-Za-z0-9+/]{6})`;
const CODE = new RegExp(String.raw`BU1\.(${SID})\.(${NAME})\.([SKCR])${FIELDS_AND_CHECK}`, "u");
const KINDS = { S: "start", K: "key", C: "commit", R: "reveal" };

// why: the check only catches a code damaged in copying; anyone can recompute it, so it says
// nothing about who wrote the code
const withCheck = async (body) => `${body}.${toB64(await sha256(body)).slice(0, 6)}`;
const makeCode = (sid, name, kind, fields) =>
  withCheck(["BU1", sid, name, kind, ...fields].join(".").normalize("NFC"));

// why: a word typed straight after a code (".Thanks") reads as one more field, so the check is
// looked for one part too far; the check covers the code alone, so the code is the longest
// start of the match whose check is right, and a code damaged in copying has none
async function codeIn(text) {
  const [, sid, name, kind, rest, check] = CODE.exec(text);
  if (unshown(name)) return null;
  const parts = [...rest.split(".").slice(1), check];
  for (let fieldCount = parts.length - 1; fieldCount >= 0; fieldCount--) {
    const fields = parts.slice(0, fieldCount);
    const code = await makeCode(sid, name, kind, fields);
    if (text.startsWith(code)) return { text: code, sid, name, kind, fields };
  }
  return null;
}

// why: reading each code-shaped match costs a hash or more, so a paste of very many is refused
// before any is read; a real chat of one group holds far fewer
const CODES_MAX = 5000;
function codeShaped(chat) {
  const found = new Set();
  const many = "This chat holds more than 5,000 codes; paste only the part with this session.";
  const matches = chat.normalize("NFC").matchAll(new RegExp(CODE, "gu"));
  for (const [text] of matches) {
    found.add(text);
    if (found.size > CODES_MAX) refuse("too-many", many);
  }
  return [...found];
}

async function readChat(chat) {
  const found = codeShaped(chat);
  const read = await Promise.all(found.map(codeIn));
  // keyed by the code itself, so a code with a word after it and the same code quoted
  // without it count once
  const codes = new Map(read.filter(Boolean).map((code) => [code.text, code]));
  const unread = found.filter((_, i) => !read[i]).map((text) => CODE.exec(text));
  const notes = unread.map(([, , name]) => leftOutNote(name));
  // why: codeIn leaves out every code whose name shows blank or like another, check or no
  // check, so such a code is never counted as damaged
  const shown = unread.filter(([, , name]) => !unshown(name));
  const damaged = shown.map(([, sid, name, kind]) => ({ sid, name, kind }));
  return { codes: [...codes.values()], notes, damaged };
}
