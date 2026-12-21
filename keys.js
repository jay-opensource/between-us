"use strict";
// X25519 keys: checking posted keys, making new ones, the member list hash and pair keys.

const FIELD_PRIME = 2n ** 255n - 19n;
const X25519 = { name: "X25519" };

// why: X25519 ignores the top bit and reduces mod p (FIELD_PRIME), so a key has other spellings
// that would pass the same-key check; read as 256 bits, only the spelling below p (top bit clear)
// gets in. The bytes are little-endian, so they are reversed to read as one number
function canonical(bytes) {
  if (bytes?.length !== 32) return false;
  return BigInt(`0x${hexOf(bytes.toReversed())}`) < FIELD_PRIME;
}
const goodKey = (pub, rand) => canonical(fromB64(pub)) && fromB64(rand)?.length === 16;

function checkKeys(keyCodes) {
  const members = [];
  for (const { name, fields: [pub, rand, ...extra] } of keyCodes) {
    const twin = members.find((member) => member.pub === pub);
    if (named(members, name)) restart("second-key", `${name} posted two different keys`);
    if (twin) restart("same-key", `${twin.name} and ${name} share a key`);
    if (extra.length || !goodKey(pub, rand)) restart("bad-key", `${name}'s key is not valid`);
    members.push({ name, pub, rand });
  }
  return members;
}

// why: the private key waits in the store as a JWK from the K to the C, so it is extractable
async function newKeys() {
  const { privateKey, publicKey } = await crypto.subtle.generateKey(X25519, true, ["deriveBits"]);
  const pub = toB64(await crypto.subtle.exportKey("raw", publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", privateKey);
  return { jwk, pub, rand: randomB64(16) };
}

const keyCode = (sid, name, keys) => makeCode(sid, name, "K", [keys.pub, keys.rand]);
const byName = (a, b) => compareNames(a.name, b.name);
function memberFields(members) {
  return members.toSorted(byName).flatMap((member) => [member.name, member.pub, member.rand]);
}
async function listHash(members) {
  const hash = await hashOf(memberFields(members));
  return toB64(hash.slice(0, 16));
}

// why: the names, keys and random values go into the hash with the shared secret, so a key
// copied or posted under another name gives another pair key and so other masks
async function pairKey(jwk, mine, other) {
  const privateKey = await crypto.subtle.importKey("jwk", jwk, X25519, false, ["deriveBits"]);
  const theirs = await crypto.subtle.importKey("raw", fromB64(other.pub), X25519, true, []);
  // why: a small-order key gives an all-zero secret, which Web Crypto refuses (OperationError)
  const bits = await crypto.subtle.deriveBits({ ...X25519, public: theirs }, privateKey, 256)
    .catch(() => restart("no-secret", `The key from ${other.name} cannot be used`));
  const seed = await hashOf([toB64(bits), ...memberFields([mine, other])]);
  return crypto.subtle.importKey("raw", seed, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
