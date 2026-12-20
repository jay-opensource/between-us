"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash, createHmac } = require("node:crypto");
const core = require("../core.js");

const { toB64, fromB64, readChat, makeCode, canonical, checkKeys, newKeys, keyCode } = core;
const { pairKey, listHash } = core;
const { subtle } = globalThis.crypto;
const X25519 = { name: "X25519" };
const hex = (text) => Uint8Array.from(text.match(/../g), (pair) => parseInt(pair, 16));
const toHex = (bytes) => Buffer.from(bytes).toString("hex");
const sid = "team-pay-Ab3x";
const P = 2n ** 255n - 19n;
const littleEndian = (n) =>
  Uint8Array.from({ length: 32 }, (_, i) => Number((n >> BigInt(8 * i)) & 255n));

// RFC 7748, https://www.rfc-editor.org/rfc/rfc7748.txt
const RFC = {
  "5.2 vector 1": {
    scalar: "a546e36bf0527c9d3b16154b82465edd62144c0ac1fc5a18506a2244ba449ac4",
    u: "e6db6867583030db3594c1a424b15f7c726624ec26b3353b10a903a6d0ab1c4c",
    out: "c3da55379de9c6908e94ea4df28d084f32eccf03491c71f754b4075577a28552",
  },
  "5.2 vector 2": {
    scalar: "4b66e9d4d1b4673c5ad22691957d6af5c11b6421e0ea01d42ca4169e7918ba0d",
    u: "e5210f12786811d3f4b7959d0538ae2c31dbe7106fc03c3efc4cd549c715a493",
    out: "95cbde9476e8907d7aade45cb4b873f88b595a68799fa152e6f8f7647aac7957",
  },
};
const DH = {
  a: "77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a",
  A: "8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a",
  b: "5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb",
  B: "de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f",
  K: "4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742",
};
const BASE_POINT = "09" + "00".repeat(31);

const privateKey = (scalar, extractable) =>
  subtle.importKey("pkcs8", hex("302e020100300506032b656e04220420" + scalar), X25519,
    extractable, ["deriveBits"]);
const publicKey = (u) => subtle.importKey("raw", hex(u), X25519, true, []);
async function x25519(scalar, u) {
  const bits = { ...X25519, public: await publicKey(u) };
  return toHex(await subtle.deriveBits(bits, await privateKey(scalar, false), 256));
}

function refusedWith(code, ...names) {
  return (error) => {
    assert.equal(error.code, code);
    for (const name of names) assert.match(error.text, new RegExp(`\\b${name}\\b`));
    return true;
  };
}

async function member(name) {
  const keys = await newKeys();
  return { name, keys, code: await keyCode(sid, name, keys) };
}
const keyCodes = async (chatCodes) => (await readChat(chatCodes.join("\n"))).codes;
const shown = (m) => ({ name: m.name, pub: m.keys.pub, rand: m.keys.rand });
const fixed = (name, i) => ({
  name,
  pub: toB64(new Uint8Array(32).fill(i)),
  rand: toB64(new Uint8Array(16).fill(i)),
});
const sha = (text) => createHash("sha256").update(text, "utf8").digest();
async function probe(key) {
  return toHex(await subtle.sign("HMAC", key, new TextEncoder().encode("probe")));
}

for (const [section, v] of Object.entries(RFC)) {
  test(`RFC 7748 section ${section} passes on Web Crypto in Node`, async () => {
    assert.equal(await x25519(v.scalar, v.u), v.out);
  });
}

test("RFC 7748 section 6.1 Diffie-Hellman example passes on Web Crypto in Node", async () => {
  assert.equal(await x25519(DH.a, BASE_POINT), DH.A);
  assert.equal(await x25519(DH.b, BASE_POINT), DH.B);
  assert.equal(await x25519(DH.a, DH.B), DH.K);
  assert.equal(await x25519(DH.b, DH.A), DH.K);
});

test("the canonical check lets in values below p and refuses the rest", async () => {
  const ana = (await member("ana")).keys.pub;
  const oneBitCopy = fromB64(ana);
  oneBitCopy[31] |= 0x80;
  const cases = [
    ["vector 1 u-coordinate (last byte 0x4c)", hex(RFC["5.2 vector 1"].u), true],
    ["vector 2 u-coordinate (last byte 0x93, top bit set)", hex(RFC["5.2 vector 2"].u), false],
    ["a member's key", fromB64(ana), true],
    ["the same key with the top bit set", oneBitCopy, false],
    ["p - 1", littleEndian(P - 1n), true],
    ["p", littleEndian(P), false],
    ["p + 1", littleEndian(P + 1n), false],
    ["2^255 - 1", littleEndian(2n ** 255n - 1n), false],
    ["zero", new Uint8Array(32), true],
    ["31 bytes", new Uint8Array(31), false],
    ["33 bytes", new Uint8Array(33), false],
    ["nothing", null, false],
  ];
  for (const [name, bytes, expected] of cases) assert.equal(canonical(bytes), expected, name);
});

test("new keys: an X25519 JWK, a 32-byte public key and a 16-byte random value", async () => {
  const { jwk, pub, rand } = await newKeys();
  assert.equal(jwk.kty, "OKP");
  assert.equal(jwk.crv, "X25519");
  assert.equal(typeof jwk.d, "string");
  assert.equal(pub, jwk.x.replace(/-/g, "+").replace(/_/g, "/"));
  assert.equal(fromB64(pub).length, 32);
  assert.equal(fromB64(rand).length, 16);
  const again = await newKeys();
  assert.notEqual(again.pub, pub);
  assert.notEqual(again.rand, rand);
});

test("a K code carries the public key and the random value", async () => {
  const ana = await member("ana");
  const [code] = await keyCodes([`ana: ${ana.code}`]);
  assert.deepEqual([code.sid, code.name, code.kind], [sid, "ana", "K"]);
  assert.deepEqual(code.fields, [ana.keys.pub, ana.keys.rand]);
});

test("the session check gives the members in chat order", async () => {
  const people = [await member("cy"), await member("ana"), await member("ben")];
  const members = checkKeys(await keyCodes(people.map((p) => p.code)));
  assert.deepEqual(members, people.map(shown));
});

test("the session check refuses copied, second and bad keys, naming the poster", async () => {
  const [ana, ben] = [await member("ana"), await member("ben")];
  const dee = (fields) => makeCode(sid, "dee", "K", fields);
  const copy = fromB64(ana.keys.pub);
  copy[31] |= 0x80;
  const cases = [
    [await dee([ana.keys.pub, ben.keys.rand]), refusedWith("same-key", "ana", "dee")],
    [(await member("ana")).code, refusedWith("second-key", "ana")],
    [await dee([toB64(copy), ben.keys.rand]), refusedWith("bad-key", "dee")],
    [await dee([toB64(hex(RFC["5.2 vector 2"].u)), ben.keys.rand]), refusedWith("bad-key", "dee")],
    [await dee([toB64(littleEndian(P)), ben.keys.rand]), refusedWith("bad-key", "dee")],
    [await dee([ben.keys.pub.slice(0, -1), ben.keys.rand]), refusedWith("bad-key", "dee")],
    [await dee([(await newKeys()).pub, toB64(new Uint8Array(15))]), refusedWith("bad-key", "dee")],
    [await dee([(await newKeys()).pub]), refusedWith("bad-key", "dee")],
    [await dee([(await newKeys()).pub, ben.keys.rand, "AAAA"]), refusedWith("bad-key", "dee")],
  ];
  for (const [last, refusal] of cases) {
    const codes = await keyCodes([ana.code, ben.code, last]);
    assert.equal(codes.length, 3);
    assert.throws(() => checkKeys(codes), refusal);
  }
});

test("a look-alike name holding a hidden character is not read as a second member", async () => {
  const ana = await member("ana");
  for (const name of ["ana\uFE0F", "ana\u034F", "\u3164"]) {
    const fake = await member(name);
    assert.deepEqual(checkKeys(await keyCodes([ana.code, fake.code])), [shown(ana)], name);
  }
});

test("the pair key matches Node's own SHA-256 and HMAC on the RFC 7748 6.1 secret", async () => {
  const jwk = await subtle.exportKey("jwk", await privateKey(DH.a, true));
  const mine = { name: "ben", pub: toB64(hex(DH.A)), rand: "AAAAAAAAAAAAAAAAAAAAAA" };
  const other = { name: "ana", pub: toB64(hex(DH.B)), rand: "AQEBAQEBAQEBAQEBAQEBAQ" };
  const K = toB64(hex(DH.K));
  const json = `["${K}","ana","${other.pub}","${other.rand}","ben","${mine.pub}","${mine.rand}"]`;
  const expected = createHmac("sha256", sha(json)).update("probe").digest("hex");
  assert.equal(await probe(await pairKey(jwk, mine, other)), expected);
});

test("a pair key is the same both ways", async () => {
  const [ana, ben] = [await member("ana"), await member("ben")];
  const anaSide = await pairKey(ana.keys.jwk, shown(ana), shown(ben));
  const benSide = await pairKey(ben.keys.jwk, shown(ben), shown(ana));
  assert.equal(await probe(anaSide), await probe(benSide));
});

test("a pair key changes when any name, key or random value changes", async () => {
  const [ana, ben, cy] = [await member("ana"), await member("ben"), await member("cy")];
  const variants = [
    [shown(ana), shown(ben)],
    [{ ...shown(ana), name: "anna" }, shown(ben)],
    [{ ...shown(ana), pub: cy.keys.pub }, shown(ben)],
    [{ ...shown(ana), rand: cy.keys.rand }, shown(ben)],
    [shown(ana), { ...shown(ben), name: "benn" }],
    [shown(ana), { ...shown(ben), pub: cy.keys.pub }],
    [shown(ana), { ...shown(ben), rand: cy.keys.rand }],
  ];
  const probes = [];
  for (const [mine, other] of variants) {
    probes.push(await probe(await pairKey(ana.keys.jwk, mine, other)));
  }
  assert.equal(new Set(probes).size, variants.length);
});

test("an all-zero secret is refused by the pair key, naming the other member", async () => {
  const ana = await member("ana");
  for (const bad of [new Uint8Array(32), littleEndian(1n)]) {
    const dee = await makeCode(sid, "dee", "K", [toB64(bad), ana.keys.rand]);
    const [, deeMember] = checkKeys(await keyCodes([ana.code, dee]));
    const refused = refusedWith("no-secret", "dee");
    await assert.rejects(pairKey(ana.keys.jwk, shown(ana), deeMember), refused);
  }
});

test("the list hash is 16 bytes of SHA-256 over the members in name byte order", async () => {
  const [cy, ana] = [fixed("cy", 1), fixed("ana", 2)];
  const [astral, bmp] = [fixed("\u{10400}", 3), fixed("\uFF41", 4)];
  const ordered = [ana, cy, bmp, astral];
  const json = JSON.stringify(ordered.flatMap((m) => [m.name, m.pub, m.rand]));
  const expected = sha(json).subarray(0, 16).toString("base64").replace(/=+$/, "");
  assert.equal(await listHash([cy, ana, astral, bmp]), expected);
  assert.equal(await listHash([bmp, astral, cy, ana]), expected);
  assert.equal(fromB64(expected).length, 16);
});

test("the list hash changes with any name, key or random value, or a member fewer", async () => {
  const group = [fixed("ana", 1), fixed("ben", 2), fixed("cy", 3)];
  const dee = fixed("dee", 9);
  const hashes = [await listHash(group), await listHash(group.slice(0, 2))];
  for (const field of ["name", "pub", "rand"]) {
    const changed = group.map((m, i) => (i === 1 ? { ...m, [field]: dee[field] } : m));
    hashes.push(await listHash(changed));
  }
  assert.equal(new Set(hashes).size, hashes.length);
});
