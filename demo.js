"use strict";
// Play 4 people: four panels on one page. Each calls the same advance as real use, with its own
// store in memory, and reads only the shared chat box, where the run posts their codes. Then the
// two columns, See for yourself, two attackers, and Next for everyone after any edit.
// Everything from the chat or from core goes into the page as text, never as HTML.

const DEMO_NAMES = ["ana", "ben", "cy", "dee"];
const PAY = ["52000", "58000", "48000", "75000"];
// each person's answer as advance takes it: a whole number, or the index of an option
const DEMO_JOBS = [
  { word: "pay", kind: "T", short: "total", title: "The total of their pay", ask: "Pay",
    options: { min: "0", max: "500000" }, answers: PAY },
  { word: "pay-bands", kind: "B", short: "bands", title: "Their pay over bands", ask: "Pay band",
    options: { labels: ["under 50k", "50k to 60k", "60k to 70k", "over 70k"] },
    answers: ["1", "1", "0", "3"] },
  { word: "lunch", kind: "P", short: "poll", title: "A poll: which day for the team lunch",
    ask: "Lunch day", options: { labels: ["Mon", "Wed", "Fri"] }, answers: ["1", "2", "1", "0"] },
];
const AGAIN_JOB = { ...DEMO_JOBS[0], word: "pay-again" };
const COPY_JOB = { ...DEMO_JOBS[0], word: "copy-key" };
const DEMO_BUTTONS = ["play", "tamper-answer", "tamper-key", "next-all"];
const OUTCOME_LISTS = ["answer-outcome", "key-outcome", "edit-outcome"];
const PLAY_FIRST = "Press Play 4 people first.";
const POST_MS = 250;
const JOB_MS = 800;
const group = { people: [], posts: 0, records: [] };

const sleepFor = (ms) => new Promise((done) => setTimeout(done, ms));
const fresh16 = () => toB64(crypto.getRandomValues(new Uint8Array(16)));

function demoStore() {
  const map = new Map();
  return {
    get: (key) => (map.has(key) ? map.get(key) : null),
    set: (key, value) => void map.set(key, String(value)),
    del: (key) => void map.delete(key),
    keys: () => [...map.keys()],
  };
}

// why: the demo plays several jobs in one chat, so every panel would say the earlier jobs' codes
// were left out; that is normal here and is not shown
const isOtherSessions = (note) => note.startsWith("Codes from other sessions were left out");
const ownNotes = (out) => out.notes.filter((note) => !isOtherSessions(note));

const partOf = (tag, className, text = "") =>
  Object.assign(document.createElement(tag), { className, textContent: text });

function personPanel(name) {
  const person = { name, store: demoStore(), out: null, panel: partOf("article", "panel"),
    answer: partOf("p", ""), step: partOf("p", ""), refusal: partOf("p", "refused"),
    notes: partOf("ul", "notes"), result: partOf("div", "result") };
  person.panel.append(textElement("h3", name), person.answer, person.step, person.refusal,
    person.notes, person.result);
  for (const node of [person.refusal, person.notes, person.result]) node.hidden = true;
  return person;
}

function resultParts(result) {
  const lines = document.createElement("ul");
  lines.append(...resultLines(result).map((line) => textElement("li", line)));
  const print = partOf("p", "mono", `Fingerprint: ${result.fingerprint}`);
  return [partOf("p", "word", "Result:"), lines, print];
}

function showPerson(person, out) {
  person.out = out;
  setLine(person.step, out.step ? stepLine(out.step, out.result) : "");
  setLine(person.refusal, out.refusal ? refusalLine(out.refusal) : "");
  setList(person.notes, ownNotes(out));
  person.result.hidden = !out.result;
  if (out.result) person.result.replaceChildren(...resultParts(out.result));
  if (out.members.length) setLine($("demo-small"), smallNote(out.members));
}

function showAnswers(job) {
  group.people.forEach((person, i) => {
    const answer = job.options.labels?.[Number(job.answers[i])] ?? job.answers[i];
    setLine(person.answer, `${job.ask}: ${answer}, known only to ${person.name}`);
  });
}

function postCode(name, code) {
  const minute = 600 + group.posts;
  group.posts += 1;
  const time = `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, "0")}`;
  const chat = $("demo-chat");
  chat.value += `[${time}] ${name}: ${code}\n`;
  chat.scrollTop = chat.scrollHeight;
  return sleepFor(POST_MS);
}

async function pressFor(person, me) {
  const out = await advance($("demo-chat").value, { name: person.name, ...me }, person.store);
  showPerson(person, out);
  return out;
}

// one round: each person presses Next in turn and posts the code they get; an attacker named in
// `swap` posts its own code in place of that person's
async function everyone(meFor, swap = {}) {
  for (const [i, person] of group.people.entries()) {
    const out = await pressFor(person, meFor(i));
    const attacker = swap[person.name];
    const code = attacker ? await attacker($("demo-chat").value, person.store) : out.next;
    if (code) await postCode(person.name, code);
  }
}

async function startAs(name, job) {
  const start = await startCode(job.word, name, job.kind, job.options);
  await postCode(name, start.next);
  return start.next.split(".")[1];
}

// the rounds: keys, then commits once every key is in, then reveals, then the result
async function playJob(job, n) {
  setLine($("demo-now"), `Job ${n} of ${DEMO_JOBS.length}: ${job.title}.`);
  showAnswers(job);
  const sid = await startAs("ana", job);
  await everyone(() => ({}));
  await everyone((i) => ({ answer: job.answers[i], ready: true }));
  await everyone(() => ({}));
  await everyone(() => ({}));
  await sleepFor(JOB_MS);
  return { job, sid, results: group.people.map((person) => person.out.result) };
}

// why: each run starts a new session, and a key or answer kept from an old one would only get in
// its way; a real person would press Leave this session or Forget everything
function freshStores() {
  for (const person of group.people) person.store = demoStore();
}

async function playAll() {
  freshStores();
  Object.assign(group, { posts: 0, records: [] });
  $("demo-chat").value = "";
  for (const id of ["after", ...OUTCOME_LISTS]) $(id).hidden = true;
  for (const [i, job] of DEMO_JOBS.entries()) group.records.push(await playJob(job, i + 1));
  setLine($("demo-now"), "Done: three jobs in one chat. Below, what the chat saw and what " +
    "each person learned.");
  await showColumns();
  $("after").hidden = false;
}

function whoLine(name, text) {
  const line = textElement("li", text);
  line.dataset.who = name;
  return line;
}

function jobBlock(record, lines, className) {
  const block = partOf("div", "field");
  block.dataset.job = record.job.kind;
  const list = partOf("ul", className);
  list.append(...lines);
  block.append(partOf("p", "word", record.job.title), list);
  return block;
}

// why a line per number, by its option: "a-b-c" as in the code reads like a subtraction
function sawLine(record, code) {
  const labels = record.job.options.labels ?? [record.job.ask];
  const line = whoLine(code.name, code.name);
  const numbers = code.fields[0].split("-");
  line.append(...numbers.map((number, i) => partOf("span", "", `${labels[i]}: ${number}`)));
  return line;
}

const sawBlock = (record) =>
  jobBlock(record, record.reveals.map((code) => sawLine(record, code)), "mono");

const learnedBlock = (record) => jobBlock(record, record.results.map((result, i) => {
  const lines = resultLines(result).join(", ");
  return whoLine(DEMO_NAMES[i], `${DEMO_NAMES[i]}: ${lines}. Fingerprint: ${result.fingerprint}`);
}), "");

async function showColumns() {
  const { codes } = await readChat($("demo-chat").value);
  for (const record of group.records) {
    record.reveals = codes.filter((code) => code.sid === record.sid && code.kind === "R");
  }
  $("saw").replaceChildren(...group.records.map(sawBlock));
  $("learned").replaceChildren(...group.records.map(learnedBlock));
  fillPicker();
}

function textOption(text, value) {
  const option = textElement("option", text);
  option.value = value;
  return option;
}

function fillPicker() {
  const options = group.records.flatMap((record, j) => record.reveals.map((code, i) =>
    textOption(`${code.name}, ${record.job.short}`, `${j}.${i}`)));
  $("pick-code").replaceChildren(...options);
  showPicked();
}

function pickedReveal() {
  const [j, i] = $("pick-code").value.split(".").map(Number);
  const { job, reveals } = group.records[j];
  return { labels: job.options.labels, ask: job.ask, code: reveals[i] };
}

function showPicked() {
  const { labels } = pickedReveal();
  $("any-number-part").hidden = Boolean(labels);
  $("any-option-part").hidden = !labels;
  $("any-option").replaceChildren(...(labels ?? []).map((label, i) => textOption(label, `${i}`)));
  showMask();
}

// the answer as core turns it into numbers: the number itself, or a 1 at the chosen option
function anyAnswer(labels) {
  if (labels) return labels.map((_, i) => BigInt(`${i}` === $("any-option").value));
  const typed = $("any-number").value.trim();
  return /^\d{1,18}$/.test(typed) ? [BigInt(typed)] : null;
}

// why mod 2^64: core adds every mask mod 2^64, so for any answer there is a mask that gives
// exactly the code's number: the number minus the answer
function showMask() {
  const { labels, ask, code } = pickedReveal();
  const answer = anyAnswer(labels);
  setLine($("any-hint"), answer ? "" : "Type a whole number of up to 18 digits.");
  const masked = answer ? code.fields[0].split("-").map(BigInt) : [];
  const masks = masked.map((value, i) => BigInt.asUintN(64, value - answer[i]));
  const part = (i) => labels?.[i] ?? ask;
  const line = (value, i) => `${part(i)}: mask = ${value} − ${answer[i]} (mod 2^64) = ${masks[i]}`;
  setList($("mask-lines"), masked.map(line));
  // one line per option: the code joins its numbers with dashes, which read as minus signs here
  const sums = masks.map((mask, i) =>
    `${part(i)}: answer + mask = ${BigInt.asUintN(64, answer[i] + mask)}`);
  const end = `Exactly the number${labels ? "s" : ""} in ${code.name}'s code.`;
  setList($("mask-sum"), answer ? [...sums, end] : []);
}

const lastSession = async (chatText) => {
  const { codes } = await readChat(chatText);
  return { codes, sid: codes.findLast((code) => code.kind === "S")?.sid };
};

// dee's attacker for "Change an answer after the commit". Like a real attacker it has only the
// chat and dee's own store. The store holds dee's R, made with the commit; the attacker adds
// 25000 to its number, so dee's answer would count 25000 more, and posts that with a fresh salt
// as a new, well-formed R in place of the real one
async function changedReveal(chatText, store) {
  const { sid } = await lastSession(chatText);
  const saved = store.get(`bu:${sid}:dee:r`);
  if (!saved) return setLine($("demo-now"), PLAY_FIRST);
  const [, real] = JSON.parse(saved);
  const masked = BigInt.asUintN(64, BigInt(real.split(".")[4]) + 25000n);
  return makeCode(sid, "dee", "R", [`${masked}`, fresh16()]);
}

// dee's attacker for "Copy someone's key": from the chat alone it takes ana's public key and
// posts it in a K under dee's name, with a fresh random value
async function copiedKey(chatText) {
  const { codes, sid } = await lastSession(chatText);
  const ana = codes.find((code) => code.sid === sid && code.kind === "K" && code.name === "ana");
  if (!ana) return setLine($("demo-now"), PLAY_FIRST);
  return makeCode(sid, "dee", "K", [ana.fields[0], fresh16()]);
}

function outcomeOf(out) {
  const refusal = out.refusal ? [refusalLine(out.refusal)] : [];
  const result = out.result ? [`Result: ${resultLines(out.result).join(", ")}.`] : [];
  return [...refusal, ...ownNotes(out), ...result].join(" ") || stepLine(out.step, out.result);
}

function showOutcomes(list) {
  const line = (person) => whoLine(person.name, `${person.name}: ${outcomeOf(person.out)}`);
  list.replaceChildren(...group.people.map(line));
  list.hidden = false;
}

async function changeAnswer() {
  setLine($("demo-now"), "A new session, where dee's attacker posts a changed reveal.");
  showAnswers(AGAIN_JOB);
  freshStores();
  await startAs("ana", AGAIN_JOB);
  await everyone(() => ({}));
  await everyone((i) => ({ answer: PAY[i], ready: true }));
  await everyone(() => ({}), { dee: changedReveal });
  await everyone(() => ({}));
  showOutcomes($("answer-outcome"));
}

async function copyKey() {
  setLine($("demo-now"), "A new session, where dee's attacker posts ana's key as dee's.");
  showAnswers(COPY_JOB);
  freshStores();
  await startAs("dee", COPY_JOB);
  await everyone(() => ({}), { dee: copiedKey });
  await everyone(() => ({}));
  showOutcomes($("key-outcome"));
}

async function nextForAll() {
  setLine($("demo-now"), "Each person pressed Next on the shared chat as it is now.");
  for (const person of group.people) await pressFor(person, {});
  showOutcomes($("edit-outcome"));
}

function setDemoBusy(busy) {
  for (const id of DEMO_BUTTONS) $(id).disabled = busy;
  $("demo-chat").readOnly = busy;
  $("demo").dataset.state = busy ? "running" : "done";
}

async function whileRunning(work) {
  if (page.noKeys) return setLine($("demo-now"), NO_KEYS);
  setDemoBusy(true);
  try {
    await work();
  } finally {
    setDemoBusy(false);
  }
}

function wireDemo() {
  group.people = DEMO_NAMES.map(personPanel);
  $("people").append(...group.people.map((person) => person.panel));
  $("play").addEventListener("click", () => whileRunning(playAll));
  $("tamper-answer").addEventListener("click", () => whileRunning(changeAnswer));
  $("tamper-key").addEventListener("click", () => whileRunning(copyKey));
  $("next-all").addEventListener("click", () => whileRunning(nextForAll));
  $("pick-code").addEventListener("change", showPicked);
  $("any-number").addEventListener("input", showMask);
  $("any-option").addEventListener("change", showMask);
}

if (typeof document === "object") wireDemo();
