"use strict";
// How the engine says no: a refusal is {code, text}, and any other error shows as BROKEN.

const BROKEN = { code: "broken", text: "Part of this chat could not be read; paste it again." };

function refuse(code, text) {
  throw Object.assign(new Error(text), { code, text });
}
// most refusals mean this session cannot finish, so they end with the same next step
const restart = (code, why) => refuse(code, `${why}; start a new session.`);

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
