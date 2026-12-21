"use strict";
// Finds Chrome or Edge and runs it headless on a local file: dumpDom returns the DOM it dumps,
// openPage drives the page over the DevTools Protocol. Used by tests that need a real browser;
// they skip with SKIP when none is found.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFile, spawn, spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");

const SKIP = "no Chrome or Edge found; set CHROME_PATH";
const FILES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
];
const COMMANDS = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser",
  "microsoft-edge", "microsoft-edge-stable"];

// why spawnSync --version: a command name is only a browser if it runs
const runs = (command) => spawnSync(command, ["--version"], { timeout: 10000 }).status === 0;

// CHROME_PATH first, then the usual files, then commands on the PATH; null when none is found
function findBrowser() {
  const given = process.env.CHROME_PATH;
  if (given) return fs.existsSync(given) ? given : null;
  return FILES.find((file) => fs.existsSync(file)) ?? COMMANDS.find(runs) ?? null;
}

function flags(profile, budget, url) {
  return ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    `--user-data-dir=${profile}`, `--virtual-time-budget=${budget}`, "--dump-dom", url];
}

// Opens the file in a fresh profile folder, waits `budget` ms of page time, resolves with the
// DOM as text. The folder is removed afterwards by its exact path.
function dumpDom(file, budget = 10000) {
  const browser = findBrowser();
  if (!browser) return Promise.reject(new Error(SKIP));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "bu-chrome-"));
  const options = { maxBuffer: 20 * 1024 * 1024, timeout: budget + 60000 };
  return new Promise((resolve, reject) => {
    execFile(browser, flags(profile, budget, pathToFileURL(file).href), options, (error, out) => {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      return error ? reject(error) : resolve(out);
    });
  });
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// why a try: on Windows, reading the file while Chrome still writes it fails with EBUSY
function readSoft(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

// why the file: with --remote-debugging-port=0 Chrome picks a free port and writes it, with the
// browser's WebSocket path, into DevToolsActivePort in the profile folder
async function socketUrl(profile) {
  const file = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 200; i++) {
    const [port, socketPath] = readSoft(file).split("\n");
    if (socketPath) return `ws://127.0.0.1:${port}${socketPath}`;
    await sleep(100);
  }
  throw new Error("Chrome did not open its DevTools port");
}

// what the page must never do: throw, log an error, or open a dialog
function problemOf({ method, params }) {
  if (method === "Runtime.exceptionThrown") {
    const { exception, text } = params.exceptionDetails;
    return `exception: ${exception?.description ?? text}`;
  }
  if (method === "Runtime.consoleAPICalled" && params.type === "error") {
    return `console.error: ${params.args.map((arg) => arg.value ?? arg.description).join(" ")}`;
  }
  if (method === "Log.entryAdded" && params.entry.level === "error") {
    return `log: ${params.entry.text}`;
  }
  if (method === "Page.javascriptDialogOpening") return `dialog: ${params.message}`;
  return null;
}

function heard(page, message) {
  const reply = page.waiting.get(message.id);
  page.waiting.delete(message.id);
  if (reply) return reply(message);
  const problem = problemOf(message);
  if (problem) page.problems.push(problem);
}

// sessionId undefined sends to the browser itself, a page's sessionId to that page
function call(page, method, params, sessionId) {
  page.count += 1;
  const id = page.count;
  page.socket.send(JSON.stringify({ id, method, params, sessionId }));
  return new Promise((resolve, reject) => page.waiting.set(id, (message) => (message.error
    ? reject(new Error(`${method}: ${message.error.message}`)) : resolve(message.result))));
}

// Evaluates an expression in the page, awaiting a promise, and returns its value.
async function run(page, expression) {
  const params = { expression, awaitPromise: true, returnByValue: true };
  const out = await call(page, "Runtime.evaluate", params, page.sessionId);
  if (out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description);
  return out.result.value;
}

async function until(page, expression, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    if (await run(page, expression)) return;
  }
  throw new Error(`waited ${ms} ms for: ${expression}`);
}

async function attach(page, url) {
  const { targetId } = await call(page, "Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call(page, "Target.attachToTarget", { targetId, flatten: true });
  page.sessionId = sessionId;
  for (const domain of ["Runtime", "Log", "Page"]) {
    await call(page, `${domain}.enable`, {}, sessionId);
  }
  await call(page, "Page.navigate", { url }, sessionId);
  await until(page, "document.body?.dataset.ready === 'yes'", 10000);
}

// Starts headless Chrome with a fresh profile folder; stop() ends it and removes the folder by
// its exact path
function launch(browser) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "bu-cdp-"));
  const chrome = spawn(browser, ["--headless=new", "--disable-gpu", "--no-first-run",
    "--no-default-browser-check", `--user-data-dir=${profile}`, "--remote-debugging-port=0"]);
  const exited = new Promise((done) => chrome.on("exit", done));
  const stop = async () => {
    chrome.kill();
    await exited;
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  };
  return { profile, stop };
}

async function connect(profile, url) {
  const socket = new WebSocket(await socketUrl(profile));
  await new Promise((done) => socket.addEventListener("open", done));
  const page = { socket, waiting: new Map(), count: 0, problems: [], sessionId: undefined };
  socket.addEventListener("message", (event) => heard(page, JSON.parse(event.data)));
  await attach(page, url);
  return page;
}

// Opens the file in headless Chrome and waits for the page to set data-ready. Returns
// { run, until, call, problems, close }.
async function openPage(file) {
  const browser = findBrowser();
  if (!browser) throw new Error(SKIP);
  const { profile, stop } = launch(browser);
  const page = await connect(profile, pathToFileURL(file).href).catch(async (error) => {
    await stop();
    throw error;
  });
  const close = () => {
    page.socket.close();
    return stop();
  };
  return { close, problems: page.problems, run: (expression) => run(page, expression),
    until: (expression, ms) => until(page, expression, ms),
    call: (method, params) => call(page, method, params, page.sessionId) };
}

module.exports = { findBrowser, dumpDom, openPage, SKIP };
