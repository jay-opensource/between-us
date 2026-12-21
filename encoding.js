"use strict";
// Bytes and text: UTF-8, base64 with one spelling per value, SHA-256 hashes, and JSON reading.

const B64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2,3})?$/;

const utf8 = (text) => new TextEncoder().encode(text);
// why chunks: spreading a long array as call arguments overflows the stack
function toB64(bytes) {
  const all = new Uint8Array(bytes);
  let text = "";
  for (let at = 0; at < all.length; at += 4096) {
    text += String.fromCharCode(...all.subarray(at, at + 4096));
  }
  return btoa(text).replace(/=+$/, "");
}
const randomB64 = (size) => toB64(crypto.getRandomValues(new Uint8Array(size)));

// why: one spelling per value, so a copied key cannot pass as new by changing its unused bits
function fromB64(text) {
  const binary = B64.test(text) ? atob(text) : "";
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return toB64(bytes) === text ? bytes : null;
}

const sha256 = (text) => crypto.subtle.digest("SHA-256", utf8(text));
// why: JSON of an array of strings is unambiguous (["1","12"] and ["11","2"] differ), and
// Python's json.dumps gives the same bytes, so an outside check can recompute every hash
const hashOf = (fields) => sha256(JSON.stringify(fields));
const hexOf = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

// why: chat and store text can be anything; what is not JSON comes back undefined, for the
// caller to refuse in its own words
function jsonOf(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
