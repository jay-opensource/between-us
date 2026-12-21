"use strict";
// Member names: what a name may hold, how names sort in hashes, and how a bad one is shown.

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

// why: hashes list names in UTF-8 byte order, as Python sorts them; JS "<" compares UTF-16
// units, which puts characters outside the BMP in another order
const nameKey = (name) => String.fromCharCode(...utf8(name));
const compareNames = (a, b) => (nameKey(a) > nameKey(b)) - (nameKey(a) < nameKey(b));
const named = (list, name) => list.find((item) => item.name === name);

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

function nameOf(raw) {
  const name = typeof raw === "string" ? raw.normalize("NFC") : "";
  const text = "A name is 1 to 20 letters, digits or dashes, starting with a letter or a digit, " +
    "with no spaces or hidden characters.";
  return TYPED_NAME.test(name) ? name : refuse("bad-name", text);
}
