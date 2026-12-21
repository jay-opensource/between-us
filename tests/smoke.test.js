"use strict";
// Plays the demo in headless Chrome the way a judge would: Play 4 people, the two columns, See
// for yourself, both attackers and an edited code. The expected results are worked out by hand
// from the demo's fixed answers, not read back from the page's arithmetic.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { findBrowser, openPage, SKIP } = require("./test_chrome.js");

const PAGE = path.join(__dirname, "..", "index.html");
const NAMES = ["ana", "ben", "cy", "dee"];
const PAY = ["52000", "58000", "48000", "75000"];
const TOP = 2n ** 64n;
// By hand. Pay: 52000 + 58000 + 48000 + 75000 = 233000, and 233000 / 4 = 58250.
// Bands: cy is under 50k, ana and ben are 50k to 60k, dee is over 70k. Sorted, the pays are
// 48000, 52000, 58000, 75000; the median band holds the 2nd of 4, 52000: 50k to 60k.
// Poll: ana Wed, ben Fri, cy Wed, dee Mon.
const LEARNED = {
  T: "Total: 233000, Average: 58250.00",
  B: "under 50k: 1, 50k to 60k: 2, 60k to 70k: 0, over 70k: 1, Median band: 50k to 60k",
  P: "Mon: 1, Wed: 2, Fri: 1",
};
const BANDS = ["under 50k", "50k to 60k", "60k to 70k", "over 70k"];
const SMALL = "With fewer than 5 people, the total says more about each person.";
const CHANGED = "Refused: dee's reveal does not match their commit; start a new session.";
const SAME_KEY = "Refused: ana and dee share a key; start a new session.";
const DAMAGED = "A code from ben is damaged or cut; ask them to post it again.";
const EDITED = "Refused: A code from ben in this session is damaged or was changed; ask them to " +
  "post it again.";

const texts = (selector) =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].map((node) => node.textContent)`;
const chatOf = (browser) => browser.run(`document.getElementById("demo-chat").value`);

// the codes in the chat text, read here with a pattern of the test's own
function codesIn(chat) {
  const found = chat.matchAll(/BU1\.([\w-]+)\.([a-z]+)\.([SKCR])((?:\.[\w+/-]+)+)/g);
  const codeOf = ([, sid, name, kind, rest]) =>
    ({ sid, name, kind, fields: rest.split(".").slice(1) });
  return [...found].map(codeOf);
}

// the codes of one kind and name in the last session of the chat
async function lastSession(browser, kind, name) {
  const codes = codesIn(await chatOf(browser));
  const sid = codes.findLast((code) => code.kind === "S").sid;
  return codes.filter((code) => code.sid === sid && code.kind === kind && code.name === name);
}

async function press(browser, id) {
  await browser.run(`document.getElementById(${JSON.stringify(id)}).click()`);
  await browser.until(`document.getElementById("demo").dataset.state === "done"`, 40000);
}

async function pick(browser, label, answer) {
  await browser.run(`(() => {
    const pick = document.getElementById("pick-code");
    const label = ${JSON.stringify(label)};
    pick.value = [...pick.options].find((option) => option.textContent === label).value;
    pick.dispatchEvent(new Event("change"));
    const number = document.getElementById("any-number");
    number.value = ${JSON.stringify(answer)};
    number.dispatchEvent(new Event("input"));
    const option = document.getElementById("any-option");
    option.value = ${JSON.stringify(answer)};
    option.dispatchEvent(new Event("change"));
  })()`);
  return { lines: await browser.run(texts("#mask-lines li")),
    sum: await browser.run(texts("#mask-sum li")) };
}

// each mask shown, added to the chosen answer mod 2^64, must give the code's number
function assertMasks(shown, answer, masked) {
  assert.equal(shown.lines.length, masked.length);
  shown.lines.forEach((line, i) => {
    const mask = BigInt(/= (\d+)$/.exec(line)[1]);
    assert.equal((answer[i] + mask) % TOP, BigInt(masked[i]), line);
  });
}

const outcomes = (browser, id) => browser.run(texts(`#${id} li`));

const setChat = (browser, text) => browser.run(`(() => {
  const chat = document.getElementById("demo-chat");
  chat.value = ${JSON.stringify(text)};
  chat.dispatchEvent(new Event("input")); })()`);

// changes the 10th character after ".K." or ".R." in the line `lineOf` picks, presses Next for
// everyone, puts the chat back as it was and returns what each panel said
async function editCode(browser, lineOf, kind) {
  const chat = await chatOf(browser);
  const line = lineOf(chat);
  const at = line.indexOf(`.${kind}.`) + 12;
  const edited = `${line.slice(0, at)}${line[at] === "A" ? "B" : "A"}${line.slice(at + 1)}`;
  await setChat(browser, chat.replace(line, edited));
  await press(browser, "next-all");
  const lines = await outcomes(browser, "edit-outcome");
  await setChat(browser, chat);
  return lines;
}

const options = { skip: findBrowser() ? false : SKIP, timeout: 120000 };

test("the demo, played in a browser", options, async (t) => {
  const browser = await openPage(PAGE);
  let edited = [];
  try {
    await t.test("Play 4 people: each person learns every result, with one fingerprint per job",
      async () => {
        await press(browser, "play");
        const blocks = await browser.run(`[...document.querySelectorAll("#learned [data-job]")]
          .map((block) => ({ job: block.dataset.job,
            lines: [...block.querySelectorAll("li")].map((li) => li.textContent) }))`);
        assert.deepEqual(blocks.map((block) => block.job), ["T", "B", "P"]);
        const prints = new Set();
        for (const { job, lines } of blocks) {
          const learned = lines.map((line) => line.replace(/\. Fingerprint: \S+$/, ""));
          assert.deepEqual(learned, NAMES.map((name) => `${name}: ${LEARNED[job]}`));
          const seen = new Set(lines.map((line) => /Fingerprint: (\S+)$/.exec(line)[1]));
          assert.equal(seen.size, 1, `${job}: ${[...seen]}`);
          prints.add(...seen);
        }
        assert.equal(prints.size, 3);
        const small = await browser.run(`document.getElementById("demo-small").textContent`);
        assert.equal(small, SMALL);
      });

    await t.test("the chat column shows each reveal's numbers from the chat, and no answer",
      async () => {
        const headings = await browser.run(texts("#after h3"));
        assert.deepEqual(headings.slice(0, 2), ["What the chat saw", "What each person learned"]);
        const reveals = codesIn(await chatOf(browser)).filter((code) => code.kind === "R");
        const saw = await browser.run(`[...document.querySelectorAll("#saw li")].map((li) =>
          [li.dataset.who, ...[...li.children].map((part) => part.textContent)])`);
        // the jobs play in this order, so reveals 0-3 are the total, 4-7 bands and 8-11 the poll
        const labels = (i) => [["Pay"], BANDS, ["Mon", "Wed", "Fri"]][Math.floor(i / 4)];
        assert.deepEqual(saw, reveals.map((code, i) => [code.name,
          ...code.fields[0].split("-").map((number, k) => `${labels(i)[k]}: ${number}`)]));
        assert.equal(saw.length, 12);
        const numbers = saw.flatMap(([, ...parts]) => parts.map((part) => part.split(": ")[1]));
        for (const number of numbers) {
          assert.ok(!PAY.includes(number) && BigInt(number) > 1n, `${number} shows an answer`);
        }
      });

    await t.test("See for yourself: answer + mask is exactly the chosen code's number",
      async () => {
      const reveals = codesIn(await chatOf(browser)).filter((code) => code.kind === "R");
      const deeTotal = reveals.find((code) => code.name === "dee").fields[0];
      const total = await pick(browser, "dee, total", "12345");
      assertMasks(total, [12345n], [deeTotal]);
      assert.deepEqual(total.sum,
        [`Pay: answer + mask = ${deeTotal}`, "Exactly the number in dee's code."]);
      const cyPoll = reveals.filter((code) => code.name === "cy")[2].fields[0];
      const poll = await pick(browser, "cy, poll", "2");
      assertMasks(poll, [0n, 0n, 1n], cyPoll.split("-"));
      const sums = cyPoll.split("-").map((n, i) => `${["Mon", "Wed", "Fri"][i]}: answer + mask = ${n}`);
      assert.deepEqual(poll.sum, [...sums, "Exactly the numbers in cy's code."]);
      });

    await t.test("Edit a code of an earlier session: every panel names its poster in a note",
      async () => {
        const bensFirst = (chat) => chat.split("\n").find((line) => line.includes("ben: BU1."));
        const lines = await editCode(browser, bensFirst, "K");
        assert.equal(lines.length, 4);
        lines.forEach((line) => assert.ok(line.includes(DAMAGED), line));
      });

    await t.test("Edit a reveal of the last session: the other three refuse, naming its poster",
      async () => {
        const bensLast = (chat) => chat.split("\n").findLast((line) => line.includes("ben: BU1."));
        edited = await editCode(browser, bensLast, "R");
        const others = NAMES.filter((name) => name !== "ben");
        assert.deepEqual(edited.filter((line) => !line.startsWith("ben:")),
          others.map((name) => `${name}: ${EDITED}`));
      });

    await t.test("Edit a reveal of the last session: the poster's panel says its own code was " +
      "damaged", () => {
      const ben = edited.find((line) => line.startsWith("ben: "));
      assert.match(ben, /^ben: Refused: .*damaged/);
      assert.doesNotMatch(ben, /browser/);
    });

    await t.test("Change an answer after the commit: every panel refuses, naming dee", async () => {
      await press(browser, "tamper-answer");
      const lines = await outcomes(browser, "answer-outcome");
      NAMES.forEach((name, i) => assert.ok(lines[i].startsWith(`${name}: ${CHANGED}`), lines[i]));
      const deeReveals = await lastSession(browser, "R", "dee");
      assert.equal(deeReveals.length, 1, "the attacker's R stands in place of dee's real one");
      const [forged] = deeReveals;
      const [real] = codesIn(await browser.run(`JSON.parse(group.people[3].store
        .get("bu:${forged.sid}:dee:r"))[1]`));
      assert.equal(BigInt(forged.fields[0]), (BigInt(real.fields[0]) + 25000n) % TOP);
      assert.notEqual(forged.fields[1], real.fields[1], "a fresh salt");
    });

    // why the empty chat: the stores still hold the last attack's session, which a judge's
    // cleared chat no longer has; the attack must not depend on it
    await t.test("Copy someone's key, after the chat was emptied: every panel refuses, naming ana " +
      "and dee", async () => {
      await setChat(browser, "");
      await press(browser, "tamper-key");
      const lines = await outcomes(browser, "key-outcome");
      NAMES.forEach((name, i) => assert.ok(lines[i].startsWith(`${name}: ${SAME_KEY}`), lines[i]));
      const [ana] = await lastSession(browser, "K", "ana");
      const [dee] = await lastSession(browser, "K", "dee");
      assert.equal(dee.fields[0], ana.fields[0]);
    });

    await t.test("320 wide: no sideways scroll", async () => {
      const metrics = { width: 320, height: 800, deviceScaleFactor: 1, mobile: true };
      await browser.call("Emulation.setDeviceMetricsOverride", metrics);
      const widths = await browser.run(`[document.documentElement.scrollWidth,
        document.documentElement.clientWidth]`);
      assert.ok(widths[0] <= widths[1], `${widths}`);
    });

    await t.test("no uncaught exception, console error or dialog", () => {
      assert.deepEqual(browser.problems, []);
    });
  } finally {
    await browser.close();
  }
});
