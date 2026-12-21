"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { toB64, fromB64, hashOf, compareNames, makeCode, readChat } = require("../core.js");

const sha = (text) => createHash("sha256").update(text, "utf8").digest();
const bytes = (n, seed) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + seed * 101) % 256);
const sid = "team-pay-Ab3x";
const keyOf = (name, seed) =>
  makeCode(sid, name, "K", [toB64(bytes(32, seed)), toB64(bytes(16, seed))]);
const texts = async (chat) => (await readChat(chat)).codes.map((c) => c.text);

test("base64 without padding matches Node's encoder and decodes back, for 0 to 40 bytes", () => {
  for (let n = 0; n <= 40; n++) {
    const data = bytes(n, n);
    const expected = Buffer.from(data).toString("base64").replace(/=+$/, "");
    assert.equal(toB64(data), expected);
    assert.deepEqual(fromB64(expected), data);
  }
  assert.equal(toB64(new Uint8Array([251, 255]).buffer), "+/8");
});

test("base64 refuses bad characters, bad lengths, padding and non-zero unused bits", () => {
  const bad = ["a", "abcde", "ab=", "ab==", "a b", "ab!c", "ab-c", "ab_c", "AB", "AAB", "Zm9vYh"];
  const good = ["", "AA", "AAE", "AAAA", "Zm9vYg"];
  for (const text of bad) assert.equal(fromB64(text), null, text);
  for (const text of good) assert.notEqual(fromB64(text), null, text);
});

test("hashOf is SHA-256 over the UTF-8 bytes of the JSON array", async () => {
  const hex = async (fields) => Buffer.from(await hashOf(fields)).toString("hex");
  assert.equal(await hex(["1", "12"]), sha('["1","12"]').toString("hex"));
  assert.equal(await hex(["गौरव", "a\"b"]), sha('["गौरव","a\\"b"]').toString("hex"));
  assert.notEqual(await hex(["1", "12"]), await hex(["11", "2"]));
});

test("names compare in UTF-8 byte order, not in JS string order", () => {
  const bmp = "\uFF41";
  const astral = "\u{10400}";
  assert.equal(bmp < astral, false);
  assert.ok(compareNames(bmp, astral) < 0);
  assert.ok(compareNames(astral, bmp) > 0);
  assert.equal(compareNames("ana", "ana"), 0);
  const names = ["ben", astral, "ana", "José", bmp, "गौरव", "an", "தமிழ்", "Ana"];
  const byBytes = [...names].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  assert.deepEqual([...names].sort(compareNames), byBytes);
});

test("a code is BU1, sid, name, kind and fields, then 6 base64 characters of SHA-256", async () => {
  const code = await makeCode(sid, "ana", "R", ["12-0-18446744073709551615", "AAAA"]);
  const body = "BU1.team-pay-Ab3x.ana.R.12-0-18446744073709551615.AAAA";
  assert.equal(code, `${body}.${sha(body).toString("base64").slice(0, 6)}`);
  const nfd = await makeCode(sid, "Jose\u0301", "K", []);
  assert.equal(nfd, await makeCode(sid, "Jos\u00e9", "K", []));
});

test("reading a code gives back its parts", async () => {
  const code = await makeCode(sid, "ana", "S", ["T", toB64(bytes(40, 1)), "0", "100"]);
  const { codes, notes } = await readChat(`ana: ${code}`);
  const parts = { text: code, sid, name: "ana", kind: "S" };
  assert.deepEqual(codes, [{ ...parts, fields: ["T", toB64(bytes(40, 1)), "0", "100"] }]);
  assert.deepEqual(notes, []);
});

test("pasted chats give exactly the codes in them, in chat order, each once", async () => {
  const [A, B, C] = [await keyOf("ana", 1), await keyOf("ben", 2), await keyOf("cy", 3)];
  const whatsApp = [
    `[20/12/2026, 14:03:11] ana: ${A}`,
    `[20/12/2026, 14:03:40] ben: ${B}`,
    `[20/12/2026, 14:04:02] cy: ${C}`,
  ];
  const cases = [
    ["WhatsApp", whatsApp.join("\n"), [A, B, C]],
    ["Slack", `ana  2:03 PM\n${A}\nben  2:04 PM\n${B}\ncy  2:05 PM\n${C}\n`, [A, B, C]],
    ["quoted reply", `${whatsApp[0]}\n[20/12/2026, 14:05:00] ben: > ${A}\nmine: ${B}`, [A, B]],
    ["punctuation", `ana: here it is: ${A}.\nben: ${B}, thanks\ncy: (${C})`, [A, B, C]],
    ["CRLF", whatsApp.join("\r\n") + "\r\n", [A, B, C]],
    ["two pastes of one code", `${A}\n${A}\n${B}\n${A}`, [A, B]],
  ];
  for (const [name, chat, expected] of cases) {
    assert.deepEqual(await texts(chat), expected, name);
    assert.deepEqual((await readChat(chat)).notes, [], name);
  }
});

test("names in other scripts are read, also from a chat converted to NFD", async () => {
  const names = ["Jos\u00e9", "गौरव", "தமிழ்"];
  const made = [await keyOf(names[0], 4), await keyOf(names[1], 5), await keyOf(names[2], 6)];
  const chat = names.map((name, i) => `[20/12/2026, 14:0${i}:00] ${name}: ${made[i]}`).join("\n");
  assert.notEqual(chat.normalize("NFD"), chat);
  const { codes, notes } = await readChat(chat.normalize("NFD"));
  assert.deepEqual(codes.map((c) => c.text), made);
  assert.deepEqual(codes.map((c) => c.name), names);
  assert.deepEqual(notes, []);
});

test("a changed character or a code cut over two lines is a note naming the poster", async () => {
  const A = await keyOf("ana", 1);
  const at = A.indexOf(".K.") + 13;
  const changed = A.slice(0, at) + (A[at] === "Q" ? "R" : "Q") + A.slice(at + 1);
  const cut = A.slice(0, at) + "\n" + A.slice(at);
  for (const chat of [`ana: ${changed}`, `ana: ${cut}`, `ana: ${cut.replace("\n", "\r\n")}`]) {
    const { codes, notes } = await readChat(chat);
    assert.deepEqual(codes, []);
    assert.equal(notes.length, 1);
    assert.match(notes[0], /\bana\b/);
  }
  const [B, C] = [await keyOf("ben", 2), await keyOf("cy", 3)];
  const { codes, notes } = await readChat(`${B}\nana: ${changed}\n${C}`);
  assert.deepEqual(codes.map((c) => c.text), [B, C]);
  assert.equal(notes.length, 1);
});

test("a code followed by a word with no space is read, and the word is left out", async () => {
  const cases = [
    ["ana", "K", [toB64(bytes(32, 1)), toB64(bytes(16, 1))]],
    ["ben", "C", ["4", toB64(bytes(16, 2)), toB64(bytes(16, 3))]],
    ["cy", "R", ["12-0-18446744073709551615", toB64(bytes(16, 4))]],
    ["dee", "S", ["T", "0", "100000"]],
    ["eve", "S", ["P", toB64(bytes(40, 5))]],
  ];
  const tails = ["", ".Thanks", ".Thanks!", ".Please send yours", ".ok", ".123456", ".Thanks.Bye",
    ".Thanksgiving", ".Thanks.Byebye", ".ok.Thanks", ". Thanks", "Thanks"];
  for (const [name, kind, fields] of cases) {
    const text = await makeCode(sid, name, kind, fields);
    for (const tail of tails) {
      const read = await readChat(`${name}: ${text}${tail}`);
      assert.deepEqual(read, { codes: [{ text, sid, name, kind, fields }], notes: [], damaged: [] },
        tail);
    }
  }
});

test("a code with a word after it and the same code quoted without it count once", async () => {
  const A = await keyOf("ana", 1);
  const B = await keyOf("ben", 2);
  const chat = `ana: ${A}.Thanks\nben: > ${A}\n${B}\ncy: ${A}.ok.Thanks\n${B}.Bye`;
  assert.deepEqual(await texts(chat), [A, B]);
  assert.deepEqual((await readChat(chat)).notes, []);
});

test("a damaged code with a word after it is still a note naming its poster", async () => {
  const A = await keyOf("ana", 1);
  const at = A.indexOf(".K.") + 13;
  const changed = A.slice(0, at) + (A[at] === "Q" ? "R" : "Q") + A.slice(at + 1);
  const S = await makeCode(sid, "ana", "S", ["T", "0", "100000"]);
  const badCheck = S.slice(0, -1) + (S.endsWith("Q") ? "R" : "Q");
  for (const code of [changed, badCheck]) {
    for (const tail of ["", ".Thanks", ".Thanks.Bye", ".ok", ".123456"]) {
      const { codes, notes } = await readChat(`ana: ${code}${tail}`);
      assert.deepEqual(codes, [], tail);
      assert.equal(notes.length, 1, tail);
      assert.match(notes[0], /\bana\b/);
    }
  }
});

test("a code whose name holds a hidden character is left out, with a note showing it", async () => {
  const A = await keyOf("ana", 1);
  const hidden = [
    ["ana\uFE0F", "ana<U+FE0F>"],
    ["ana\u034F", "ana<U+034F>"],
    ["\u3164", "<U+3164>"],
    ["an\u200Ba", "an<U+200B>a"],
    ["ana\u{E0100}", "ana<U+E0100>"],
  ];
  for (const [name, shown] of hidden) {
    const fake = await keyOf(name, 2);
    const damaged = fake.slice(0, -1) + (fake.endsWith("Q") ? "R" : "Q");
    for (const code of [fake, damaged]) {
      const { codes, notes } = await readChat(`${A}\n${code}`);
      assert.deepEqual(codes.map((c) => c.text), [A], shown);
      assert.equal(notes.length, 1, shown);
      assert.ok(notes[0].includes(shown), notes[0]);
      assert.doesNotMatch(notes[0], /\p{Default_Ignorable_Code_Point}/u);
    }
  }
});

test("empty text, text without codes and codes of unknown kinds give nothing", async () => {
  const unknownKind = (await keyOf("ana", 1)).replace(".K.", ".X.");
  for (const chat of ["", "hello\nBU1 is a prefix. BU1.x.y", "BU1..ana.K.abcdef", unknownKind]) {
    assert.deepEqual(await readChat(chat), { codes: [], notes: [], damaged: [] });
  }
});

test("a long hostile paste and a long chat are read quickly", async () => {
  const A = await keyOf("ana", 1);
  const hostile = "BU1.word-Ab12.ana.K.".repeat(50000) + `\n${A}`;
  const lines = Array.from({ length: 20000 }, (_, i) => `[20/12/2026, 14:03:11] ben: lunch ${i}?`);
  for (const chat of [hostile, `${lines.join("\n")}\nana: ${A}`]) {
    const start = Date.now();
    assert.deepEqual(await texts(chat), [A]);
    assert.ok(Date.now() - start < 5000, `took ${Date.now() - start} ms`);
  }
});
