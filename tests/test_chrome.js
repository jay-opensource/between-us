"use strict";
// Finds Chrome or Edge and runs it headless on a local file, returning the DOM it dumps.
// Used by tests that need a real browser; they skip with SKIP when none is found.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFile, spawnSync } = require("node:child_process");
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

module.exports = { findBrowser, dumpDom, SKIP };
