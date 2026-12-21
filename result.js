"use strict";
// Masked answers: the commit and reveal, their checks, and the summary of the sum.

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
