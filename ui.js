"use strict";
// The real flow for one person: it reads the page, calls core.js and shows what core returns.
// Everything that comes from the chat or from core (names, labels, notes, refusals, codes) goes
// into the page as text, with textContent or createElement, never as HTML.

// the first versions with X25519 in Web Crypto, kept here alone so the message has one source
const BROWSERS = "Chrome 133, Edge 133, Firefox 130 or Safari 17";
const NO_KEYS = `This browser cannot make the keys Between Us needs; use ${BROWSERS} or newer.`;
const SMALL_GROUP = "With fewer than 5 people, the total says more about each person.";
const GIVE = "When the member list shows everyone in the group, give your answer, " +
  "tick \"The member list is right\" and press Next.";
const WAIT = "Wait for the others' codes, then paste the chat here again and press Next.";
const CHOOSE = "Choose one option, then press Next.";
const FORGET = "Forget everything";
const AGAIN = "Press again to forget every saved key and answer in this browser";
const LEFT = "You left this session.";
const NEED_NEXT = "Press Next to see the member list for this chat.";
const READING = "Reading the chat…";
const TICK_HINT = "Tick it after each paste and Next, so you confirm the list you can see.";
const LOCKED = "Your answer is fixed in your commit code. To change it, press Leave this session " +
  "and start a new one.";
// the inputs of each field a refusal can be about; its error line has the id "<field>-error"
const FIELD_PARTS = { name: ["name"], word: ["word"], range: ["min", "max"], options: ["options"],
  answer: ["answer"], choices: ["choice-answer"] };
const NOTES_SHOWN = 20;
const ARMED_MS = 5000;
// why a pause: reading a long paste can hold the page for seconds, so the reading line is
// drawn first
const PAINT_MS = 50;
// shown: the chat text and name for which a Next last showed the member list
const page = { store: null, job: null, shownJob: "", shown: null, noKeys: false, armedUntil: 0,
  timer: 0, locked: false };

// each step waits for something else: step 1 lists the keys posted so far, not who is missing
function stepLine(step, result) {
  const head = `Step ${step.n} of ${step.of}`;
  const who = step.waitingFor.join(", ");
  if (result) return `${head}: done`;
  if (step.n === 1) return who ? `${head}: keys so far from ${who}` : `${head}: no keys yet`;
  const what = step.n === 2 ? "commits" : "reveals";
  return who ? `${head}: waiting for ${what} from ${who}` : `${head}: waiting for ${what}`;
}

// why: the tick confirms the list the person saw, and that list came from one chat text and
// name; with either changed, or no list shown yet, it cannot count
function tickView(tick, chat, name, shown) {
  const same = shown !== null && shown.chat === chat && shown.name === name;
  return { checked: tick && same, disabled: !same, hint: same ? TICK_HINT : NEED_NEXT };
}

// why ready is false on leave: the next session's member list has to be confirmed on its own
function meOf({ name, answer, tick, chat, shown, leave }) {
  const ready = !leave && tickView(tick, chat, name, shown).checked;
  return { name, answer, ready, leave };
}

const leaveLine = (leave, out) => (leave && !out.refusal ? LEFT : "");

// why a cap: pasted junk can give tens of thousands of notes, and each is a line on the page
function capNotes(notes) {
  if (notes.length <= NOTES_SHOWN) return notes;
  const rest = notes.length - NOTES_SHOWN;
  return [...notes.slice(0, NOTES_SHOWN), `…and ${rest} more notes.`];
}

// in steps 1 and 2, waitingFor lists who has not committed; with no code to post, a person on
// that list still has to give their answer
function todoLine(out, name) {
  if (out.next || out.result || out.refusal || !out.step) return "";
  return out.step.waitingFor.includes(name.normalize("NFC")) ? GIVE : WAIT;
}

function resultLines(result) {
  const { kind, labels } = result.job;
  if (kind === "T") return [`Total: ${result.total}`, `Average: ${result.average}`];
  const counts = labels.map((label, i) => `${label}: ${result.counts[i]}`);
  return kind === "B" ? [...counts, `Median band: ${result.medianBand}`] : counts;
}

const refusalLine = (refusal) => `Refused: ${refusal.text}`;

// which field a refusal is about, so it shows by that field; "" keeps it by the button pressed
function fieldFor(code, { make, total }) {
  if (code === "bad-name") return "name";
  if (make && code === "bad-word") return "word";
  if (make && ["bad-start", "too-big"].includes(code)) return total ? "range" : "options";
  if (!make && code === "bad-answer") return total ? "answer" : "choices";
  return "";
}

const membersLine = (members) =>
  (members.length ? `Members in the chat: ${members.join(", ")}` : "No keys in the chat yet.");
const smallNote = (members) => ([3, 4].includes(members.length) ? SMALL_GROUP : "");
const rangeLine = (job) => `A whole number from ${job.min} to ${job.max}, digits only.`;
const linesOf = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean);
// why: core reads an empty answer as "type a whole number", which misleads with options shown
const missingChoice = (job, answer, ready) => ready && Boolean(job?.labels) && answer === "";
// BigInt min and max are written as strings, since JSON.stringify refuses BigInt
const jobKey = (job) => JSON.stringify([job.kind, `${job.min}`, `${job.max}`, job.labels]);

function localStore(storage) {
  return {
    get: (key) => storage.getItem(key),
    set: (key, value) => storage.setItem(key, value),
    del: (key) => storage.removeItem(key),
    keys: () => Array.from({ length: storage.length }, (_, i) => storage.key(i)),
  };
}

// why the list first: removing a key while walking storage.key(i) shifts the rest and skips one
function forgetAll(storage) {
  const ours = localStore(storage).keys().filter((key) => key.startsWith("bu:"));
  ours.forEach((key) => storage.removeItem(key));
  return ours.length;
}

// why two presses and no dialog: a dialog is clicked through by habit, and one slip mid-session
// deletes keys the session still needs
const forgetPress = (armedUntil, now) => (now <= armedUntil ? "forget" : "arm");

async function canMakeKeys(subtle) {
  try {
    await subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]);
    return true;
  } catch {
    return false;
  }
}

const $ = (id) => document.getElementById(id);

function textElement(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function setLine(node, text) {
  node.textContent = text;
  node.hidden = !text;
}

function setList(list, lines) {
  list.replaceChildren(...lines.map((line) => textElement("li", line)));
  list.hidden = !lines.length;
}

function choiceOf(label, index) {
  const radio = document.createElement("input");
  radio.type = "radio";
  radio.name = "choice";
  radio.value = `${index}`;
  const item = document.createElement("label");
  item.className = "check";
  // append with a string adds a text node: the label is never read as HTML
  item.append(radio, label);
  return item;
}

function showCode(box, code) {
  box.hidden = !code;
  box.querySelector("[data-code]").textContent = code ?? "";
  setLine(box.querySelector("[data-said]"), "");
}

function selectText(node) {
  const range = document.createRange();
  range.selectNodeContents(node);
  getSelection().removeAllRanges();
  getSelection().addRange(range);
}

async function copyCode(box) {
  const code = box.querySelector("[data-code]");
  const said = box.querySelector("[data-said]");
  try {
    await navigator.clipboard.writeText(code.textContent);
    setLine(said, "Copied.");
  } catch {
    selectText(code);
    setLine(said, "Select the code and copy it.");
  }
}

async function shareCode(box) {
  const said = box.querySelector("[data-said]");
  try {
    await navigator.share({ text: box.querySelector("[data-code]").textContent });
    setLine(said, "");
  } catch (error) {
    if (error.name !== "AbortError") setLine(said, "Sharing did not work; use Copy.");
  }
}

function wireCodeBox(box) {
  const share = box.querySelector("[data-share]");
  share.hidden = typeof navigator.share !== "function";
  share.addEventListener("click", () => shareCode(box));
  box.querySelector("[data-copy]").addEventListener("click", () => copyCode(box));
}

function showJobFields() {
  const total = $("job").value === "T";
  $("range").hidden = !total;
  $("labels").hidden = total;
}

function markField(field, text) {
  setLine($(`${field}-error`), text);
  for (const id of FIELD_PARTS[field]) {
    if (text) $(id).setAttribute("aria-invalid", "true");
    else $(id).removeAttribute("aria-invalid");
  }
}

function focusField(field) {
  const [first] = FIELD_PARTS[field];
  const node = field === "choices" ? document.querySelector("input[name=choice]") : $(first);
  node?.focus();
}

// shows a refusal by the field it is about, or else in `line`; returns that field or ""
function showRefusal(refusal, line, where) {
  const field = refusal ? fieldFor(refusal.code, where) : "";
  Object.keys(FIELD_PARTS).forEach((each) => markField(each, ""));
  setLine(line, refusal && !field ? refusalLine(refusal) : "");
  if (!field) return "";
  markField(field, refusal.text);
  focusField(field);
  return field;
}

// why: a refusal from an earlier press is about something this press has just put right; with no
// session on show, the outcome held only that refusal
function clearRefusals() {
  setLine($("refusal"), "");
  setLine($("start-refusal"), "");
  if ($("leave").hidden) $("outcome").hidden = true;
}

async function pressMake() {
  const kind = $("job").value;
  const range = { min: $("min").value.trim(), max: $("max").value.trim() };
  const options = kind === "T" ? range : { labels: linesOf($("options").value) };
  const out = await startCode($("word").value, $("name").value, kind, options);
  if (!out.refusal) clearRefusals();
  showRefusal(out.refusal, $("start-refusal"), { make: true, total: kind === "T" });
  showCode($("start-code"), out.next);
}

function buildAnswer(job) {
  $("total-answer").hidden = Boolean(job.labels);
  $("choice-answer").hidden = !job.labels;
  $("answer-range").textContent = job.labels ? "" : rangeLine(job);
  $("choices").replaceChildren(...(job.labels ?? []).map(choiceOf));
  page.shownJob = jobKey(job);
}

// the controls are built again only for another job, so a chosen option stays chosen
function showAnswer(job, members) {
  if (jobKey(job) !== page.shownJob) buildAnswer(job);
  page.job = job;
  setLine($("members"), membersLine(members));
  setLine($("small"), smallNote(members));
  $("answer-part").hidden = false;
}

function answerOf() {
  if (!page.job?.labels) return $("answer").value.trim();
  return document.querySelector("input[name=choice]:checked")?.value ?? "";
}

function showResult(result) {
  $("result").hidden = !result;
  if (!result) return;
  $("result-lines").replaceChildren(...resultLines(result).map((line) => textElement("li", line)));
  $("fingerprint").textContent = result.fingerprint;
}

// why: with the result in, or the session forgotten or left, the person's own answer is of no
// more use and must not stay on screen or come back for the next question; the options are built
// again with none chosen, and the tick goes so that a later Next is not stopped for want of an
// option
function clearAnswer() {
  $("answer").value = "";
  $("ready").checked = false;
  page.shownJob = "";
}

// why: core keeps the first C of a session, so a number, option or tick changed after it would
// be dropped without a word
function lockAnswer(locked) {
  page.locked = locked;
  $("answer").disabled = locked;
  $("choice-answer").disabled = locked;
}

// why hide: with no session left, the old list and answer controls would be for nothing
function hideAnswer() {
  $("answer-part").hidden = true;
  page.job = null;
  page.shown = null;
  clearAnswer();
  lockAnswer(false);
}

// why clear on Leave: it withdraws the answer even when a newer session is shown in its place.
// why hide on a refusal: the list on show is from an earlier Next; a refusal about the answer is
// shown beside the answer, so that stays
function updateAnswer(out, me) {
  if (out.result || (me.leave && !out.refusal)) clearAnswer();
  if (out.job) showAnswer(out.job, out.members);
  else if (out.refusal?.code !== "bad-answer") hideAnswer();
  lockAnswer(Boolean(out.committed) && !out.result);
}

// what a press brings into view: the code to post, else the result; a refusal about a field
// has already moved focus to that field
function viewTarget(out) {
  if (out.next) return "next-code";
  return out.result ? "result" : "";
}

// why nearest: the page moves only as far as it must; smooth only for those who allow motion
function bringIntoView(id) {
  if (!id) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  $(id).scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  if (id === "next-code") $(id).querySelector("[data-copy]").focus({ preventScroll: true });
}

function showOutcome(out, me) {
  const where = { make: false, total: !page.job?.labels };
  const field = showRefusal(out.refusal, $("refusal"), where);
  showCode($("next-code"), out.next);
  setLine($("todo"), leaveLine(me.leave, out) || todoLine(out, me.name));
  setLine($("step"), out.step ? stepLine(out.step, out.result) : "");
  setList($("notes"), capNotes(out.notes ?? []));
  showResult(out.result);
  // why: Leave ends the session in progress; with none, or with it done, it would do nothing
  const live = Boolean(out.job || out.step) && !out.result;
  for (const id of ["leave", "leave-hint"]) $(id).hidden = !live;
  updateAnswer(out, me);
  // why: a refusal shown by its field leaves nothing else to show here
  $("outcome").hidden = Boolean(field);
  bringIntoView(viewTarget(out));
}

// why: once a Next has found a session in a chat that holds the start code, that code is posted,
// and its "Post this" would stand beside the one for the code to post now
const startPosted = (job, code, chat) => Boolean(job) && code !== "" && chat.includes(code);

function hideStartCode(job, chat) {
  const box = $("start-code");
  if (startPosted(job, box.querySelector("[data-code]").textContent, chat)) box.hidden = true;
}

function syncTick() {
  const view = tickView($("ready").checked, $("chat").value, $("name").value, page.shown);
  $("ready").checked = view.checked;
  $("ready").disabled = view.disabled || page.locked;
  $("tick-hint").textContent = page.locked ? LOCKED : view.hint;
}

function setBusy(busy) {
  for (const id of ["next", "leave"]) $(id).disabled = busy || page.noKeys;
  setLine($("reading"), busy ? READING : "");
}

async function pressNext(leave) {
  const typed = { chat: $("chat").value, name: $("name").value };
  const tick = $("ready").checked;
  const me = meOf({ ...typed, answer: answerOf(), tick, shown: page.shown, leave });
  if (missingChoice(page.job, me.answer, me.ready)) return setLine($("todo"), CHOOSE);
  setBusy(true);
  await new Promise((done) => setTimeout(done, PAINT_MS));
  const out = await advance(typed.chat, me, page.store);
  setBusy(false);
  hideStartCode(out.job, typed.chat);
  showOutcome(out, me);
  if (!out.refusal) setLine($("start-refusal"), "");
  // why: a tick that did not count was for a list this press has just replaced
  if (tick && !me.ready) $("ready").checked = false;
  if (out.job) page.shown = typed;
  syncTick();
}

function disarm() {
  clearTimeout(page.timer);
  page.armedUntil = 0;
  $("forget").textContent = FORGET;
}

function pressForget() {
  if (forgetPress(page.armedUntil, Date.now()) === "arm") {
    page.armedUntil = Date.now() + ARMED_MS;
    page.timer = setTimeout(disarm, ARMED_MS);
    $("forget").textContent = AGAIN;
    return;
  }
  disarm();
  const count = forgetAll(localStorage);
  const items = count === 1 ? "item" : "items";
  setLine($("forgotten"), `Deleted ${count} saved ${items} from this browser.`);
  // why hide: the codes on screen came from keys that are now gone
  $("outcome").hidden = true;
  setLine($("todo"), "");
  hideAnswer();
  syncTick();
}

function noKeys() {
  page.noKeys = true;
  setLine($("no-keys"), NO_KEYS);
  for (const id of ["make", "next", "leave"]) $(id).disabled = true;
}

// why: a field's error is about what was typed there, so typing again clears it
function wireFields() {
  for (const [field, ids] of Object.entries(FIELD_PARTS)) {
    const inputs = field === "choices" ? ["choices"] : ids;
    for (const id of inputs) $(id).addEventListener("input", () => markField(field, ""));
  }
}

// why syncTick on input: a new paste or another name can hold another list, so the tick goes
// off at once and comes back only after a Next has shown the list for that chat
function wirePage() {
  page.store = localStore(localStorage);
  wireCodeBox($("start-code"));
  wireCodeBox($("next-code"));
  $("job").addEventListener("change", showJobFields);
  $("make").addEventListener("click", pressMake);
  $("next").addEventListener("click", () => pressNext(false));
  $("leave").addEventListener("click", () => pressNext(true));
  $("forget").addEventListener("click", pressForget);
  $("chat").addEventListener("input", syncTick);
  $("name").addEventListener("input", syncTick);
  wireFields();
  showJobFields();
  syncTick();
}

async function openPage() {
  wirePage();
  if (!(await canMakeKeys(globalThis.crypto?.subtle))) noKeys();
  document.body.dataset.ready = "yes";
}

if (typeof document === "object") openPage();

// Node tests load the pure parts; only Node has `module`.
if (typeof module === "object") module.exports = { tickView, meOf, leaveLine, capNotes, stepLine,
  todoLine, resultLines, refusalLine, fieldFor, membersLine, smallNote, rangeLine, linesOf,
  missingChoice, localStore, forgetAll, forgetPress, canMakeKeys, choiceOf, textElement,
  viewTarget, startPosted };
