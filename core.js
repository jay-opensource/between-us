"use strict";
const FIELD_PRIME = 2n ** 255n - 19n;
const X25519 = { name: "X25519" };
const B64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2,3})?$/;
const WHOLE = /^(0|[1-9]\d*)$/;
const SID = String.raw`[a-z0-9-]{1,20}-[A-Za-z0-9]{4}`;
// why: a hidden character (U+FE0F, U+034F, U+3164 ...) makes a name look like another, or blank.
// The reader still finds names holding one, so it can leave the code out with a note, not
// in silence; a typed name may not hold one at all
const HIDDEN = /\p{Default_Ignorable_Code_Point}/u;
const ALL_HIDDEN = new RegExp(HIDDEN, "gu");
const NAME = String.raw`[\p{L}\p{M}\p{N}\p{Default_Ignorable_Code_Point}-]{1,20}`;
// why: a name that starts with a mark or a dash shows blank or joins the text before it
const LETTER = String.raw`[\p{L}\p{N}]`;
const STARTS_WITH_LETTER = new RegExp(`^${LETTER}`, "u");
const TYPED_NAME = new RegExp(`^(?!.*${HIDDEN.source})(?=${LETTER})${NAME}$`, "u");
const unshown = (name) => HIDDEN.test(name) || !STARTS_WITH_LETTER.test(name);
// why: at most 4 fields, so a long hostile paste is searched in linear time, not quadratic
const FIELDS_AND_CHECK = String.raw`((?:\.[A-Za-z0-9+/-]+){0,4})\.([A-Za-z0-9+/]{6})`;
const CODE = new RegExp(String.raw`BU1\.(${SID})\.(${NAME})\.([SKCR])${FIELDS_AND_CHECK}`, "u");
const KINDS = { S: "start", K: "key", C: "commit", R: "reveal" };
const BROKEN = { code: "broken", text: "Part of this chat could not be read; paste it again." };

function refuse(code, text) {
  throw Object.assign(new Error(text), { code, text });
}
// most refusals mean this session cannot finish, so they end with the same next step
const restart = (code, why) => refuse(code, `${why}; start a new session.`);

const utf8 = (text) => new TextEncoder().encode(text);
// why chunks: spreading a long array as call arguments overflows the stack
function toB64(bytes) {
  const all = new Uint8Array(bytes);
  let text = "";
  for (let at = 0; at < all.length; at += 4096) {
    text += String.fromCharCode(...all.subarray(at, at + 4096));
  }
  return btoa(text).replace(/=+$/, "");
}
const randomB64 = (size) => toB64(crypto.getRandomValues(new Uint8Array(size)));

// why: one spelling per value, so a copied key cannot pass as new by changing its unused bits
function fromB64(text) {
  const binary = B64.test(text) ? atob(text) : "";
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return toB64(bytes) === text ? bytes : null;
}

const sha256 = (text) => crypto.subtle.digest("SHA-256", utf8(text));
// why: JSON of an array of strings is unambiguous (["1","12"] and ["11","2"] differ), and
// Python's json.dumps gives the same bytes, so an outside check can recompute every hash
const hashOf = (fields) => sha256(JSON.stringify(fields));
const hexOf = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
// why: hashes list names in UTF-8 byte order, as Python sorts them; JS "<" compares UTF-16
// units, which puts characters outside the BMP in another order
const nameKey = (name) => String.fromCharCode(...utf8(name));
const compareNames = (a, b) => (nameKey(a) > nameKey(b)) - (nameKey(a) < nameKey(b));
const named = (list, name) => list.find((item) => item.name === name);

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

function codePoint(char) {
  const hex = char.codePointAt(0).toString(16).toUpperCase();
  return `<U+${hex.padStart(4, "0")}>`;
}
const SHOWN_AS_POINTS = new RegExp(`${HIDDEN.source}|\\p{M}`, "gu");
// why: the note shows each hidden character and mark as its code point, so it never prints a
// name that looks like a member's, or a blank one
function leftOutNote(name) {
  const points = name.replace(SHOWN_AS_POINTS, codePoint);
  if (HIDDEN.test(name)) return `Left out a code from ${points}: its name has hidden characters.`;
  if (!STARTS_WITH_LETTER.test(name)) {
    return `Left out a code from ${points}: its name does not start with a letter or a digit.`;
  }
  return `A code from ${name} is damaged or cut; ask them to post it again.`;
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

const slot = (session, field) => `bu:${session.sid}:${session.name}:${field}`;
function forget(session, ...fields) {
  for (const field of fields) session.store.del(slot(session, field));
}
const hasSlot = (session, field) => session.store.get(slot(session, field)) !== null;

// why: chat and store text can be anything; what is not JSON comes back undefined, for the
// caller to refuse in its own words
function jsonOf(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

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

function nameOf(raw) {
  const name = typeof raw === "string" ? raw.normalize("NFC") : "";
  const text = "A name is 1 to 20 letters, digits or dashes, starting with a letter or a digit, " +
    "with no spaces or hidden characters.";
  return TYPED_NAME.test(name) ? name : refuse("bad-name", text);
}

// why "null": a field that is not base64 then reads as no labels, which isLabels refuses
function labelsOf(b64) {
  const bytes = fromB64(b64) ?? utf8("null");
  return jsonOf(new TextDecoder().decode(bytes));
}
// why: counts are read by their label, so labels must differ in what people see; hidden
// characters, spaces at the ends, the width of a gap and the Unicode spelling (NFC or not) are
// no difference
function shownAs(label) {
  const visible = label.normalize("NFC").replace(ALL_HIDDEN, "");
  return visible.replace(/\s+/gu, " ").trim();
}
// why: a bidirectional control turns text around on screen ("\u202Eon" shows as "no"), so two
// labels that differ could still look alike
const BIDI = /\p{Bidi_Control}/u;
const OPTION_MAX = 100;
// why graphemes: the limit counts what people see, so "\u00e9" and "e\u0301" are one character
// each, as is a Hindi syllable written with two code points
const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: "grapheme" });
// why it stops past the limit: only that much matters, and a pasted label can be very long
function seenLength(label) {
  let length = 0;
  for (const _ of GRAPHEMES.segment(label.normalize("NFC"))) {
    length += 1;
    if (length > OPTION_MAX) return length;
  }
  return length;
}
const isLabel = (label) => typeof label === "string" && shownAs(label) !== "" &&
  !BIDI.test(label) && seenLength(label) <= OPTION_MAX;
const hasOptionCount = (labels) =>
  Array.isArray(labels) && labels.length >= 2 && labels.length <= 20;
function isLabels(labels) {
  if (!hasOptionCount(labels) || !labels.every(isLabel)) return false;
  return new Set(labels.map(shownAs)).size === labels.length;
}

// why -1: a field that is not a whole number then fails the range check
function jobOf([kind, ...rest]) {
  const [min, max] = rest.map((field) => (WHOLE.test(field) ? BigInt(field) : -1n));
  const isRange = kind === "T" && rest.length === 2 && min >= 0n && min <= max;
  if (isRange) return { kind, min, max };
  const isList = ["P", "B"].includes(kind) && rest.length === 1;
  const labels = isList ? labelsOf(rest[0]) : null;
  return isLabels(labels) ? { kind, labels } : null;
}

const rangeProblem = (range) => (range.every((bound) => WHOLE.test(bound))
  ? "The minimum is bigger than the maximum; swap them."
  : "The minimum and the maximum are whole numbers from 0, in digits, with no leading zeros.");

// why: a typed start names what to change; a start read from the chat names its poster instead
function startProblem([kind, ...rest]) {
  if (!["T", "P", "B"].includes(kind)) return "Choose a job: Total, Poll or Spread over bands.";
  if (kind === "T") return rangeProblem(rest);
  const labels = labelsOf(rest[0]);
  const isTooLong = (label) => typeof label === "string" && seenLength(label) > OPTION_MAX;
  const tooLong = `An option is at most ${OPTION_MAX} characters; shorten the long one.`;
  if (!hasOptionCount(labels)) return "Give 2 to 20 options, one per line.";
  if (labels.some(isTooLong)) return tooLong;
  return "Each option needs text that shows, with no characters that turn text around, " +
    "and no two may look alike.";
}

// why 2^63: every value is a number mod 2^64, so a total is exact only while it stays below
// 2^64; stopping at 2^63 also keeps every total a signed 64-bit number for other tools
const fitsTop = (job, people) => BigInt(people) * (job.max ?? 0n) < 2n ** 63n;
const checkTop = (job, people) => fitsTop(job, people) ||
  refuse("too-big", `The top of the range is too big for ${people} people; use a smaller one.`);

async function makeStart(word, name, job, options) {
  const labels = toB64(utf8(JSON.stringify(options?.labels)));
  const fields = job === "T" ? [job, `${options?.min}`, `${options?.max}`] : [job, labels];
  const words = "A session word is 1 to 20 small letters, digits or dashes.";
  if (typeof word !== "string" || !/^[a-z0-9-]{1,20}$/.test(word)) refuse("bad-word", words);
  const checked = jobOf(fields) ?? refuse("bad-start", startProblem(fields));
  const big = "The top of the range is too big: added up for a group, the total would not fit; " +
    "use a smaller one.";
  // why 3: the smallest group, so a range too big for 3 people is too big for any group
  if (!fitsTop(checked, 3)) refuse("too-big", big);
  // why: + and / are dropped because SID allows only letters and digits after the word
  const suffix = randomB64(12).replace(/[+/]/g, "").slice(0, 4);
  const sid = `${word}-${suffix}`;
  return { next: await makeCode(sid, nameOf(name), "S", fields) };
}

// why: "the last start code" alone would let a second session, or a prank start code, strand
// anyone still finishing the first; so the newest session I hold a key or an R for comes first,
// until I leave it. The R is deleted when its result is shown, so everyone sees the result
// before a newer S counts. Only the key and the R count, as only they are deleted by leaving
function currentSid(codes, name, store) {
  const sids = codes.filter((code) => code.kind === "S").map((code) => code.sid);
  const held = (sid, field) => store.get(slot({ sid, name }, field)) !== null;
  const midway = (sid) => held(sid, "key") || held(sid, "r");
  return sids.findLast(midway) ?? sids.at(-1) ??
    refuse("no-start", "There is no start code in the chat; start a session or paste the chat.");
}

// why: a session can stop for good (someone never reveals, or it was refused) while my saved key
// or R keeps it current; leaving deletes them, so the newest start code counts again
function leave(codes, name, store) {
  const sid = currentSid(codes, name, store);
  forget({ sid, name, store }, "key", "r");
  return sid;
}

// why: a code of this session that fails its check would be read as missing, and a later step
// would blame the wrong person or the browser; posted again intact, it counts and this stops.
// That happens only past the step that collects its kind: a K once there is a C, a C once there
// is an R, an R once all have committed. Before that, or for an S, or from a name that is not a
// member and has no intact C or R, it is a junk line anyone can post, so a note
function blocking(session, { sid, name, kind }) {
  const has = (list) => Boolean(named(list, name));
  const lists = { K: session.keys, C: session.commits, R: session.reveals };
  if (sid !== session.sid || !(kind in lists)) return false;
  const allCommitted = !missing(session.commits, session.members).length;
  const stepOver = { K: session.commits.length > 0, C: session.reveals.length > 0,
    R: allCommitted };
  // why members, not every intact K: a K posted after the first C is left out, so it is no
  // more joining than a junk line; a member whose own K was damaged still has a C or an R
  const joined = has(session.members) || has(session.commits) || has(session.reveals);
  return stepOver[kind] && joined && !has(lists[kind]);
}

// why: on the poster's own page a damaged code is a note when the page can give it again
const givesBack = (session, kind) => hasSlot(session, kind === "K" ? "key" : "r");

const OWN_EDITED = "Your own code in this session is damaged or was changed in the chat; " +
  "post it again from your sent messages.";

function checkDamaged(session, damaged) {
  const mineGivenBack = (code) => code.name === session.name && givesBack(session, code.kind);
  const edited = damaged.find((code) => blocking(session, code) && !mineGivenBack(code));
  if (edited?.name === session.name) refuse("edited", OWN_EDITED);
  const text = "in this session is damaged or was changed; ask them to post it again.";
  if (edited) refuse("edited", `A code from ${edited.name} ${text}`);
}

// why both: a key code missing or changed in the chat makes the list hash differ just as a
// commit to another list does, and the chat cannot tell which
const notTheList = (name) => `The keys in the chat do not match the member list in ${name}'s ` +
  `commit: a key code is missing or changed, or ${name} committed to another list`;

function checkNoRepeats(codes) {
  const sameAuthorKind = (a, b) => a.kind === b.kind && a.name === b.name;
  const firstAt = (code) => codes.findIndex((other) => sameAuthorKind(other, code));
  const repeat = codes.find((code, i) => firstAt(code) < i);
  if (repeat) restart("twice", `${repeat.name} posted two ${KINDS[repeat.kind]} codes`);
}

function checkCommitLists(session) {
  const people = `${session.members.length}`;
  const otherList = (code) => code.fields[0] !== people || code.fields[1] !== session.hash;
  const other = session.commits.find(otherList);
  if (other) restart("member-list", notTheList(other.name));
}

// why the member list: a chat only grows, so every paste holds the same first keys in the same
// order; the first C says how many of them are members and its list hash says which, so the
// member list is fixed before anyone reveals and a key posted later changes nothing
async function readSession({ codes, damaged }, name, store) {
  const sid = currentSid(codes, name, store);
  const sessionCodes = codes.filter((code) => code.sid === sid);
  checkNoRepeats(sessionCodes);
  const ofKind = (kind) => sessionCodes.filter((code) => code.kind === kind);
  const session = { sid, name, store, damaged, start: ofKind("S")[0], keys: ofKind("K"),
    commits: ofKind("C"), reveals: ofKind("R") };
  const badStart = `${session.start.name}'s start code is invalid`;
  session.job = jobOf(session.start.fields) ?? restart("bad-start", badStart);
  const memberCount = session.commits[0]?.fields[0] ?? session.keys.length;
  session.members = checkKeys(session.keys.slice(0, memberCount));
  session.hash = await listHash(session.members);
  checkDamaged(session, damaged);
  checkCommitLists(session);
  return session;
}

// why: a code that does not count is named in a note, so nothing is dropped in silence
function notesOf(session, { codes, notes }) {
  const others = codes.filter((code) => code.sid !== session.sid).length;
  const posted = [...session.keys, ...session.commits, ...session.reveals];
  const outside = posted.filter((code) => !named(session.members, code.name));
  const why = ({ name, kind }) => `${name} is not a member: their ${KINDS[kind]} code is left out.`;
  const counted = others ? [`Codes from other sessions were left out: ${others}.`] : [];
  return [...notes, ...counted, ...outside.map(why)];
}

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

function missing(codes, members) {
  const absent = members.filter((member) => !named(codes, member.name));
  return absent.map((member) => member.name);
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

// why any digits: the answer is never written into a code, so "05" can mean 5
function vectorOf(job, answer) {
  const value = /^\d+$/.test(answer) ? BigInt(answer) : -1n;
  const [low, high] = job.labels ? [0n, BigInt(job.labels.length - 1)] : [job.min, job.max];
  const text = `Type a whole number from ${low} to ${high}, digits only.`;
  if (value < low || value > high) refuse("bad-answer", text);
  // why one-hot: an answer is a 1 in its option's place, so the summed vectors count each option
  return job.labels ? job.labels.map((_, i) => (BigInt(i) === value ? 1n : 0n)) : [value];
}

// why: in each pair one member adds the mask and the other subtracts it, so in the sum of all
// masked vectors every mask cancels and only the sum of the answers is left
const addVectors = (vector, other, sign) =>
  vector.map((value, i) => BigInt.asUintN(64, value + sign * other[i]));

async function masksOf(key, context, size) {
  const input = (i) => utf8(JSON.stringify([...context, `${i}`]));
  const macOf = (_, i) => crypto.subtle.sign("HMAC", key, input(i));
  const macs = await Promise.all(Array.from({ length: size }, macOf));
  // why 8 bytes: a mask is a number mod 2^64, like every value it hides
  return macs.map((bytes) => new DataView(bytes).getBigUint64(0));
}

// why: the C fixes each masked vector before anyone reveals, so nobody can change their answer
// after seeing others; the random salt stops anyone testing every possible answer against a C
const commitOf = async ({ sid, name, fields: [masked, salt] }) =>
  toB64((await hashOf([sid, name, "C", salt, masked])).slice(0, 16));

async function maskAnswer(session, keys, answer) {
  const mine = { ...keys, name: session.name };
  const context = [session.sid, session.hash, session.job.kind];
  const peers = session.members.filter((member) => member.name !== session.name);
  let masked = answer;
  for (const peer of peers) {
    const pair = await pairKey(keys.jwk, mine, peer);
    const masks = await masksOf(pair, context, masked.length);
    // why name order: both members of a pair sort the two names alike, so exactly one adds
    const sign = compareNames(session.name, peer.name) < 0 ? 1n : -1n;
    masked = addVectors(masked, masks, sign);
  }
  return masked;
}

// why the posted key: a key made in another browser or tab, or a K someone else posted under my
// name, gives masks that do not cancel, so every member would get a wrong total that looks right.
// why the key goes at the C: the R is fixed then and needs no key; with the key gone nobody,
// the owner included, can make a second answer for this session. Another tab sharing this store
// may have made its own C meanwhile, with another salt; the first C and R written are kept
async function commit(session, me, keys) {
  const posted = named(session.members, session.name);
  const otherKey = "Your key in this browser is not the one posted in the chat";
  if (keys.pub !== posted.pub || keys.rand !== posted.rand) restart("other-key", otherKey);
  const people = session.members.length;
  const sizeText = `A session needs 3 to 20 people; this one has ${people}.`;
  if (people < 3 || people > 20) refuse("group-size", sizeText);
  checkTop(session.job, people);
  const answer = vectorOf(session.job, me.answer);
  const masked = await maskAnswer(session, keys, answer);
  const revealFields = [masked.join("-"), randomB64(16)];
  const commitHash = await commitOf({ ...session, fields: revealFields });
  const commitFields = [`${people}`, session.hash, commitHash];
  const commitCode = await makeCode(session.sid, session.name, "C", commitFields);
  const revealCode = await makeCode(session.sid, session.name, "R", revealFields);
  const [kept] = keep(session, "r", [commitCode, revealCode], isCodes);
  forget(session, "key");
  return kept;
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

// why the numbers: one person makes both their C and their R, so an R can match its C and still
// not hold the numbers the job needs; each is written as the code writes it, below 2^64
async function resultOf(session) {
  const size = session.job.labels?.length ?? 1;
  let sum = Array(size).fill(0n);
  const fits = (part) => WHOLE.test(part) && BigInt(part) < 2n ** 64n;
  for (const { name } of session.members) {
    const memberCommit = named(session.commits, name);
    const reveal = named(session.reveals, name);
    const parts = reveal.fields.length === 2 ? reveal.fields[0].split("-") : [];
    const holdsNumbers = parts.length === size && parts.every(fits);
    if (!holdsNumbers) restart("bad-reveal", `${name}'s reveal does not hold the right numbers`);
    const changed = (await commitOf(reveal)) !== memberCommit.fields[2];
    if (changed) restart("changed", `${name}'s reveal does not match their commit`);
    sum = addVectors(sum, parts.map(BigInt), 1n);
  }
  return summary(session, sum);
}

// why members only: a code anyone else adds after one member's result must not change it
async function fingerprintOf(session) {
  const memberCodesIn = (codes) => session.members.map((member) => named(codes, member.name));
  const memberCodes = [session.keys, session.commits, session.reveals].flatMap(memberCodesIn);
  const texts = [session.start, ...memberCodes].map((code) => code.text);
  const hash = await sha256(texts.sort(compareNames).join("\n"));
  return toB64(hash).slice(0, 10);
}

// why BigInt cents: a total can pass 2^53, where a Number loses digits; adding 1 before the last
// halving rounds half up
function averageOf(total, people) {
  const cents = ((total * 200n) / people + 1n) / 2n;
  const fraction = `${cents % 100n}`.padStart(2, "0");
  return `${cents / 100n}.${fraction}`;
}

// why: the masks hide each answer, so only the sum can be checked: each count is at most the
// group and the counts add up to it, and a total lies within the group's range
async function summary(session, sum) {
  const people = BigInt(session.members.length);
  const { kind, labels, min, max } = session.job;
  const upTo = (i) => sum.slice(0, i + 1).reduce((a, b) => a + b);
  const counted = sum.every((count) => count <= people) && upTo(sum.length - 1) === people;
  const fits = labels ? counted : sum[0] >= people * min && sum[0] <= people * max;
  if (!fits) refuse("bad-result", "This result is impossible, so someone gave a false answer.");
  const fingerprint = await fingerprintOf(session);
  const average = labels ? null : averageOf(sum[0], people);
  // why (people + 1) / 2: the band of the middle person, or of the lower middle in an even group
  const middle = (people + 1n) / 2n;
  const medianBand = kind === "B" ? labels.find((_, i) => upTo(i) >= middle) : null;
  const counts = labels ? sum.map(Number) : null;
  const total = labels ? null : sum[0];
  return { job: session.job, total, average, counts, medianBand, fingerprint };
}

// why: only refuse() gives an error a text; any other error is a fault, not a refusal, and shows
// as BROKEN, so the page never prints an internal message
const refused = ({ code, text }) => ({ refusal: text ? { code, text } : BROKEN });
// why: a refusal or the left note sets only some fields; the rest come back empty, not missing
async function safely(work) {
  const outcome = await work.catch(refused);
  const empty = { next: null, result: null, step: null, members: [], refusal: null, notes: [],
    job: null, committed: false };
  return { ...empty, ...outcome };
}
const advance = (chatText, me, store) => safely(walk(chatText, me, store));
const startCode = (word, name, job, options) => safely(makeStart(word, name, job, options));

// Node tests load this same file the page loads as a classic script; only Node has `module`.
if (typeof module === "object") module.exports = { toB64, fromB64, hashOf, compareNames, makeCode,
  readChat, canonical, checkKeys, newKeys, keyCode, pairKey, listHash, advance, startCode };
