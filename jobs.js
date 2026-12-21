"use strict";
// The job a start code sets (a total, a poll or bands): reading it, checking it, making the S.

const WHOLE = /^(0|[1-9]\d*)$/;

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
