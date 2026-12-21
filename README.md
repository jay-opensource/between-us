# Between Us

Find out what your group earns, thinks or votes, without anyone seeing anyone else's answer.

![Discipline: Freestyle](https://img.shields.io/badge/discipline-Freestyle-1F57A8) ![Code Olympics Winter 2026](https://img.shields.io/badge/Code%20Olympics-Winter%202026-1F57A8) ![No server](https://img.shields.io/badge/server-none-1D6B3A) ![No install](https://img.shields.io/badge/install-none-1D6B3A) ![No packages](https://img.shields.io/badge/packages-none-1D6B3A) ![Tests: one command](https://img.shields.io/badge/tests-one%20command-55595F)

A team wants to know whether its pay is fair. Flatmates want to compare rent, and friends want an honest vote. Each of those numbers needs everyone to share something private, and nobody wants to hand their number to a colleague or an organiser. Between Us gives the group its total, average, spread over bands or vote, and nobody sees anyone else's answer. There is no server and no organiser. The codes travel through the group chat you already use.

## Try it in 60 seconds

You need only a browser.

- Live: https://jay-opensource.github.io/between-us/ <!-- check: live link at ship -->
- Or clone this repository and double-click `index.html`. Nothing to install, no account, and the page sends nothing over the network.
- Press "Play 4 people" at the top of the page. Four people, ana, ben, cy and dee, find their total pay, their pay over bands and a poll on the lunch day, one job after another in one shared chat.
- Read the two columns: what the chat saw, beside what each person learned. Then try "See for yourself", the two attacks, and an edit of your own: change one character of a code in the shared chat and press "Next for everyone".

## Threat model in five lines

1. Members are honest but curious. They follow the steps, and may try to learn more from what they see.
2. The chat must show who posted what. A name is whatever a code says, so the group checks the member list in the chat.
3. An answer can be a lie within the checked bounds, and a failed check names nobody.
4. Small groups leak. With 3 people, each learns the sum of the other two. A group under 3 is refused.
5. Every member must reveal, or there is no result.

The details are under [Limits](#limits).

![The demo after Play 4 people: cy's and dee's panels each show the lunch poll's counts with the same stamped fingerprint, the shared chat holds only codes, and the two columns show the masked numbers the chat saw beside the total of 233000 that each person learned.](docs/screenshot.png)

## Inspiration

Some numbers exist only if everyone shares something private: the average pay in a team, the rent each flatmate pays, an honest score for a manager, a vote on where the trip goes. Today someone collects the answers, such as HR, a survey tool or whoever owns the spreadsheet. People who do not trust that person may hold back or soften their answers.

The maths to add numbers without seeing them is not new (see [Prior art](#prior-art)). The tools that use it need a server, a person who runs the session and holds the key to the result, or an install. I wanted something a group could use straight away, in the chat it already has, with nobody in charge.

Between Us is for any group that shares a chat:

- a team checking whether pay is fair;
- flatmates comparing rent;
- a manager who wants honest scores;
- friends voting on a trip.

## What it does

Between Us does three jobs:

- **Total and average** of one private whole number per person, inside a range the starter sets.
- **Spread:** how many people fall in each band, and which band holds the median. Only the counts appear.
- **Poll:** a secret vote between 2 and 20 options. Only the counts appear.

A session has 3 to 20 people. The group chat is the whole state. Each person pastes the chat into the page and presses Next. The page reads every code in the chat and shows the next code to post, or the result. Pasting the same chat again gives the same code. The person who starts a session picks the question and then posts the same codes as everyone else.

This is a real session of three, made by `core.js` through the test helper `tests/test_group.js`. Ana typed 52000, ben 61000 and cy 48500:

```
[20/12/2026, 14:00:00] ana: BU1.team-pay-BTDP.ana.S.T.0.200000.6qAFbb
[20/12/2026, 14:00:01] ana: BU1.team-pay-BTDP.ana.K.fTuv49jRJC2QsTv9V//w7NaZbAvA2S/Rb/xAZhbHpQU.JOBHpSdJY2aNHUyEdnlrGw.ypgDz0
[20/12/2026, 14:00:02] ben: BU1.team-pay-BTDP.ben.K.vinQlbofKeqx9yAdauWhKttk8JqUaSXTMD/de2/6kUY.sdk06jIW04RWwNIhbS784A.Irt1RN
[20/12/2026, 14:00:03] cy: BU1.team-pay-BTDP.cy.K.Q5fGJ1On5cksW8aTcNgExAd+av3+gaKHEn4Xu7KH2lE.n82Yhclqj5y6dUcmUhu5Aw.NgZIha
[20/12/2026, 14:00:04] ana: BU1.team-pay-BTDP.ana.C.3.E1+7AZw6anNpEA/1Q4rBnA.pgrisXWm7AjIFS2kwhrvtw.tQCRNz
[20/12/2026, 14:00:05] ben: BU1.team-pay-BTDP.ben.C.3.E1+7AZw6anNpEA/1Q4rBnA.izIIPesU7rjimYsNhtzWrA.Q3yebr
[20/12/2026, 14:00:06] cy: BU1.team-pay-BTDP.cy.C.3.E1+7AZw6anNpEA/1Q4rBnA.Ercc+gSZ+zBsOzb8R7MzMQ.A6y4Sk
[20/12/2026, 14:00:07] ana: BU1.team-pay-BTDP.ana.R.4284427340078869785.VISIYFP8+nLv5Skb8TWNww.bjh1Pf
[20/12/2026, 14:00:08] ben: BU1.team-pay-BTDP.ben.R.1205936682631701595.0+41ryA5PQznk8nk25vP/g.BjyhTY
[20/12/2026, 14:00:09] cy: BU1.team-pay-BTDP.cy.R.12956380050999141736.8MvlYvsFENLfuygNk8EUGg.CtmocS
```

Each of the three saw: total 161500, average 53833.33, fingerprint `NRF3zMQ+7H`. You can check the total by hand. The three numbers in the R codes add up to 18446744073709713116, which is 2^64 + 161500. The masks cancel mod 2^64, and no single R number shows anyone's pay. To see it in the page, type the name ana, paste this chat and press Next: you get the same total and fingerprint.

## How it works

A session takes four kinds of code, each one line of text in the chat:

```
  in each person's browser                     posted in the group chat
  ----------------------------------------     ------------------------------------------
  starter picks the job, range or options      S  start: session id, job, range or options
  each makes an X25519 key pair                K  key: name, public key, random value
  each masks their answer and commits to it    C  commit: member count, list hash, commit
  each shows their masked answer and salt      R  reveal: masked vector, salt
  anyone adds every R, and the masks cancel    result and fingerprint, the same for all
```

The engine is `core.js`. The page calls `startCode` to make an S, and `advance(chatText, me, store)` each time someone presses Next. `advance` reads the whole pasted chat again and returns the next code to post, or the result. The only secrets are in `store`, the browser's local storage on that person's device. It holds their private key until their commit, then their reveal until the result. After the result it keeps only a small mark that the session is done, so an older copy of that chat makes no new key.

A code looks like `BU1.<session>.<name>.<kind>.<fields>.<check>`. The check is the first 6 base64 characters of SHA-256 over the code. It catches a code damaged in copying. It proves nothing about who wrote the code, since anyone can recompute it.

**Keys.** For each session, each person makes a new X25519 key pair with Web Crypto and a 16-byte random value (`newKeys`). Their K carries the public key and the random value (`keyCode`). `checkKeys` checks every member's K before it is used:

- A public key must be 32 bytes whose little-endian value is below p = 2^255 - 19 (`canonical`). This refuses a key with the top bit set, and a value of p or more. X25519 ignores the top bit and reduces mod p, so without this check one key has several spellings. A copy could then pass as a new key.
- Base64 must be the one spelling of its bytes (`fromB64`).
- Two members with the same public key are refused.
- A second K under one name is refused.
- A shared secret of all zeros, which a small-order public key gives, is refused by Web Crypto itself. The tests show this in Node with the public keys 0 and 1. `pairKey` turns that error into a plain refusal naming the member.

**Pair keys.** Two members share a pair key (`pairKey`). It is SHA-256 over the X25519 shared secret plus both members' names, public keys and random values, imported as an HMAC-SHA256 key. The names, keys and random values are in the hash. So a copied key, or a key posted under another name, gives another pair key and other masks.

**Masks.** An answer is a vector: one number for a total, or a one-hot vector for a poll or bands (1 for the chosen option, 0 for the others). For position i, the mask from one pair is HMAC-SHA256 over the session id, the member-list hash, the job and i (`masksOf`). Its first 8 bytes are read as an unsigned big-endian 64-bit number. In each pair, the member whose name sorts first adds the mask and the other subtracts it, mod 2^64 (`commit`). In the sum over all members every mask cancels, and only the sum of the answers is left. One masked-sum function does totals, polls and bands.

**The member list.** The first C fixes who is in. It carries the member count m and the member-list hash (`listHash`): the first 16 bytes of SHA-256 over every member's name, public key and random value, in the UTF-8 byte order of the names. The members are the first m K codes of the session in chat order. `readSession` refuses a C with another count or hash, naming its poster. A K posted after the first C is left out, with a note.

**Commit.** You confirm the member list and give your answer, then `commit` runs:

1. It checks that the key saved in this browser is the K posted under your name.
2. It masks your answer and picks a 16-byte random salt.
3. It makes the C, which holds the first 16 bytes of SHA-256 over the session id, your name, "C", the salt and the masked vector (`commitOf`).
4. It saves your R and deletes your private key from the store.

The C fixes every masked answer before anyone reveals. Without it, the last person to reveal could work out the others' total, since they share a pair key with each. They could then pick an answer that steers the result. The salt matters when a few members together hold all of one person's pair keys, such as the other two in a group of 3. Without it, they could test every possible answer against that person's C. Once the key is gone, nobody, the owner included, can make a second answer for the session.

**Reveal and result.** When every member has a C, each posts their R: the masked vector and the salt. `resultOf` refuses an R that does not hold the right count of numbers below 2^64, or that does not match its C, naming its poster. It adds the vectors mod 2^64, and `summary` checks the sum:

- A total must lie between n x min and n x max. The start and the commit refuse a range where n x max reaches 2^63, so the sum is exact.
- Poll and band counts must each be 0 to n and add up to n.
- The average is the total over n, to the nearest cent.
- For bands, the median band is the one holding the ceil(n/2)-th smallest answer.

**Fingerprint.** `summary` also makes the fingerprint: the first 10 base64 characters of SHA-256 over the start code and every member's K, C and R, sorted and joined by line feeds. A code from someone who is not a member is not part of it, so it cannot change it. Every member compares the fingerprint in the chat.

**Hash inputs.** Every hash that makes a pair key, the member-list hash or a commit is taken over JSON of an array of strings, as UTF-8 bytes (`hashOf`). So is every HMAC message that makes a mask (`masksOf`). Binary values go in as base64. This encoding cannot be read two ways: `["1","12"]` and `["11","2"]` differ. Names are sorted by their UTF-8 bytes, as Python sorts them. Python's `json.dumps(fields, ensure_ascii=False, separators=(",", ":"))` gives the same bytes, and `tests/recompute_test.py` uses exactly that to recompute every value. The code check and the fingerprint hash the code text itself.

## How I built it

The build kept the engine apart from the page, and checked the engine from outside:

- **A pure engine.** `core.js` has no page access. The same file loads in the page and in the Node tests, so the tests run the code the page runs.
- **A thin page.** `ui.js` reads the page, calls `core.js` and shows what comes back. Names, option labels, notes and refusals go into the page as text, never as HTML. A test checks that `ui.js` and `demo.js` have no way to insert HTML.
- **A demo on the same engine.** `demo.js` gives each of its four people their own store in memory and the same chat text, and calls the same `advance` as real use.
- **Classic scripts, no build step.** A module script does not run from a double-clicked file. So every script is a classic script, and `core.js` ends with one guarded `module.exports` line for Node.
- **No packages, no font files.** The page uses Web Crypto and the system's own fonts, the tests use Node's built-ins, and the outside check uses Python's standard library.
- **A look taken from the subject.** The page is warm paper with one colour per person in the demo. A tint drawn from the masks' own + and − sits behind the opening and behind "What the chat saw". The demo's chat runs down its own column, and the fingerprint is a stamp, the same mark on every person's result.
- **Tests first, then attacks.** Each behaviour started as a failing test. Separate review rounds then tried to break the design and the code. Each problem they proved got a test and a fix.
- **Checks from outside the engine.** A Python program with its own X25519 recomputes every number from saved test chats. A chi-square test checks that masked values look random. A self-test page runs the RFC 7748 vectors and a 5-person total in your own browser. A smoke test plays the whole demo in headless Chrome.
- **CI on three systems.** GitHub Actions runs the Node tests on Ubuntu, Windows and macOS, and the Python check on Python 3.11 and the newest 3.x.
- **Code rules, checked by a test** on every script in the root: lines of 100 characters or less, functions of 20 lines or less, 4 parameters at most, nesting 3 deep at most, and no top-level name declared in two scripts.

## Challenges I ran into

These were the hard parts:

- **Hostile input took more work than the maths.** The masks are a few lines. Reading whatever people paste, and refusing each bad case in one plain sentence, is most of `core.js`.
- **A confident wrong total.** One person in two browsers, or two tabs pressing Next at once, could commit with a key that was not the K posted in the chat. The masks then did not cancel. Every member got the same wrong total, and it looked right. The commit now checks the saved key against the posted K.
- **Invisible and look-alike names.** "ana" and "ana" followed by an invisible character looked like one person and counted as two. Names with hidden characters are now refused when typed, and left out with a note when read. Look-alike letters from other scripts are still a stated limit.
- **Copied keys.** A copy of someone's public key with the unused top bit flipped is the same key to X25519, and Web Crypto imports it. A plain "same key" check would miss it, so only the one canonical spelling is accepted.
- **Who is in.** A key posted late could change the member list under people who had already committed. The first commit now fixes the list by count and hash.
- **What chat apps do to text.** Timestamps, quoted replies, a word typed straight after a code, Windows line endings, and pastes that change the Unicode form of names in other scripts. Each has a test.
- **An edited code.** A code with one character changed fails its check, so it was read as missing. A later step then blamed the wrong person, or told the poster their key was lost. It is now refused, naming the person who posted the code.
- **The line budget.** I started in Sprint (300 lines at most), but every feature with readable code did not fit, so I moved to Freestyle and kept every feature.

## Accomplishments I'm proud of

Each of these is checked by a test in this repository:

- X25519 passes RFC 7748's test vectors three ways: on Web Crypto in Node, in the self-test page in a real browser, and in a separate X25519 written in Python.
- 1,000 random groups of 3 to 20 people give exactly the brute-force totals, counts and median bands.
- The Python check rebuilds every key, mask, commit, total and fingerprint of three saved sessions with the standard library only. It refuses each of 12 one-byte changes to them.
- Every refusal is one plain sentence, and no raw error comes out of the engine.
- There is no server. The page loads only its own files and works from a double-clicked file.

## What I learned

- A sum that cancels is not enough. The worst bug was not in the maths: it was a key in the wrong browser.
- Hash inputs need an encoding that cannot be read two ways. JSON of an array of strings is short to write and matches Python byte for byte.
- A commit needs a salt even when the values look random, because a few members together can hold all of one person's masks.
- Writing down what the design cannot stop was as useful as the tests.

## What's next

None of this is built yet:

- zero-knowledge range proofs, so each answer is proven to be in range and a liar is caught by name;
- a smoother phone flow, from the share sheet into the chat app and back;
- more jobs, such as a median of private numbers without fixed bands.

## Use it with your group

Each person opens the page, from the live link or from `index.html` in a copy. The page numbers your steps.

1. Under "1. Your name", type 1 to 20 letters, digits or dashes. Keep the same name all through the session.
2. If you start the session, open "Start a new session (only the person who starts does this)". Type a session word, pick the job (Total, Poll or Spread over bands), and give the range or the options, one per line. Press "Make start code" and post the code in the group chat.
3. Under "2. Paste the whole group chat", paste everything from the chat and press Next. Post the key code the page shows. Copy puts it on your clipboard, and Share appears where your browser has it.
4. When every key code is in the chat, paste the chat again and press Next. "3. Your answer and the member list" shows who is in. Check that list against the people in the chat.
5. Type your number or choose your option, tick "The member list is right" and press Next. Post the commit code.
6. When every member has posted a commit, paste the chat and press Next. Post the reveal code.
7. When every reveal is in, paste the chat and press Next. Compare the fingerprint in the chat. The same fingerprint means everyone added up the same codes.

While Next works, the page says "Reading the chat…". A step line says what the session waits for, such as "Step 2 of 3: waiting for commits from cy". With 3 or 4 people, the page notes that the total says more about each person.

The tick counts only for the chat and the name whose member list a Next showed. If you paste another chat or change your name, the tick clears, and you press Next to see the new list first.

A refusal about something you typed appears under that field. Any other refusal appears by the Next button.

If someone has gone, press "Leave this session" and start a new session without them. The button appears only while you are in a session, and the page then says "You left this session."

To clear this browser, press "Forget everything" twice within 5 seconds. It deletes everything Between Us saved here: keys, reveals and the marks of finished sessions.

The page also links to the self-test page, which checks the key maths in your browser.

## What it refuses

Each refusal is one plain sentence. A refusal about another member's code names that member. If the session cannot go on, it says to start a new one: "dee's reveal does not match their commit; start a new session." The impossible result names nobody, because the check cannot tell who lied.

The engine refuses:

- a name that is not 1 to 20 letters, digits or dashes, or that holds a hidden character;
- a name that does not start with a letter or a digit;
- a session word that is not 1 to 20 small letters, digits or dashes;
- a start with a bad job, range or option list (2 to 20 options that look different from each other), with a sentence that names the part to change;
- options that hold characters that reverse the direction of text;
- an option longer than 100 characters, and options that differ only in their spaces;
- a range whose top is too big for the group, because n x max must stay below 2^63;
- a chat with no start code, and a chat with more than 5,000 codes;
- a key that is not 32 bytes and canonical, a random value that is not 16 bytes, two members sharing a key, and a key that gives an all-zero shared secret;
- two different codes of one kind from one name in a session, such as two keys or two reveals;
- an edited code of the current session, naming its poster, once the session is past the step that collects that kind of code: a key once anyone has committed, a commit once anyone has revealed, a reveal once every member has committed;
- your own code edited in the chat, with its own sentence: post it again from your sent messages;
- a commit to another member list, and joining after the member list is fixed;
- a group of fewer than 3 or more than 20;
- an answer that is not a whole number in range, written in digits only;
- a key in this browser that is not the one posted under your name, a commit in this browser that is not the one in the chat, and a key and answer no longer in this browser;
- a chat older than your own codes: "This chat is older than your own codes; paste the whole chat, up to now.";
- a reveal that does not match its commit, or that does not hold the right numbers;
- a result that cannot be right: counts outside 0 to n or not adding up to n, or a total outside n x min to n x max;
- saved data for the session that is damaged or does not match its own codes ("press Forget everything").

The page refuses a browser without X25519 in Web Crypto. It names the first versions that have it, from MDN's browser compatibility data: Chrome 133, Edge 133, Firefox 130 or Safari 17.

Some codes are left out with a note instead: a code whose name holds a hidden character (shown as its code point), codes from other sessions, codes from people who are not members, and a damaged code from a name with no intact key, commit or reveal in the session. A damaged start code, or a damaged code before its step is past, is also a note, so a junk line in the chat never blocks a session.

Any error nobody foresaw becomes one sentence: "Part of this chat could not be read; paste it again." No raw error comes out of `advance` or `startCode`.

## Tests

Run the whole suite with one command. You need Node 22 or newer and no packages:

```
node --test "tests/*.test.js"
```

The suite covers:

- X25519 on Web Crypto against RFC 7748 (https://www.rfc-editor.org/rfc/rfc7748): section 5.2 vectors 1 and 2, and the Diffie-Hellman example in section 6.1. Vector 2's u-coordinate has the top bit set, and the key check refuses it.
- The pair key and the member-list hash against Node's own SHA-256 and HMAC.
- 1,000 random groups of 3 to 20 people, with totals, polls and bands. Every result equals the brute-force total or counts, and every member gets the same fingerprint.
- Attacks: a second reveal, a reveal changed after the commit, a key copied from another member, a key posted under someone else's name, a late key, a commit to another member list, a store cleared mid-way, forged counts, trying every poll answer against a C, and codes edited in the chat.
- Real chats: timestamps, quoted replies, a word typed straight after a code, CRLF, names in other scripts, a chat converted to NFD, damaged codes, and a long hostile paste.
- The page's wiring, in a fake document: the step line, results, refusals shown as text and by their field, the tick that counts only for the list shown, Leave, Forget everything, the local storage wrapper and the X25519 check.
- The demo, played in headless Chrome by `tests/smoke.test.js`: Play 4 people with every result worked out by hand, the two columns, See for yourself, both attacks, edited codes, a 320-pixel-wide window with no sideways scroll, and no console error.
- A chi-square test that masked values are spread evenly over byte values when every answer is 0.
- The self-test page `tests/selftest.test.html` in headless Chrome or Edge, which must show "ok".
- Older copies of a chat, junk lines under a member's name, saved data changed by hand, names and options at their limits, and a paste of more than 5,000 codes (`tests/fixes.test.js`).
- The saved test chats in `tests/fixture.json`, which must still give their saved results.
- The code rules on every script in the root.

A review round also changed the code on purpose, one change at a time, to see whether the tests noticed. The changes they missed now have tests, among them: the tick rule and Forget deleting only `bu:` items (`tests/ui.test.js`), no HTML insertion in `demo.js` (`tests/ui.test.js`), the demo attacker's +25000 and fresh salt (`tests/smoke.test.js`), a saved key with another random value, and who counts as having joined a session (`tests/fixes.test.js`).

With no Chrome or Edge installed, the two browser tests (the self-test page and the demo) are skipped. One more test is skipped on purpose: it rewrites `tests/fixture.json`, and runs only when `BU_WRITE_FIXTURE=1` is set.

Here, with Node 22.22.1 and other work running on the same computer, the 180 tests took 385 seconds, about 6.5 minutes: 179 passed and 1 was skipped on purpose. The 1,000 random groups took 380 of those seconds.

The outside check needs Python 3.11 or newer and the standard library only. It recomputes every value of three saved sessions with its own X25519, and checks that 12 one-byte changes are each refused. It took about 1 second here:

```
python -m unittest discover -s tests -p "*_test.py"
```

## What is in it

The repository holds these files:

- `index.html`: the page's structure, a short "How it works" panel and a link to the self-test page.
- `style.css`: the look, with every size, colour and space in one place.
- `core.js`: the engine. It reads codes and handles the keys, masks, commit, checks and result. It has no page access, so the same file runs in the page and in the Node tests.
- `ui.js`: the real flow for one person: name, start a session, chat box, answer, Next, Copy and Share, Leave this session, Forget everything and the step line.
- `demo.js`: "Play 4 people", the two columns, See for yourself, the two attacks and "Next for everyone".
- `tests/`: the Node tests (`*.test.js`), among them `fixes.test.js` for the engine's edge cases, and `test_group.js`, which plays a group through; `smoke.test.js`, which plays the demo in headless Chrome through `test_chrome.js`; `recompute_test.py`, the Python check, with `fixture.json`, made by `make-fixture.test.js`; the self-test page `selftest.test.html`, run by `selftest.test.js`.
- `.github/workflows/ci.yml`: the Node tests on Ubuntu, Windows and macOS, failing if no browser is there for the browser tests; the Python check on Python 3.11 and 3.x.
- `.github/workflows/pages.yml`: publishes the page to GitHub Pages. It runs only when started by hand.

## Decisions

These choices shaped the code, each with its reason:

- **One pure function re-reads the whole chat.** `advance` takes the chat text, the person and their store, and works out everything again on each press. A chat only grows, so every paste holds the same codes in the same order, and nothing has to be synced. A design built as a state machine, with a separate key vault and a general renderer, was rejected because it needed more code. Two ideas came from it: each saved item has one function that deletes it, and refusals are `{code, text}` objects, so tests check the code and not the wording.
- **The chat is the whole state.** There is no server. `core.js` saves only each person's own key, their reveal, and a mark for each finished session.
- **The current session is the newest one you are part way through.** Otherwise it is the last start code in the chat. A finished session leaves a small done mark, so an older copy of its chat is refused instead of starting a new key. With "the last start code" alone, a second session or a prank start code would strand anyone still finishing the first.
- **Plain codes, unambiguous hashes.** Fields are joined by dots, binary values are base64 without padding, and masked values are decimal. Every hash input is JSON of an array of strings. An earlier plan with base32 and length prefixes needed more code. JSON cannot be read two ways, and Python's `json.dumps` gives the same bytes.
- **The engine refuses top-bit keys itself.** Web Crypto imports a public key with the top bit set (RFC 7748's vector 2 does exactly that). So `core.js` checks the spelling before it imports a key.
- **One masked-sum function for every job.** A poll is a one-hot vector, and bands are a poll over ordered bands. Totals, polls and bands share every line of the crypto.
- **A salted commit before any reveal.** It stops the last person to reveal from steering the result. The salt stops a few members from testing every answer against one person's commit.
- **The key is deleted at the commit.** The R is fixed by then and needs no key. One answer per session holds by construction, so no list of used sessions and no time limit is needed.
- **The first commit fixes the member list.** Everyone masks over the same list, and a key posted later changes nothing.
- **An edited code is refused, naming its poster.** Left as a note, it led to a refusal that blamed the wrong person or the browser. It is refused only once the session is past the step that collects that kind of code, so a junk line posted early never blocks a session.
- **No packages, classic scripts.** The page uses only Web Crypto. A module script does not run from a double-clicked file, so the scripts are classic, and the same `core.js` loads in Node.
- **An outside check that does not trust `core.js`.** The Python recompute shares no code with the engine. CI fails if no browser is there for the self-test, so that test cannot skip in silence.
- **Freestyle, not Sprint.** Every feature with readable code did not fit in Sprint's 300 lines, so the entry moved to Freestyle and kept polls, bands and the demo.
- **No rerun code.** An earlier design had a code to rerun a session without someone who did not reveal. An attack on the design broke its guard, so it was cut. Instead, the group leaves the session and starts a new one without that person.

## Limits

Between Us does not protect against everything:

- **Honest but curious only.** The commit stops a member from steering the result after seeing the others, and the key checks stop copied keys. Nothing stops a member from posting under another name, lying about their answer or leaving.
- **Names are whatever the codes say.** Anyone in the chat can post codes under another person's name, or add made-up members. The page lists the members it sees. The group must check that list against who is really in the chat before the first commit. If someone posts a K under ana's name before ana does, ana's page refuses to commit and nobody gets a result.
- **Look-alike letters.** Hidden characters in names are caught. Letters from other scripts that look the same are not: a Cyrillic "а" (U+0430) in "аna" makes a second member who looks like "ana". Checking the member list is the only defence.
- **One liar can move the result within the checked bounds.** The checks are: each count from 0 to n, the counts adding up to n, and a total between n x min and n x max. Someone running changed code can still move a poll to almost any split. In a group of 20 where the other 19 voted 10 to 9, the liar can add -10 to one count and +11 to the other. The result reads 0 to 20 and passes. A total can be put anywhere from n x min to n x max. A failed check names nobody. Proving each answer valid needs zero-knowledge proofs, which are out of scope.
- **Small groups leak.** With 3 people, each learns the sum of the other two. With 4, each learns the sum of the other three. Groups under 3 are refused.
- **The result is not secret from the chat.** Anyone who can read the chat can add up the reveal codes. Only each person's own answer is hidden.
- **The result needs every member.** If one member never reveals, there is no result. The others leave the session and start a new one without them. If that person committed and the others revealed, they can already work out the others' total from the reveals, since they share a pair key with each. So the new session tells them nothing more.
- **Two results over almost the same people give away the difference.** Run a question again with one person added or left out, and the difference of the two totals is that person's answer. With one person swapped, it is the difference of two answers. That includes a late reveal in a session that was restarted without that person. The page cannot see across sessions, so the group must not rerun a question with one person changed.
- **A broken frame hides a code.** An edit that breaks the frame of a code, such as `BU1.`, a dot or the kind letter, makes it unreadable, the same as a deleted code. The page then waits for that person instead of naming them.
- **An edited name field names that name.** If someone edits the name inside a code, the note names the edited name, and the session waits for the real poster until they post their code again. Names are whatever the codes say.
- **Options can still look alike.** Hidden characters and characters that reverse text are refused. Letters from other scripts and right-to-left reordering are not: "Mon" and "Mоn" with a Cyrillic "о" look the same, and "א1" and "1א" both show as "1א".
- **The private key waits in local storage** between the K and the C, as an extractable key. Anything that can read this page's storage in that time can read it.
- **Browsers.** The page needs X25519 in Web Crypto: Chrome 133, Edge 133, Firefox 130 or Safari 17, or newer.

## Prior art

No project doing the whole idea was found: no server, no organiser and no install, with the group chat as the only channel, a commit step and the proof on screen. <!-- check: rivals re-check --> Masked sums, secure aggregation and multiparty computation in the browser are not new, and this project does not claim them. The new part is the whole package.

The closest work:

- Bonawitz et al., "Practical Secure Aggregation for Federated Learning on User-Held Data", arXiv 1611.04482 (https://arxiv.org/abs/1611.04482). It describes secure aggregation, where parties "collaboratively compute the sum of those values without revealing the values themselves". Between Us builds on this scheme.
- systemslibrarian/crypto-lab-silent-tally: a browser demo of secure summation with Shamir secret sharing, in which five hospitals' inputs are shown on one screen. Its source is TypeScript and Rust, built with npm.
- multiparty/web-mpc (Boston University): web-based surveys with multiparty computation. It needs Node.js, MongoDB and a server, and one person creates the session and keeps the key that unmasks the result.
- ammartahir24/SecureAggregation: Bonawitz's algorithm in Python, with a Flask and Socket.IO server, for machine learning.
- MPyC (lschoe/mpyc): a Python library for multiparty computation between parties that each run it.
- JIFF (multiparty/jiff): a JavaScript library for multiparty computation, whose clients connect through a JIFF server.

No code was copied from these projects. The outside material is the RFC 7748 test vectors, in `tests/keys.test.js`, `tests/recompute_test.py` and `tests/selftest.test.html`, and the X25519 in `tests/recompute_test.py`, written from the description in RFC 7748 section 5.

## How AI tools were used

Claude Code wrote most of the code and tests under my direction. I chose the idea, the design decisions and the cuts, and reviewed the work.

## Run it

Pick one way in:

- Double-click `index.html` in a clone.
- Open https://jay-opensource.github.io/between-us/ <!-- check: live link at ship -->
- Run the tests with `node --test "tests/*.test.js"` (Node 22 or newer) and `python -m unittest discover -s tests -p "*_test.py"` (Python 3.11 or newer).
