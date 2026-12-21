"use strict";
// One session read from the chat: which is current, its member list, and the checks on it.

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

function missing(codes, members) {
  const absent = members.filter((member) => !named(codes, member.name));
  return absent.map((member) => member.name);
}
