# Between Us

A group, such as a team, flatmates or friends, learns its total or average pay, how many people fall in each pay band, or the result of a secret vote, and nobody sees anyone else's answer. It exists because people want to know whether their pay is fair, but nobody wants to hand their number to a colleague or an organiser. There is no server and no organiser. Each person's page makes short codes, and the codes travel through the group chat the group already uses.

Discipline: Freestyle (Code Olympics Winter Championship 2026).

## Try it

Live: https://jay-opensource.github.io/between-us/ <!-- check: live link at ship -->

Or clone this repository and double-click `index.html`. Nothing to install. <!-- check: P4 -->

Then press "Play 4 people": ana, ben, cy and dee find a total, their spread over bands and a poll through one shared chat box. <!-- check: P5 -->

<!-- screenshot after P5 -->

## Threat model in five lines

1. Members are honest but curious. They follow the steps, and may try to learn more from what they see.
2. The chat must show who posted what. A name is whatever a code says, so the group checks the member list in the chat.
3. An answer can be a lie within the checked bounds, and a failed check names nobody.
4. Small groups leak. With 3 people, each learns the sum of the other two. A group under 3 is refused.
5. Every member must reveal, or there is no result.

The details are under [Limits](#limits).

## Why it exists

People want to know whether their pay is fair, whether their rent is in line with the flat, or what the group really thinks of a plan. Each of those numbers exists only if everyone shares something private. Today someone collects the answers: HR, a survey tool, whoever owns the spreadsheet. People who do not trust that person may hold back or soften their answers.

The projects found that avoid a collector need a server, a person who sets up the session and holds the key to the result, or a build with a package manager (see [Prior art](#prior-art)). Between Us needs a browser and the group chat people already use. Each answer stays in its owner's browser. The chat carries only codes: the session's settings, public keys, commits and masked answers. Only the sum comes out.

## Use it with your group

Each person opens the page, from the live link or from `index.html` in a copy, and types a name: 1 to 20 letters, digits or dashes. <!-- check: P4 -->

1. One person starts a session: a session word, the job (a total, bands or a poll), and the range or the options. The page makes a start code. They post it in the group chat. <!-- check: P4 -->
2. Everyone, the starter too, copies the whole chat, pastes it into the chat box and presses Next. The page shows a key code, with a Copy button. Post it in the chat. <!-- check: P4 -->
3. When every key code is in the chat, paste the chat again. The page lists the members it sees. Check that list in the chat with the group. Then type your answer, confirm the member list and press Next. Post the commit code. <!-- check: P4 -->
4. When every member has posted a commit, paste and press Next. Post the reveal code. <!-- check: P4 -->
5. When every reveal is in, paste and press Next. Everyone sees the same result and the same fingerprint. Compare the fingerprint in the chat. The same fingerprint means everyone added up the same codes. <!-- check: P4 -->

The step counter says which of the 3 steps you are on and who the page is waiting for. <!-- check: P4 --> If someone has gone, press "Leave this session" and start a new session without them. <!-- check: P4 --> "Forget everything" deletes what this page saved in the browser. <!-- check: P4 -->

## How it works

The whole engine is `core.js`. Apart from making the start code (`startCode`), the page calls one function, `advance(chatText, me, store)`, every time someone presses Next. It reads the whole pasted chat again and returns the next code to post, or the result. The chat is the whole state. The only secrets are in `store`, which holds this person's key and reveal in their own browser. <!-- check: P4 -->

A code is one line: `BU1.<session>.<name>.<kind>.<fields>.<check>`. The kinds are S (start), K (key), C (commit) and R (reveal). The check is the first 6 base64 characters of SHA-256 over the code. It catches a code damaged in copying. It proves nothing about who wrote the code, since anyone can recompute it.

**Keys.** For each session, each person makes a new X25519 key pair with Web Crypto and a 16-byte random value, and posts the public key and the random value as their K (`newKeys`, `keyCode`). The page checks every member's K before it uses it (`checkKeys`):

- A public key must be 32 bytes whose little-endian value is below p = 2^255 - 19 (`canonical`). That refuses a key with the top bit set and a value of p or more. X25519 ignores the top bit and reduces mod p, so without this check one key has several spellings, and a copy could pass as a new key. Base64 must also be the one spelling of its bytes (`fromB64`).
- Two members with the same public key are refused.
- A second K under one name is refused.
- A shared secret of all zeros, which a small-order public key gives, is refused by Web Crypto itself (tested in Node with the public keys 0 and 1). `pairKey` turns that error into a plain refusal naming the member.

**Pair keys.** The key two members share (`pairKey`) is SHA-256 over the X25519 shared secret plus both members' names, public keys and random values, imported as an HMAC-SHA256 key. The names, keys and random values are in the hash, so a copied key, or a key posted under another name, gives another pair key and so other masks.

**Masks.** An answer is a vector: one number for a total, or a one-hot vector for a poll or bands (1 for the chosen option, 0 for the others). For position i, the mask from one pair is HMAC-SHA256 over the session id, the member-list hash, the job and i, with its first 8 bytes read as an unsigned big-endian 64-bit number (`masksOf`). In each pair, the member whose name sorts first adds the mask and the other subtracts it, mod 2^64 (`commit`). In the sum over all members every mask cancels, and only the sum of the answers is left. One masked-sum function does totals, polls and bands.

**The member list.** The first C fixes who is in. It carries the member count m and the member-list hash, which is the first 16 bytes of SHA-256 over every member's name, public key and random value, in the UTF-8 byte order of the names (`listHash`). The members are the first m K codes of the session in chat order. A C with another count or hash is refused, naming its poster (`readSession`). A K posted after that is left out, with a note.

**Commit.** When the member list is confirmed and the answer typed, `commit` first checks that the key saved in this browser is the K posted under this name. It masks the answer, picks a 16-byte random salt, and makes the C, which holds the first 16 bytes of SHA-256 over the session id, the name, "C", the salt and the masked vector (`commitOf`). The C fixes every masked answer before anyone reveals. Without it, the last person to reveal could work out the others' total (they share a pair key with each) and pick an answer that steers the result. The salt stops anyone from trying every possible answer against a C. The R is saved, and the private key is deleted from the store at that moment, so nobody, the owner included, can make a second answer for the session.

**Reveal and result.** When every member has a C, each posts their R, which holds the masked vector and the salt. Each R must hold the right count of numbers below 2^64 and must match its C, or it is refused, naming its poster. The vectors are added mod 2^64 (`resultOf`), and `summary` checks the sum. A total must lie between n x min and n x max, and n x max must stay below 2^63, so the sum is exact. Poll and band counts must each be 0 to n and add up to n. The average is the total over n, to the nearest cent. For bands, the median band is the one holding the ceil(n/2)-th smallest answer.

**Fingerprint.** The fingerprint, also made in `summary`, is the first 10 base64 characters of SHA-256 over the start code and every member's K, C and R, sorted and joined by line feeds. A code from someone who is not a member is left out of it, so it cannot change it. Every member compares the fingerprint in the chat.

**Hash inputs.** Every hash that makes a pair key, the member-list hash or a commit, and every HMAC message that makes a mask, is the JSON of an array of strings, with binary values as base64, as UTF-8 bytes (`hashOf`, `masksOf`). That encoding is unambiguous: `["1","12"]` and `["11","2"]` differ. Names are sorted by their UTF-8 bytes, as Python sorts them. Python's `json.dumps(fields, ensure_ascii=False, separators=(",", ":"))` gives the same bytes, so a program outside this one can recompute every value. <!-- check: P6 --> The code check and the fingerprint hash the code text itself.

## What it refuses

Each refusal is one plain sentence. A refusal about another member's code names that member, and if the session cannot go on, it says to start a new one: "dee's reveal does not match their commit; start a new session." The impossible result names nobody, because the check cannot tell who lied.

- A name that is not 1 to 20 letters, digits or dashes, or that holds a hidden character.
- A session word that is not 1 to 20 small letters, digits or dashes; a start with a bad job, range, or option list (2 to 20 options, which must look different from each other).
- A range whose top is too big for the group: n x max must stay below 2^63.
- A chat with no start code.
- A key that is not 32 bytes and canonical, or a random value that is not 16 bytes; two members sharing a key; a key that gives an all-zero shared secret.
- Two different codes of one kind from one name in a session, such as two keys or two reveals.
- A commit to another member list; joining after the member list is fixed.
- A group of fewer than 3 or more than 20.
- An answer that is not a whole number in range, written in digits only.
- A key in this browser that is not the one posted under your name; a commit in this browser that is not the one in the chat; a key and answer that are no longer in this browser.
- A reveal that does not match its commit, or that does not hold the right numbers.
- A result that cannot be right: counts outside 0 to n or not adding up to n, or a total outside n x min to n x max.
- Saved data for the session that is damaged: "press Forget everything".

Some codes are left out with a note instead of being refused: a code damaged in copying (the note names its poster), <!-- check: P5 --> a code whose name holds a hidden character (shown as its code point), codes from other sessions, and codes from people who are not members.

Any error nobody foresaw becomes one sentence: "Part of this chat could not be read; paste it again." No raw error comes out of `advance` or `startCode`.

## Tests

One command, with Node 22 or newer and no packages to install:

```
node --test "tests/*.test.js"
```

It covers:

- X25519 on Web Crypto against RFC 7748 (https://www.rfc-editor.org/rfc/rfc7748): section 5.2 vectors 1 and 2, and the Diffie-Hellman example in section 6.1. Vector 2's u-coordinate has the top bit set, and the key check refuses it.
- The pair key and the member-list hash against Node's own SHA-256 and HMAC.
- 1,000 random groups of 3 to 20 people, with totals, polls and bands: every result equals the brute-force total or counts, and every member gets the same fingerprint.
- Attacks: a second reveal, a reveal changed after the commit, a key copied from another member, a key posted under someone else's name, a late key, a commit to another member list, a store cleared mid-way, forged counts, and trying every poll answer against a C.
- Reading real chats: timestamps, quoted replies, a word typed straight after a code, CRLF, names in other scripts, a chat converted to NFD, damaged codes, and a long hostile paste.
- The code rules for `core.js` and `ui.js`: lines of 100 characters or less, functions of 20 lines or less, 4 parameters at most, nesting 3 deep at most. <!-- check: P4 -->

The suite takes about 4 minutes (247 seconds with Node 22.22.1 on the computer this README was written on, while other work was running). The 1,000 random groups take almost all of it. <!-- check: re-measure after P4-P6 -->

An outside check in Python, using only the standard library (Python 3.11 or newer), recomputes every mask, commit and total from a test chat. It has its own X25519, written from RFC 7748. <!-- check: P6 -->

```
python -m unittest discover -s tests -p "*_test.py"
```

<!-- check: P6 -->

The Node command also runs a chi-square test that the masked values are spread evenly, <!-- check: P6 --> and the self-test page `tests/selftest.test.html` in headless Chrome. <!-- check: P6 -->

## What is in it

- `index.html`: the page's structure and a short "How it works" panel. <!-- check: P4 -->
- `style.css`: the look. <!-- check: P4 -->
- `core.js`: the engine. Reading codes, keys, masks, the commit, the checks and the result. It has no page access, so the same file runs in the page and in the Node tests.
- `ui.js`: the real flow for one person: name, start a session, chat box, answer, Next, Copy and Share, Leave this session, Forget everything, the step counter. <!-- check: P4 -->
- `demo.js`: "Play 4 people", the two columns, the two tamper buttons and "See for yourself". <!-- check: P5 -->
- `tests/`: the Node tests (`*.test.js`), with `test_group.js` to play a group through. Also the Python recompute `recompute_test.py` with its `fixture.json`, and the self-test page `selftest.test.html` with `test_chrome.js`, which runs it in headless Chrome. <!-- check: P6 -->
- `.github/workflows/ci.yml`: runs the Node tests on Ubuntu, Windows and macOS. <!-- check: P7 -->

## Decisions

- **No server.** The chat is the whole state. `advance` re-reads the whole chat on every press. A chat only grows, so every paste holds the same codes in the same order, and nothing has to be synced. `core.js` saves only each person's own key and reveal.
- **One masked-sum function for every job.** A poll is a one-hot vector, and bands are a poll over ordered bands. Totals, polls and bands share every line of the crypto.
- **Commit before reveal.** It stops the last person to reveal from steering the result, as described under [How it works](#how-it-works).
- **The key is deleted at the commit.** The R is fixed by then and needs no key. Nobody can make a second answer, so no list of used sessions or time limit is needed.
- **The member list is fixed by the first commit.** Everyone masks over the same list, and a key posted later changes nothing.
- **No packages.** Only Web Crypto in the browser, and Node's built-ins for the tests.
- **Classic scripts, not modules.** A module does not run from a double-clicked file. The same `core.js` loads in Node through one guarded `module.exports` line.
- **Freestyle, not Sprint.** The entry began in Sprint (300 lines at most), but every feature with readable code did not fit, so it moved to Freestyle and kept every feature.
- **No rerun code.** An earlier design had a code to rerun a session without someone who did not reveal. An attack on the design broke its guard, so it was cut. Instead, the group leaves the session and starts a new one without that person.

## Limits

- **Honest but curious only.** The commit stops a member from steering the result after seeing the others, and the key checks stop copied keys. Nothing stops a member from posting under another name, lying about their answer or leaving.
- **Names are whatever the codes say.** Anyone in the chat can post codes under another person's name or add made-up members. The page lists the members it sees, and the group must check that list against who is really in the chat before the first commit. If someone posts a K under ana's name before ana does, ana's page refuses to commit and nobody gets a result.
- **Look-alike letters.** Hidden characters in names are caught. Letters from other scripts that look the same are not: a Cyrillic "а" (U+0430) in "аna" makes a second member who looks like "ana". Checking the member list is the only defence.
- **One liar can move the result within the checked bounds.** The checks are: each count from 0 to n, the counts adding up to n, and a total between n x min and n x max. Someone running changed code can still move a poll to almost any split. In a group of 20 where the other 19 voted 10 to 9, the liar can add -10 to one count and +11 to the other, and the result reads 0 to 20 and passes. A total can be put anywhere from n x min to n x max. A failed check names nobody. Proving each answer valid needs zero-knowledge proofs, which are out of scope.
- **Small groups leak.** With 3 people, each learns the sum of the other two. With 4, each learns the sum of the other three. Groups under 3 are refused.
- **The result is not secret from the chat.** Anyone who can read the chat can add up the reveal codes. Only each person's own answer is hidden.
- **The result needs every member.** If one member never reveals, there is no result. The others leave the session and start a new one without them. If that person committed and the others revealed, they can already work out the others' total from the reveals in the chat, since they share a pair key with each. So the new session tells them nothing more.
- **Two results over almost the same people give away the difference.** If a question is run again with one person added, left out or swapped, the difference of the two totals is that person's answer, or the difference of two people's answers. That includes a late reveal in a session that was restarted without that person. The page cannot see across sessions, so the group must not rerun a question with one person changed.
- **The private key waits in the browser's storage** between the K and the C, as an extractable key (`newKeys`). Anything that can read this page's storage in that time can read it. <!-- check: P4 -->
- **Browsers.** The page needs X25519 in Web Crypto. Where it is missing, the page says so and names the minimum versions: Chrome 133, Firefox 130 and Safari 17. <!-- check: P4 -->

## Prior art

No project doing the whole idea was found: no server, no organiser and no install, with the group chat as the only channel, a commit step and the proof on screen. <!-- check: rivals re-check --> Masked sums, secure aggregation and multiparty computation in the browser are not new, and this project does not claim them. The new part is the whole package.

- Bonawitz et al., "Practical Secure Aggregation for Federated Learning on User-Held Data", arXiv 1611.04482 (https://arxiv.org/abs/1611.04482). It describes secure aggregation, where parties "collaboratively compute the sum of those values without revealing the values themselves". Between Us builds on this scheme.
- systemslibrarian/crypto-lab-silent-tally: a browser demo of secure summation with Shamir secret sharing, in which five hospitals' inputs are shown on one screen. Its source is TypeScript and Rust, built with npm.
- multiparty/web-mpc (Boston University): web-based surveys with multiparty computation. It needs Node.js, MongoDB and a server, and one person creates the session and keeps the key that unmasks the result.
- ammartahir24/SecureAggregation: Bonawitz's algorithm in Python, with a Flask and Socket.IO server, for machine learning.
- MPyC (lschoe/mpyc): a Python library for multiparty computation between parties that run it.
- JIFF (multiparty/jiff): a JavaScript library for multiparty computation; its clients connect through a JIFF server.

No code was copied from these projects. The only outside material is the RFC 7748 test vectors in `tests/keys.test.js`, cited there. <!-- check: user confirms -->

## How AI tools were used

<!-- check: user confirms -->

The entrant works alone. They chose the idea, the discipline, the cuts and every decision listed above. The code, the tests and the reviews were written by Claude Code (Anthropic's Claude), working as several agents under the entrant's direction, tests first. Separate agent runs attacked the design and the code; the problems they proved and their fixes are in the git history. This README was drafted the same way and checked against the code. The entrant can explain every part of the code, as the event's rule 4 asks.

## Run it

- Double-click `index.html` in a clone. Nothing to install. <!-- check: P4 -->
- Or open https://jay-opensource.github.io/between-us/ <!-- check: live link at ship -->
- Tests: `node --test "tests/*.test.js"` (Node 22 or newer), and `python -m unittest discover -s tests -p "*_test.py"` (Python 3.11 or newer). <!-- check: P6 -->
