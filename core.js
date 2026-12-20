"use strict";
const P = 2n ** 255n - 19n;
const X25519 = { name: "X25519" };
const B64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2,3})?$/;
const SID = String.raw`[a-z0-9-]{1,20}-[A-Za-z0-9]{4}`;
// why: a hidden character (U+FE0F, U+034F, U+3164 ...) makes a name look like another, or blank.
// The reader still finds names holding one, so it can leave the code out with a note, not
// in silence; a typed name may not hold one at all
const HIDDEN = /\p{Default_Ignorable_Code_Point}/u;
const NAME = String.raw`[\p{L}\p{M}\p{N}\p{Default_Ignorable_Code_Point}-]{1,20}`;
const TYPED = new RegExp(`^(?!.*${HIDDEN.source})${NAME}$`, "u");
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

// why: a word typed straight after a code (".Thanks") reads as one more field, so the check is
// looked for one part too far; the check covers the code alone, so the code is the longest
// start of the match whose check is right, and a code damaged in copying has none
async function codeIn(text) {
  const [, sid, name, kind, rest, check] = CODE.exec(text);
  if (HIDDEN.test(name)) return null;
  const parts = [...rest.split(".").slice(1), check];
  for (let n = parts.length - 1; n >= 0; n--) {
    const fields = parts.slice(0, n);
    const code = await makeCode(sid, name, kind, fields);
    if (text.startsWith(code)) return { text: code, sid, name, kind, fields };
  }
  return null;
}

const codePoint = (c) => `<U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}>`;

// why: the note shows each hidden character as its code point, so it never prints a name that
// looks like a member's, or a blank one
function leftOutNote(name) {
  const shown = name.replace(new RegExp(HIDDEN, "gu"), codePoint);
  if (shown !== name) return `A code from ${shown} was left out: its name has hidden characters.`;
  return `A code from ${name} is damaged or cut; ask them to post it again.`;
}

async function readChat(chat) {
  const found = chat.normalize("NFC").replace(/\r\n/g, "\n").match(new RegExp(CODE, "gu"));
  // keyed by the code itself, so a code with a word after it and the same code quoted
  // without it count once
  const codes = new Map();
  const notes = [];
  for (const text of new Set(found)) {
    const code = await codeIn(text);
    if (code) codes.set(code.text, code);
    else notes.push(leftOutNote(CODE.exec(text)[2]));
  }
  return { codes: [...codes.values()], notes };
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

const WHOLE = /^(0|[1-9]\d*)$/;
const KINDS = { S: "start", K: "key", C: "commit", R: "reveal" };
const BROKEN = { code: "broken", text: "Part of this chat could not be read; paste it again." };
const utf8 = (text) => new TextEncoder().encode(text);
const slot = (s, field) => `bu:${s.sid}:${s.name}:${field}`;
const named = (codes, name) => codes.find((c) => c.name === name);
const missing = (codes, members) => members.filter((m) => !named(codes, m.name)).map((m) => m.name);
// why: chat and store text can be anything; what is not JSON comes back undefined, for the
// caller to refuse in its own words
function jsonOf(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const labelsOf = (b64) => jsonOf(new TextDecoder().decode(fromB64(b64) ?? utf8("null")));

function nameOf(raw) {
  const name = typeof raw === "string" ? raw.normalize("NFC") : "";
  const text = "A name is 1 to 20 letters, digits or dashes, with no spaces or hidden characters.";
  return TYPED.test(name) ? name : refuse("bad-name", text);
}

// why: the store lives outside this file and can be changed by hand, so a saved value is checked
// as it is read: a damaged one is one plain refusal, not an error deep in a later step
function saved(s, field, valid) {
  const text = s.store.get(slot(s, field));
  if (text === null) return null;
  const value = jsonOf(text);
  const damaged = "The saved data for this session is damaged; press Forget everything.";
  return valid(value) ? value : refuse("damaged", damaged);
}

const isKeys = (v) => typeof v?.jwk?.d === "string" && canonical(fromB64(v.pub)) &&
  fromB64(v.rand)?.length === 16;
const isCodes = (v) => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === "string");

// why: in each pair one member adds the mask and the other subtracts it, so in the sum of all
// masked vectors every mask cancels and only the sum of the answers is left
const addVectors = (a, b, sign) => a.map((x, i) => BigInt.asUintN(64, x + sign * b[i]));

function jobOf([kind, ...rest]) {
  const [min, max] = rest.map((x) => (WHOLE.test(x) ? BigInt(x) : -1n));
  if (kind === "T" && rest.length === 2 && min >= 0n && min <= max) return { kind, min, max };
  const labels = ["P", "B"].includes(kind) && rest.length === 1 ? labelsOf(rest[0]) : null;
  return isLabels(labels) ? { kind, labels } : null;
}

// why: counts are read by their label, so labels must differ in what people see; hidden
// characters, spaces at the ends and the Unicode spelling (NFC or not) are no difference
const shownAs = (label) => label.normalize("NFC").replace(new RegExp(HIDDEN, "gu"), "").trim();

function isLabels(labels) {
  if (!Array.isArray(labels) || labels.length < 2 || labels.length > 20) return false;
  if (!labels.every((label) => typeof label === "string" && shownAs(label) !== "")) return false;
  return new Set(labels.map(shownAs)).size === labels.length;
}

// why 2^63: every value is a number mod 2^64, so a total is exact only while it stays below
// 2^64; stopping at 2^63 also keeps every total a signed 64-bit number for other tools
function checkTop(job, n) {
  const text = `The top of the range is too big for ${n} people; use a smaller one.`;
  if (BigInt(n) * (job.max ?? 0n) >= 2n ** 63n) refuse("too-big", text);
}

async function makeStart(word, name, job, options) {
  const labels = toB64(utf8(JSON.stringify(options?.labels)));
  const fields = job === "T" ? [job, `${options?.min}`, `${options?.max}`] : [job, labels];
  const words = "A session word is 1 to 20 small letters, digits or dashes.";
  if (typeof word !== "string" || !/^[a-z0-9-]{1,20}$/.test(word)) refuse("bad-word", words);
  const bad = "The start code is not valid; check the job, the options or the range.";
  // why 3: the smallest group, so a range too big for 3 people is too big for any group
  checkTop(jobOf(fields) ?? refuse("bad-start", bad), 3);
  const tail = toB64(crypto.getRandomValues(new Uint8Array(12))).replace(/[+/]/g, "");
  return { next: await makeCode(`${word}-${tail.slice(0, 4)}`, nameOf(name), "S", fields) };
}

function sessionOf(codes, sid) {
  const own = codes.filter((c) => c.sid === sid);
  const two = own.find((c, i) => own.findIndex((d) => d.kind + d.name === c.kind + c.name) < i);
  if (two) refuse("twice", `${two.name} posted two ${KINDS[two.kind]} codes; start a new session.`);
  const all = (kind) => own.filter((c) => c.kind === kind);
  return { sid, start: all("S")[0], keys: all("K"), commits: all("C"), reveals: all("R") };
}

// why: a chat only grows, so every paste holds the same first keys in the same order; the
// first C says how many of them are members and its list hash says which, so the member list
// is fixed before anyone reveals and a key posted later changes nothing
const membersOf = (s) => s.keys.slice(0, s.commits[0]?.fields[0] ?? s.keys.length);

// why: "the last start code" alone would let a second session, or a prank start code, strand
// anyone still finishing the first; so the newest session I hold a key or an R for comes first,
// until I leave it. The R is deleted when its result is shown, so everyone sees the result
// before a newer S counts
function currentSid(codes, name, store) {
  const sids = codes.filter((c) => c.kind === "S").map((c) => c.sid);
  const midway = (sid) => store.keys().some((k) => k.startsWith(slot({ sid, name }, "")));
  return sids.findLast(midway) ?? sids.at(-1) ??
    refuse("no-start", "There is no start code in the chat; start a session or paste the chat.");
}

function vectorOf(job, answer) {
  // why any digits: the answer is never written into a code, so "05" can simply mean 5
  const value = /^\d+$/.test(answer) ? BigInt(answer) : -1n;
  const [low, high] = job.labels ? [0n, BigInt(job.labels.length - 1)] : [job.min, job.max];
  const text = `Type a whole number from ${low} to ${high}, digits only.`;
  if (value < low || value > high) refuse("bad-answer", text);
  return job.labels ? job.labels.map((_, i) => BigInt(BigInt(i) === value)) : [value];
}

async function masksOf(key, context, size) {
  const mac = (_, i) => crypto.subtle.sign("HMAC", key, utf8(JSON.stringify([...context, `${i}`])));
  const macs = await Promise.all(Array.from({ length: size }, mac));
  return macs.map((bytes) => new DataView(bytes).getBigUint64(0));
}

// why: the C fixes each masked vector before anyone reveals, so nobody can change their answer
// after seeing others; the random salt stops anyone testing every possible answer against a C
const commitOf = async ({ sid, name, fields: [masked, salt] }) =>
  toB64((await hashOf([sid, name, "C", salt, masked])).slice(0, 16));

// why: a key made in another browser or tab, or a K someone else posted under my name, gives
// masks that do not cancel, so every member would get a wrong total that looks right
function checkPosted(s, keys) {
  const posted = named(s.members, s.name);
  const text = "Your key in this browser is not the one posted in the chat; start a new session.";
  if (keys.pub !== posted.pub || keys.rand !== posted.rand) refuse("other-key", text);
}

// why the key goes at the C: the R is fixed then and needs no key; with the key gone nobody,
// the owner included, can make a second answer for this session.
// why the store is read again: as with the key, another tab sharing this store may have made
// its own C meanwhile, with another salt; the first C and R written are kept, so both post one C
async function commit(s, me, keys) {
  checkPosted(s, keys);
  const n = s.members.length;
  if (n < 3 || n > 20) refuse("group-size", `A session needs 3 to 20 people; this one has ${n}.`);
  checkTop(s.job, n);
  let masked = vectorOf(s.job, me.answer);
  for (const other of s.members.filter((m) => m.name !== s.name)) {
    const pair = await pairKey(keys.jwk, { ...keys, name: s.name }, other);
    const masks = await masksOf(pair, [s.sid, s.hash, s.job.kind], masked.length);
    masked = addVectors(masked, masks, compareNames(s.name, other.name) < 0 ? 1n : -1n);
  }
  const fields = [masked.join("-"), toB64(crypto.getRandomValues(new Uint8Array(16)))];
  const c = await makeCode(s.sid, s.name, "C", [`${n}`, s.hash, await commitOf({ ...s, fields })]);
  const r = await makeCode(s.sid, s.name, "R", fields);
  if (s.store.get(slot(s, "r")) === null) s.store.set(slot(s, "r"), JSON.stringify([c, r]));
  s.store.del(slot(s, "key"));
  return saved(s, "r", isCodes)[0];
}

async function keysFor(s) {
  const field = slot(s, "key");
  const made = s.store.get(field) ?? JSON.stringify(await newKeys());
  // why: two tabs sharing one store can both find no key and make one; the store is read again
  // after the slow making, so the first key written is kept and both tabs show its K
  if (s.store.get(field) === null) s.store.set(field, made);
  return saved(s, "key", isKeys);
}

async function nextCode(s, me, done) {
  const mine = (codes) => Boolean(named(codes, s.name));
  const late = "The member list of this session is fixed; join the next session.";
  if (s.commits.length && !mine(s.members)) refuse("too-late", late);
  if (!mine(s.keys)) return keyCode(s.sid, s.name, await keysFor(s));
  const keys = saved(s, "key", isKeys);
  if (keys) return me.ready ? commit(s, me, keys) : null;
  const codes = saved(s, "r", isCodes);
  const lost = "This browser does not have your key or answer for this session; start a new one.";
  if (!codes) return done ? null : refuse("lost", lost);
  const [c, r] = codes;
  if (!mine(s.commits)) return c;
  if (missing(s.commits, s.members).length || mine(s.reveals)) return null;
  // why: an R for another C (a tab whose late write won) would be called a changed answer
  const text = "Your commit in this browser is not the one in the chat; start a new session.";
  if (named(s.commits, s.name).text !== c) refuse("other-commit", text);
  return r;
}

// why: one person makes both their C and their R, so an R can match its C and still not hold the
// numbers the job needs; each is written as the code writes it, a whole number below 2^64
function maskedOf(r, size) {
  const parts = r.fields.length === 2 ? r.fields[0].split("-") : [];
  const fits = (part) => WHOLE.test(part) && BigInt(part) < 2n ** 64n;
  const text = `${r.name}'s reveal does not hold the numbers this session needs; start again.`;
  if (parts.length !== size || !parts.every(fits)) refuse("bad-reveal", text);
  return parts.map(BigInt);
}

async function resultOf(s) {
  let sum = Array(s.job.labels?.length ?? 1).fill(0n);
  for (const { name } of s.members) {
    const [c, r] = [named(s.commits, name), named(s.reveals, name)];
    const masked = maskedOf(r, sum.length);
    const changed = `${name}'s reveal does not match their commit; start again.`;
    if ((await commitOf(r)) !== c.fields[2]) refuse("changed", changed);
    sum = addVectors(sum, masked, 1n);
  }
  return summary(s, sum);
}

async function summary(s, sum) {
  const n = BigInt(s.members.length);
  const { kind, labels, min, max } = s.job;
  const upTo = (i) => sum.slice(0, i + 1).reduce((a, b) => a + b);
  const counted = sum.every((x) => x <= n) && upTo(sum.length - 1) === n;
  const fits = labels ? counted : sum[0] >= n * min && sum[0] <= n * max;
  if (!fits) refuse("bad-result", "This result is impossible, so someone gave a false answer.");
  // why members only: a code anyone else adds after one member's result must not change it
  const own = (codes) => s.members.map((m) => named(codes, m.name));
  const all = [s.start, ...own(s.keys), ...own(s.commits), ...own(s.reveals)].map((c) => c.text);
  const fingerprint = toB64(await sha256(all.sort(compareNames).join("\n"))).slice(0, 10);
  const cents = ((sum[0] * 200n) / n + 1n) / 2n;
  const average = labels ? null : `${cents / 100n}.${`${cents % 100n}`.padStart(2, "0")}`;
  const medianBand = kind === "B" ? labels.find((_, i) => upTo(i) >= (n + 1n) / 2n) : null;
  const counts = labels ? sum.map(Number) : null;
  return { job: s.job, total: labels ? null : sum[0], average, counts, medianBand, fingerprint };
}

// why: a session can stop for good (someone never reveals, or it was refused) while my saved key
// or R keeps it current; leaving deletes them, so the newest start code counts again
function leave(codes, name, store) {
  const s = { sid: currentSid(codes, name, store), name };
  store.del(slot(s, "key"));
  store.del(slot(s, "r"));
}

async function readSession({ codes, notes }, name, store) {
  const s = { ...sessionOf(codes, currentSid(codes, name, store)), name, store, notes };
  const bad = `The start code from ${s.start.name} is not valid; start a new session.`;
  s.job = jobOf(s.start.fields) ?? refuse("bad-start", bad);
  s.memberKs = membersOf(s);
  s.members = checkKeys(s.memberKs);
  s.hash = await listHash(s.members);
  const another = (c) => c.fields[0] !== `${s.members.length}` || c.fields[1] !== s.hash;
  const other = s.commits.find(another);
  if (other) refuse("member-list", `${other.name} committed to another member list; start again.`);
  noteLeftOut(s, codes);
  return s;
}

// why: a code that does not count is named in a note, so nothing is dropped in silence
function noteLeftOut(s, codes) {
  const others = codes.filter((c) => c.sid !== s.sid).length;
  if (others) s.notes.push(`Codes from other sessions were left out: ${others}.`);
  for (const { name } of s.keys.slice(s.memberKs.length)) {
    s.notes.push(`${name}'s key came after the member list was fixed, so ${name} is not in it.`);
  }
  const outsiders = [...s.commits, ...s.reveals].filter((c) => !named(s.members, c.name));
  for (const { name, kind } of outsiders) {
    s.notes.push(`${name} is not a member, so their ${KINDS[kind]} code was left out.`);
  }
}

async function walk(chatText, me, store) {
  const name = nameOf(me?.name);
  // a chat that is not text holds no codes, so it gets the plain "no start code" refusal
  const chat = await readChat(typeof chatText === "string" ? chatText : "");
  if (me.leave === true) leave(chat.codes, name, store);
  const s = await readSession(chat, name, store);
  const [uncommitted, unrevealed] = [missing(s.commits, s.members), missing(s.reveals, s.members)];
  const n = !s.commits.length ? 1 : uncommitted.length ? 2 : 3;
  const done = n === 3 && !unrevealed.length;
  const next = await nextCode(s, me, done);
  const result = done ? await resultOf(s) : null;
  if (result) store.del(slot(s, "r"));
  const step = { n, of: 3, waitingFor: n < 3 ? uncommitted : unrevealed };
  return { next, result, step, members: s.members.map((m) => m.name), notes: s.notes };
}

async function safely(work) {
  const empty = { next: null, result: null, step: null, members: [], refusal: null, notes: [] };
  const refused = ({ code, text }) => ({ refusal: text ? { code, text } : BROKEN });
  return { ...empty, ...(await work().catch(refused)) };
}

const advance = (chatText, me, store) => safely(() => walk(chatText, me, store));
const startCode = (word, name, job, options) => safely(() => makeStart(word, name, job, options));

// Node tests load this same file the page loads as a classic script; only Node has `module`.
if (typeof module !== "undefined") module.exports = { toB64, fromB64, hashOf, compareNames,
  makeCode, readChat, canonical, checkKeys, newKeys, keyCode, pairKey, listHash,
  addVectors, advance, startCode };
