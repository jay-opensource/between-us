"use strict";
// A test group: each person calls advance with their own store and posts what it returns
// into one shared chat, as WhatsApp lines "[time] name: code". Used by the flow and attack tests.
const { advance, startCode } = require("../core.js");

function memoryStore(map = new Map()) {
  return {
    get: (key) => (map.has(key) ? map.get(key) : null),
    set: (key, value) => void map.set(key, String(value)),
    del: (key) => void map.delete(key),
    keys: () => [...map.keys()],
  };
}

function makeGroup(names, answers, shared) {
  const people = names.map((name, i) => {
    return { name, answer: answers[i], ready: true, store: shared ?? memoryStore() };
  });
  return { people, chat: "", posts: 0 };
}

function post(group, name, code) {
  const minute = String(Math.floor(group.posts / 60) % 60).padStart(2, "0");
  const second = String(group.posts % 60).padStart(2, "0");
  group.posts += 1;
  group.chat += `[20/12/2026, 14:${minute}:${second}] ${name}: ${code}\n`;
}

async function start(group, word, job, options) {
  const out = await startCode(word, group.people[0].name, job, options);
  if (out.refusal) throw new Error(out.refusal.text);
  post(group, group.people[0].name, out.next);
  return out.next;
}

// One turn: the person presses Next; `edit` may swap or add codes before they are posted.
async function turn(group, person, edit = (p, code) => [code]) {
  const out = await advance(group.chat, person, person.store);
  if (out.next) for (const code of await edit(person, out.next)) post(group, person.name, code);
  return out;
}

// Rounds in which everyone takes one turn, in `order`, until each has a result or a refusal.
async function playOut(group, { order = (people) => people, edit } = {}) {
  for (let round = 0; round < 8; round++) {
    const outs = new Map();
    for (const person of order(group.people)) {
      outs.set(person.name, await turn(group, person, edit));
    }
    if ([...outs.values()].every((out) => out.result || out.refusal)) return outs;
  }
  throw new Error("the group did not finish in 8 rounds");
}

module.exports = { memoryStore, makeGroup, post, start, turn, playOut };
