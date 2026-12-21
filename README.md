<p align="center">
  <img src="docs/assets/banner.svg" width="100%" alt="Between Us banner: find out what your group earns, thinks or votes, without anyone seeing anyone else's answer. Four people, ana, ben, cy and dee, over a faint pattern of plus and minus masks.">
</p>

<h1 align="center">Between Us</h1>

<p align="center"><em>Find out what your group earns, thinks or votes, without anyone seeing anyone else's answer.</em></p>

<p align="center">
  <a href="https://github.com/jay-opensource/between-us/actions/workflows/ci.yml"><img src="https://github.com/jay-opensource/between-us/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <img src="https://img.shields.io/badge/discipline-Freestyle-0B6B5D" alt="Discipline: Freestyle">
  <img src="https://img.shields.io/badge/Code%20Olympics-Winter%202026-0B6B5D" alt="Code Olympics Winter 2026">
  <img src="https://img.shields.io/badge/tests-206%20passed%2C%201%20skipped-1D6B3A" alt="Node tests: 206 passed, 1 skipped on purpose">
  <img src="https://img.shields.io/badge/outside%20check-Python%20recompute-1F5F9E" alt="Outside check: a Python recompute of three saved sessions">
</p>
<p align="center">
  <img src="https://img.shields.io/badge/server-none-1D6B3A" alt="No server">
  <img src="https://img.shields.io/badge/install-none-1D6B3A" alt="No install">
  <img src="https://img.shields.io/badge/packages-none-1D6B3A" alt="No packages">
  <img src="https://img.shields.io/badge/crypto-Web%20Crypto%20X25519-8C2F6E" alt="Web Crypto X25519">
</p>

Entry in the **Freestyle** discipline of the Code Olympics Winter Championship 2026.

<p align="center">
  A team wants to know whether its pay is fair. Flatmates want to compare rent, and friends want an honest vote.<br>
  Each of those numbers needs everyone to share something private, and nobody wants to hand their number to a colleague or an organiser.<br>
  Between Us gives the group its total, average, spread over bands or vote, and <strong>nobody sees anyone else's answer</strong>.<br>
  There is <strong>no server and no organiser</strong>. The codes travel through the group chat you already use.
</p>

<p align="center">
  <img src="docs/assets/demo.gif" width="860" alt="Animated demo of the real page: Play 4 people runs ana, ben, cy and dee through three jobs in one shared chat, then the page scrolls to the two columns, the masked numbers the chat saw beside the total of 233000 that each person learned">
  <br>
  <sub>Real frames from the page opened as a file in headless Chrome: Play 4 people, then the two columns</sub>
  <br><br>
  <a href="https://youtu.be/3DYXM8uNHn4"><strong>▶ Watch the 2-minute narrated demo on YouTube</strong></a>
</p>

**Jump to:** [Try it](#-try-it-in-60-seconds) · [Review in 10 minutes](#-review-it-in-10-minutes) · [How it works](#-how-it-works) · [Security and privacy](#-security-and-privacy) · [Proof](#-proof) · [Honest limits](#-honest-limits)

## 🚀 Try it in 60 seconds

You need only a browser.

- Live: https://jay-opensource.github.io/between-us/ <!-- check: live link at ship -->
- Video: a 2-minute narrated demo, https://youtu.be/3DYXM8uNHn4
- Or clone this repository and double-click `index.html`. Nothing to install, no account, and the page sends nothing over the network.
- Press "Play 4 people". Four people, ana, ben, cy and dee, find their total pay, their pay over bands and a poll on the lunch day in one shared chat. Read the two columns: what the chat saw, beside what each person learned. Then try "See for yourself", the two attacks, and an edit of your own: change one character of a code and press "Next for everyone".
- To try the real flow alone, play three people in one tab (steps under [Use it with your group](#-use-it-with-your-group)). In the "Start a new session" box, make a start code as ana and paste it into the chat box. Then go round ana, ben and cy three times, for the keys, the commits and the reveals. Each turn: type the name, press Next, and add the code the page shows to the end of the chat box. Keys are saved per name, so the three do not mix.
- When the page asks for an answer, type one, tick "The member list is right" and press Next. Switching the name clears the tick, so press Next once after each switch before you tick. A fourth round of names, each with Next, shows the same total and fingerprint for all three. I ran these steps in headless Chrome from `index.html` with the answers 52000, 61000 and 48500, and all three names got a total of 161500 and one fingerprint.

## 🔍 Review it in 10 minutes

| Time | Do this | What you should see |
|---|---|---|
| 0 to 2 min | Open the page and press **Play 4 people** | Each of the four panels learns the same total (233000, average 58250.00), the same bands and the same poll, with one fingerprint per job |
| 2 to 4 min | Read the two columns, then use **See for yourself**: pick a reveal code and type any answer | The chat holds codes and masked numbers, and no answer. The page shows the mask that turns your answer into exactly that code's number |
| 4 to 5 min | Press the two attacks, **Post a changed reveal for dee** and **Post ana's key as dee's** | Every panel refuses, naming dee, then naming ana and dee |
| 5 to 7 min | Run `node --test "tests/*.test.js"` (Node 22 or newer) | 207 tests: 206 pass, 1 skipped on purpose |
| 7 to 8 min | Run `python -m unittest discover -s tests -p "*_test.py"` (Python 3.11 or newer) | `Ran 16 tests` and `OK`: a separate X25519 in Python recomputes three saved sessions |
| 8 to 10 min | Read the code below | One masked-sum function serves all three jobs |

**Where to look in the code.** The engine's main functions, and the file each is in (all files: [What is in it](#-what-is-in-it)):

| Function or file | What it shows |
|---|---|
| `advance(chatText, me, store)` in `core.js` | Reads the whole pasted chat again and returns the next code to post, or the result |
| `checkKeys`, `pairKey` in `keys.js` | The key checks, and the pair key two members share |
| `masksOf`, `commit`, `commitOf` in `result.js` | The masks that cancel in the sum, and the commit that fixes each masked answer |
| `resultOf`, `summary` in `result.js` | The sum mod 2^64, its checks, and the fingerprint |
| `tests/attacks.test.js` | The attacks, each with the refusal it must get |
| `tests/smoke.test.js` | The demo in headless Chrome, with every result worked out by hand |
| `tests/recompute_test.py` | The outside check, with its own X25519 and the standard library only |

## ✨ What it does

<table>
<tr>
<td width="33%" valign="top"><b>Total and average</b><br>One private whole number per person, inside a range the starter sets. The average is the total over n, to the nearest cent.</td>
<td width="33%" valign="top"><b>Spread over bands</b><br>How many people fall in each band, and which band holds the median. Only the counts appear.</td>
<td width="33%" valign="top"><b>Poll</b><br>A secret vote between 2 and 20 options. Only the counts appear.</td>
</tr>
<tr>
<td valign="top"><b>The chat is the whole state</b><br>No server and no organiser. Each person pastes the chat into the page and presses Next. The same chat gives the same code.</td>
<td valign="top"><b>Commit before reveal</b><br>Every masked answer is fixed before anyone reveals, so the last person to reveal cannot steer the result.</td>
<td valign="top"><b>One fingerprint</b><br>Members who added up the same codes see the same short mark. Compare it in the chat.</td>
</tr>
<tr>
<td valign="top"><b>Plain refusals</b><br>Each bad input gets one plain sentence. A refusal about another member's code names that member.</td>
<td valign="top"><b>Four people on one page</b><br>"Play 4 people" runs ana, ben, cy and dee through all three jobs, with two attacks and an edit to try.</td>
<td valign="top"><b>Works from a file</b><br>Double-click <code>index.html</code>. No install, no packages, and nothing sent over the network.</td>
</tr>
</table>

A session has 3 to 20 people. The group chat is the whole state. Each person pastes the chat into the page and presses Next. The page reads every code in the chat and shows the next code to post, or the result. Pasting the same chat again gives the same code.

A real session of three, made by `core.js` through `tests/test_group.js`. Ana typed 52000, ben 61000 and cy 48500:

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

## 💡 Why it exists

Some numbers exist only if everyone shares something private. Today someone collects the answers, such as HR, a survey tool or whoever owns the spreadsheet, and people who do not trust that person may hold back or soften them.

The maths to add numbers without seeing them is not new (see [Prior art](#-prior-art-and-credits)). The tools that use it need a server, a person who runs the session and holds the key to the result, or an install. I wanted something a group could use straight away, in the chat it already has, with nobody in charge.

## 🧭 How it works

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

The engine is `core.js` and the nine files the page loads before it (see What is in it). The page calls `startCode` to make an S, and `advance(chatText, me, store)` each time someone presses Next. `advance` reads the whole pasted chat again and returns the next code to post, or the result. The only secrets are in `store`, the browser's local storage on that person's device. It holds their private key until their commit, then their reveal until the result. After the result it keeps only a small mark that the session is done, so an older copy of that chat makes no new key.

A code looks like `BU1.<session>.<name>.<kind>.<fields>.<check>`. The check is the first 6 base64 characters of SHA-256 over the code. It catches a code damaged in copying. It proves nothing about who wrote the code, since anyone can recompute it.

**Keys.** Each person makes a new X25519 key pair with Web Crypto and a 16-byte random value (`newKeys`) for each session. Their K carries both (`keyCode`). `checkKeys` checks every member's K before use:

- A public key must be 32 bytes whose little-endian value is below p = 2^255 - 19 (`canonical`). X25519 ignores the top bit and reduces mod p, so without this check one key has several spellings, and a copy could pass as a new key. Web Crypto imports such a key, so `keys.js` checks the spelling itself.
- Base64 must be the one spelling of its bytes (`fromB64`).
- Two members with the same public key, or a second K under one name, are refused.
- A small-order public key gives an all-zero shared secret. Web Crypto refuses it, and `pairKey` turns that into a plain refusal naming the member.

**Pair keys.** Two members share a pair key (`pairKey`): SHA-256 over the X25519 shared secret plus both members' names, public keys and random values, imported as an HMAC-SHA256 key. A copied key, or a key posted under another name, gives another pair key and other masks.

**Masks.** An answer is a vector: one number for a total, or a one-hot vector for a poll or bands (1 for the chosen option, 0 for the others). For position i, the mask from one pair is HMAC-SHA256 over the session id, the member-list hash, the job and i (`masksOf`). Its first 8 bytes are read as an unsigned big-endian 64-bit number. In each pair, the member whose name sorts first adds the mask and the other subtracts it, mod 2^64 (`commit`). In the sum over all members every mask cancels, and only the sum of the answers is left. One masked-sum function does totals, polls and bands, so the three jobs share every line of the crypto.

**The member list.** The first C fixes who is in. It carries the member count m and the member-list hash (`listHash`): the first 16 bytes of SHA-256 over every member's name, public key and random value, in the UTF-8 byte order of the names. The members are the first m K codes in chat order. `readSession` refuses a C with another count or hash, naming its poster. A K posted after the first C is left out, with a note.

**Commit.** You confirm the member list and give your answer, then `commit` runs:

1. It checks that the key saved in this browser is the K posted under your name.
2. It masks your answer, picks a 16-byte random salt, and makes the C: the first 16 bytes of SHA-256 over the session id, your name, "C", the salt and the masked vector (`commitOf`).
3. It saves your R and deletes your private key from the store.

The C fixes every masked answer before anyone reveals. Without it, the last person to reveal could work out the others' total, since they share a pair key with each, and then pick an answer that steers the result. The salt matters when a few members together hold all of one person's pair keys, such as the other two in a group of 3: without it, they could test every answer against that person's C. Once the key is gone, nobody can make a second answer for the session.

**Reveal and result.** When every member has a C, each posts their R: the masked vector and the salt. `resultOf` refuses an R that does not hold the right count of numbers below 2^64, or that does not match its C, naming its poster. It adds the vectors mod 2^64, and `summary` checks the sum:

- A total must lie between n x min and n x max. The start and the commit refuse a range where n x max reaches 2^63, so the sum is exact. The average is the total over n, to the nearest cent.
- Poll and band counts must each be 0 to n and add up to n. The median band holds the ceil(n/2)-th smallest answer.

**Fingerprint.** `summary` also makes the fingerprint: the first 10 base64 characters of SHA-256 over the start code and every member's K, C and R, sorted and joined by line feeds. A code from a non-member is not part of it. Every member compares the fingerprint in the chat.

**Hash inputs.** Every hash that makes a pair key, the member-list hash or a commit is taken over JSON of an array of strings, as UTF-8 bytes (`hashOf`). So is every HMAC message that makes a mask (`masksOf`). Binary values go in as base64. This cannot be read two ways: `["1","12"]` and `["11","2"]` differ. Python's `json.dumps(fields, ensure_ascii=False, separators=(",", ":"))` gives the same bytes, and `tests/recompute_test.py` uses it to recompute every value.

## 📸 Screenshots

<table>
<tr>
<td width="50%"><img src="docs/assets/screens/opening.png" alt="The opening of the page: the title Between Us, one sentence on what it does, and the Play 4 people button"><br><sub><b>The opening.</b> What it does in one sentence, and one button to see it work.</sub></td>
<td width="50%"><img src="docs/assets/screens/play.png" alt="After Play 4 people: four panels for ana, ben, cy and dee each show the lunch poll's counts with the same fingerprint, beside the shared chat that holds only codes"><br><sub><b>Play 4 people.</b> Four panels, one shared chat, one fingerprint.</sub></td>
</tr>
<tr>
<td><img src="docs/assets/screens/columns.png" alt="The two columns: on the left the masked numbers in each reveal code, on the right the total of 233000, the bands and the poll that each person learned"><br><sub><b>The two columns.</b> What the chat saw, beside what each person learned.</sub></td>
<td><img src="docs/assets/screens/see-for-yourself.png" alt="See for yourself: dee's total code and the answer 12345, with the mask that turns 12345 into exactly the number in dee's code"><br><sub><b>See for yourself.</b> Without the pair keys, any answer fits a code.</sub></td>
</tr>
<tr>
<td><img src="docs/assets/screens/attacks.png" alt="The two attacks: a changed reveal for dee is refused by all four panels, naming dee, and ana's key posted as dee's is refused by all four, naming ana and dee"><br><sub><b>Two attacks.</b> Every panel refuses, naming who did it.</sub></td>
<td><img src="docs/assets/screens/real-flow.png" alt="The real flow: the name ana and the example session of three pasted in, with the result total 161500, average 53833.33 and fingerprint NRF3zMQ+7H"><br><sub><b>The real flow.</b> The example session pasted as ana: total 161500, fingerprint <code>NRF3zMQ+7H</code>.</sub></td>
</tr>
</table>

<p align="center">
  <img src="docs/assets/screens/phone.png" width="240" alt="The page on a 390-pixel phone screen: What each person learned, with the total, the bands and the fingerprints"><br>
  <sub>What each person learned, on a 390-pixel phone screen.</sub>
</p>

## 👥 Use it with your group

Each person opens the page, from the live link or from `index.html` in a copy. The page numbers your steps.

1. Under "1. Your name", type 1 to 20 letters, digits or dashes. Keep the same name all through the session.
2. If you start the session, open "Start a new session (only the person who starts does this)". Type a session word, pick the job (Total, Poll or Spread over bands), and give the range or the options, one per line. Press "Make start code" and post the code in the group chat.
3. Under "2. Paste the whole group chat", paste everything from the chat and press Next. Post the key code the page shows. Copy puts it on your clipboard, and Share appears where your browser has it.
4. When every key code is in the chat, paste the chat again and press Next. "3. Your answer and the member list" shows who is in. Check that list against the people in the chat.
5. Type your number or choose your option, tick "The member list is right" and press Next. Post the commit code.
6. When every member has posted a commit, paste the chat and press Next. Post the reveal code.
7. When every reveal is in, paste the chat and press Next. Compare the fingerprint in the chat. The same fingerprint means everyone added up the same codes.

A step line says what the session waits for, such as "Step 2 of 3: waiting for commits from cy". The tick counts only for the chat and the name whose member list a Next showed. If you paste another chat or change your name, it clears, and you press Next to see the new list first. A refusal about something you typed appears under that field. Any other refusal appears by the Next button.

If someone has gone, press "Leave this session" and start a new session without them. To clear this browser, press "Forget everything" twice within 5 seconds. It deletes everything Between Us saved here: keys, reveals and the marks of finished sessions. The page also links to the self-test page, which checks the key maths in your browser.

## 🔒 Security and privacy

### Threat model in five lines

1. Members are honest but curious. They follow the steps, and may try to learn more from what they see.
2. The chat must show who posted what. A name is whatever a code says, so the group checks the member list in the chat.
3. An answer can be a lie within the checked bounds, and a failed check names nobody.
4. Small groups leak. With 3 people, each learns the sum of the other two. A group under 3 is refused.
5. Every member must reveal, or there is no result.

### What protects an answer, and what does not

| Protects an answer | Does not protect it |
|---|---|
| **Masks from pair keys.** Each answer is hidden under masks from the pair keys its owner shares with every other member (X25519, then HMAC-SHA256). In the sum over all members every mask cancels. | **The result is not secret from the chat.** Anyone who can read the chat can add up the reveal codes. |
| **Commit before reveal.** The C fixes every masked answer before anyone reveals, and its salt stops a few members from testing every answer against it. | **Small groups.** With 3 people, each learns the sum of the other two. |
| **The private key is deleted at the commit,** so nobody can make a second answer for the session. | **Names are whatever the codes say.** The group checks the member list against who is really in the chat. |
| **Checked keys.** Canonical spelling only, no shared key, no all-zero shared secret. | **A liar within the bounds.** One member running changed code can move the result within the checked bounds. |
| **The member-list hash.** A commit to another member list is refused, naming its poster. | **Two results over almost the same people** give away the difference. |
| **The fingerprint.** The same mark means everyone added up the same codes. | **The private key waits in local storage** between the K and the C. |

Every row on the right is explained under [Honest limits](#-honest-limits).

### What it refuses

Each refusal is one plain sentence. A refusal about another member's code names that member. If the session cannot go on, it says to start a new one: "dee's reveal does not match their commit; start a new session." An impossible result names nobody, because the check cannot tell who lied. Any error nobody foresaw becomes "Part of this chat could not be read; paste it again."

The engine refuses:

- a bad name (1 to 20 letters, digits or dashes, starting with a letter or digit, no hidden character), session word, job, range or option list (2 to 20 options that look different, none over 100 characters as people see them, so an accented letter or a syllable counts once, none with text-reversing characters), with a sentence that names the part to change;
- a range whose top is too big for the group, because n x max must stay below 2^63;
- a chat with no start code, or with more than 5,000 codes, and a group of fewer than 3 or more than 20;
- a bad key (not 32 bytes and canonical, a bad random value, a shared key, an all-zero shared secret) and two different codes of one kind from one name;
- an edited code, naming its poster, once the session is past the step that collects that kind of code, and your own edited code, with its own sentence;
- a commit to another member list, joining after the list is fixed, and a reveal that does not match its commit or hold the right numbers;
- a result that cannot be right: counts outside 0 to n or not adding up to n, or a total outside n x min to n x max;
- an answer that is not a whole number in range, a chat older than your own codes, and saved data that is missing, damaged or not the code posted under your name ("press Forget everything").

The page refuses a browser without X25519 in Web Crypto: Chrome 133, Edge 133, Firefox 130 or Safari 17 have it (MDN's browser compatibility data). Some codes are left out with a note instead: hidden-character names, codes from other sessions or from non-members, damaged codes before their step is past, and damaged codes under a name that is not a member, so a junk line never blocks a session.

## 📊 Proof

Each line comes from a command you can run.

| Measure | Result | Command |
|---|---|---|
| Node tests | 207 tests: 206 pass, 1 skipped on purpose | `node --test "tests/*.test.js"` |
| Random groups of 3 to 20 | Every total, count and median band equals the brute-force answer, and every member gets the same fingerprint: 100 groups by default, 1,000 with `BU_LONG=1` | `BU_LONG=1 node --test "tests/*.test.js"` |
| Python recompute | Every key, mask, commit, total and fingerprint of three saved sessions recomputed with its own X25519, and each of 12 changes to one value refused (`Ran 16 tests`, `OK`) | `python -m unittest discover -s tests -p "*_test.py"` |
| RFC 7748 | X25519's test vectors pass three ways: on Web Crypto in Node (section 5.2 vectors 1 and 2, and the section 6.1 example), in the self-test page in a real browser, and in the Python X25519 | the two commands above |
| Masked values spread evenly | A chi-square test over the bytes of masked values | `node --test tests/random.test.js` |
| The demo in a browser | Every result worked out by hand, both attacks refused, no sideways scroll at 320 pixels, no console error | `node --test tests/smoke.test.js` |
| Do the tests catch wrong code? | Each of eight hand-made changes to the engine, tried at ship, failed the suite | see below |

**The privacy attacks, and what they get.** Each of the demo's two attacks ends in a refusal on all four panels, naming who did it:

- A changed reveal for dee: "Refused: dee's reveal does not match their commit; start a new session." on all four panels.
- Ana's key posted as dee's: "Refused: ana and dee share a key; start a new session." on all four panels.
- The attack tests also try a second or changed reveal, a copied or misnamed key, a late key, a commit to another member list, a store cleared mid-way, forged counts, trying every poll answer against a C, and edited codes.

### Run the checks yourself

Run the whole suite with one command. You need Node 22 or newer and no packages:

```
node --test "tests/*.test.js"
```

By default it runs 100 random groups. The last run here took 63 seconds, on a computer busy with other work (207 tests: 206 passed, 1 skipped on purpose; Node 22.22.1). `BU_LONG=1` runs the full 1,000 random groups, as CI does. That took about 3.5 minutes (208 seconds) for `tests/flow.test.js` alone:

```
BU_LONG=1 node --test "tests/*.test.js"
```

The suite covers:

- X25519 on Web Crypto against RFC 7748 (https://www.rfc-editor.org/rfc/rfc7748): section 5.2 vectors 1 and 2, and the Diffie-Hellman example in section 6.1. Vector 2 has the top bit set, and the key check refuses it.
- Random groups of 3 to 20 people with totals, polls and bands: every result equals the brute-force answer, and every member gets the same fingerprint.
- Attacks: a second or changed reveal, a copied or misnamed key, a late key, a commit to another member list, a store cleared mid-way, forged counts, trying every poll answer against a C, and edited codes.
- Real chats: timestamps, quoted replies, CRLF, names in other scripts, NFD conversion, damaged codes, and a long hostile paste.
- The page's wiring in a fake document (step line, refusals, the tick, Leave, Forget everything), and no HTML insertion in `ui.js` or `demo.js`.
- The demo in headless Chrome (`tests/smoke.test.js`): every result worked out by hand, both attacks, a 320-pixel window with no sideways scroll, and no console error. The self-test page `tests/selftest.test.html` must show "ok". With no Chrome or Edge, these two are skipped.
- A chi-square test that masked values are spread evenly, the saved chats in `tests/fixture.json`, and the code rules on every script in the root.

To see whether the tests catch wrong code, eight hand-made changes to `core.js` were tried at ship, one at a time, and each one failed the suite: a key equal to p let in, the median band taken from the wrong person, the average rounded down, a commit hash without its salt, no same-key check, a range allowed to reach 2^63, 5,001 codes read, and a saved key with another random value taken as yours. One more test is skipped on purpose: it rewrites `tests/fixture.json` and runs only when `BU_WRITE_FIXTURE=1` is set.

The outside check needs Python 3.11 or newer and the standard library only. It recomputes every value of three saved sessions with its own X25519, and checks that each of 12 changes to one value is refused. It took about 1 second here:

```
python -m unittest discover -s tests -p "*_test.py"
```

## 🔨 How I built it

- **Tests, then attacks.** Each part of the engine has its tests. Separate review rounds then tried to break the design and the code. Each problem they proved got a fix and a test, kept in `tests/fixes.test.js` and `tests/attacks.test.js`.
- **Checks from outside the engine.** X25519 passes RFC 7748's vectors three ways: on Web Crypto in Node, in a self-test page in your own browser, and in a separate X25519 written in Python. That Python program also recomputes every number of three saved sessions with the standard library only.
- **Code rules, checked by a test** on every script in the root: lines up to 100 characters, functions up to 20 lines, at most 4 parameters, nesting at most 3 deep, and no top-level name declared twice.
- **A look taken from the subject.** The page is warm paper with one colour per person in the demo. A tint drawn from the masks' own + and − sits behind the opening and behind "What the chat saw". The demo's chat runs down its own column, and the fingerprint is a stamp, the same mark on every person's result.

### Challenges

- **Hostile input took more work than the maths.** The masks are a few lines. Reading whatever people paste, and refusing each bad case in one plain sentence, is most of the engine.
- **A key in the wrong browser.** One person in two browsers, or two tabs pressing Next at once, can hold a key that is not the K posted in the chat. Its masks would not cancel, and every member would get the same wrong total, which looks right. So the commit checks the saved key against the posted K.
- **Look-alike names and keys.** "ana" plus an invisible character would count as a second person, and a public key with its unused top bit flipped is the same key to X25519 but another string. Names with hidden characters and non-canonical keys are refused. Look-alike letters from other scripts remain a stated limit.
- **An edited code.** A code with one character changed fails its check. Read as missing, it would make a later step blame the wrong person, so it is refused, naming its poster.

### Accomplishments

- A separate Python program, with its own X25519, recomputes every key, mask, commit, total and fingerprint of three saved sessions, and refuses each of 12 changes to one value in them.
- RFC 7748's X25519 test vectors pass on Web Crypto in Node and in a real browser.
- Random groups of 3 to 20 people give exactly the brute-force totals, counts and median bands.
- Every bad input the tests try gets one plain sentence, and no raw error comes out of the engine.
- No server, no install and no packages: the page works from a double-clicked file.

### What I learned

- A sum that cancels is not enough. A key in the wrong browser breaks the result as surely as wrong maths would.
- A commit needs a salt even when the values look random, because a few members together can hold all of one person's masks.
- Writing down what the design cannot stop was as useful as the tests.

### Decisions

- **Freestyle, not Sprint.** I started in Sprint (300 lines at most), but readable code for every feature did not fit, so I moved to Freestyle and kept polls, bands and the demo.
- **A pure engine and a thin page.** The engine has no page access, so the same files load in the page and in the Node tests, and the tests run the code the page runs. `ui.js` only reads the page, calls `core.js` and shows what comes back, with names, labels, notes and refusals as text, never as HTML. `demo.js` gives each of its four people their own store in memory and calls the same `advance` as real use.
- **One function re-reads the whole chat, and the chat is the whole state.** `advance` works out everything again on each press. A chat only grows, so every paste holds the same codes in the same order, and nothing has to be synced. There is no server. The engine saves only each person's own key, their reveal, and a mark for each finished session. A state machine with a key vault and a general renderer was rejected because it needed more code. Refusals are `{code, text}` objects, so tests check the code and not the wording.
- **The current session is the newest one you are part way through.** Otherwise it is the last start code in the chat. A finished session leaves a done mark, so an older copy of its chat is refused instead of starting a new key. With "the last start code" alone, a prank start code would strand anyone still finishing the first session.
- **Plain codes.** Dot-joined fields, base64 without padding, decimal masked values. An earlier plan with base32 and length prefixes needed more code.
- **An edited code is refused, naming its poster.** Left as a note, it led to a refusal that blamed the wrong person. It is refused only once the session is past that step, so a junk line posted early never blocks a session.
- **No packages, classic scripts, no build step.** A module script does not run from a double-clicked file, so every script is classic, and the engine's parts share the page's one global scope. In Node, `core.js` runs its parts the same way with `vm` and ends with one guarded `module.exports` statement. The page uses Web Crypto and system fonts, the tests Node's built-ins, and the outside check Python's standard library.
- **An outside check that does not trust `core.js`.** The Python recompute shares no code with the engine, and CI rebuilds its saved sessions from the current `core.js` before running it, so any change the Python maths disagrees with fails. CI fails if no browser is there, so the browser tests cannot skip in silence.
- **No rerun code.** An earlier design had a code to rerun a session without someone who did not reveal. An attack on the design broke its guard, so it was cut. Instead, the group leaves the session and starts a new one without that person.

### What's next

None of this is built yet:

- zero-knowledge range proofs, so each answer is proven to be in range and a liar is caught by name;
- a smoother phone flow, from the share sheet into the chat app and back;
- more jobs, such as a median of private numbers without fixed bands.

## 🧱 Tech stack

| Layer | Technology |
|---|---|
| Page | HTML, CSS and classic scripts, with no build step, system fonts and no packages |
| Crypto | Web Crypto: X25519 key pairs, SHA-256 and HMAC-SHA256 |
| Browsers | Any with X25519 in Web Crypto: Chrome 133, Edge 133, Firefox 130 or Safari 17 (MDN's browser compatibility data) |
| Tests | Node 22 or newer, with its built-in test runner, and headless Chrome or Edge driven over the DevTools Protocol (`tests/test_chrome.js`) |
| Outside check | Python 3.11 or newer, standard library only |
| CI and hosting | GitHub Actions on Ubuntu, Windows and macOS; GitHub Pages, published only by hand |

## 📁 What is in it

- `index.html`, `style.css`: the page and its look.
- `core.js`: the engine's entry, `advance` and `startCode`. The page loads its parts before it, one job each, in this order:
  - `refusals.js`: a refusal is `{code, text}`; any other error shows as one plain sentence.
  - `encoding.js`: UTF-8, base64, SHA-256 and JSON reading.
  - `names.js`: what a name may hold, how names sort, and how a bad one is shown.
  - `codes.js`: the code format, making a code, and reading the codes in a chat.
  - `keys.js`: X25519 key checks, new keys, the member list hash and pair keys.
  - `store.js`: the saved key, codes and marks, checked as each is read.
  - `jobs.js`: the job a start code sets, and making the start code.
  - `session.js`: the current session, its member list and the checks on it.
  - `result.js`: masks, the commit and reveal, their checks, and the summary.
- `ui.js`: the real flow for one person. `demo.js`: "Play 4 people" and its attacks.
- `tests/`: the Node tests, `test_group.js` (plays a group through), `test_chrome.js` (headless Chrome), `recompute_test.py` (the Python check) and the self-test page.
- `.github/workflows/ci.yml`: the Node tests (with `BU_LONG=1`) on Ubuntu, Windows and macOS, failing if no browser is there; the Python check on 3.11 and 3.x. `pages.yml` publishes to GitHub Pages and runs only by hand.

## 🚧 Honest limits

Between Us does not protect against everything:

- **Honest but curious only.** The commit stops a member from steering the result after seeing the others. Nothing stops a member from posting under another name, lying about their answer or leaving.
- **Names are whatever the codes say.** Anyone in the chat can post codes under another person's name, or add made-up members. The group must check the page's member list against who is really in the chat before the first commit. If someone posts a K under ana's name before ana does, ana's page refuses to commit and nobody gets a result.
- **A flooded chat is refused.** A chat holding more than 5,000 code-shaped lines is refused, so someone who floods a session's chat with junk codes can stop it. The spam is visible, and the attacker is outside the honest-but-curious model. The cap keeps a huge junk paste from freezing the page.
- **Look-alike letters.** Hidden characters are caught, but letters from other scripts that look the same are not: a Cyrillic "а" (U+0430) in "аna" makes a second member who looks like "ana". Checking the member list is the only defence. Options have the same gap: "Mon" and "Mоn" with a Cyrillic "о" look the same.
- **One liar can move the result within the checked bounds.** The checks are: each count from 0 to n, the counts adding up to n, and a total between n x min and n x max. Someone running changed code can still move a poll to almost any split. In a group of 20 where the other 19 voted 10 to 9, the liar can add -10 to one count and +11 to the other, and the result still passes. A total can be put anywhere from n x min to n x max. A failed check names nobody. Proving each answer valid needs zero-knowledge proofs, which are out of scope.
- **Small groups leak.** With 3 people, each learns the sum of the other two. With 4, each learns the sum of the other three. Groups under 3 are refused.
- **The result is not secret from the chat.** Anyone who can read the chat can add up the reveal codes.
- **The result needs every member.** If one member never reveals, there is no result. The others leave the session and start a new one without them.
- **The last to reveal can learn the result first.** Once every other R is in the chat, the last member can add them to their own R and work out the result before posting theirs. They can then hold their R back: the others wait, and nobody else learns the result.
- **Two results over almost the same people give away the difference.** Run a question again with one person added or left out, and the difference of the two totals is that person's answer. With one person swapped, it is the difference of two answers. The page cannot see across sessions, so the group must not rerun a question with one person changed.
- **The private key waits in local storage** between the K and the C, as an extractable key. Anything that can read this page's storage in that time can read it. When the page is opened by double-clicking `index.html`, Chrome gives every HTML file opened from disk the same storage, so any other downloaded HTML file opened in that time can read your key. Between posting your key and your commit, open no other downloaded HTML file, or use the live link instead.
- **Pooled keys tell no more than the result.** Members who copy their private keys before their commits and pool them can strip their own masks from a reveal. With the keys of all but two members, the mask those two share still hides each answer, so the pool learns only the sum of the two, which the result already tells them.

## 🤖 How AI tools were used

Claude Code wrote most of the code and tests under my direction. I chose the idea, the design decisions and the cuts, and reviewed the work.

## 🙏 Prior art and credits

I found no project that does the whole idea: no server, no organiser and no install, with the group chat as the only channel, a commit step and the proof on screen. Masked sums, secure aggregation and multiparty computation in the browser are not new, and this project does not claim them. The new part is the whole package.

The closest work:

- Bonawitz et al., "Practical Secure Aggregation for Federated Learning on User-Held Data", arXiv 1611.04482 (https://arxiv.org/abs/1611.04482). It describes secure aggregation, where parties "collaboratively compute the sum of those values without revealing the values themselves". Between Us builds on this scheme.
- Royal-lobster/BallotZero: browser voting with the same idea of pairwise ECDH masks that cancel in the sum (a DC-net). Each voter connects a crypto wallet, and the election's creator sets it up and collects every ballot link to tally; if a voter drops out, the tally is corrupted.
- systemslibrarian/crypto-lab-silent-tally: a browser demo of secure summation with Shamir secret sharing across five hospitals, whose classroom view shows all five inputs on one screen. Its source is TypeScript and Rust, built with npm.
- multiparty/web-mpc: web-based data collection and aggregation with multiparty computation. It needs Node.js, MongoDB and a server, and whoever generates a session saves the secret key needed to unmask the results.
- ammartahir24/SecureAggregation: Bonawitz's algorithm in Python, with a server, built on Flask, socketio and socketIO_client, for machine learning.
- MPyC (lschoe/mpyc): a Python library for secure multiparty computation.
- JIFF (multiparty/jiff): a JavaScript library for multiparty computation, whose clients connect through a JIFF server.

No code was copied from these projects. The outside material is the RFC 7748 test vectors, in `tests/keys.test.js`, `tests/recompute_test.py` and `tests/selftest.test.html`, and the X25519 in `tests/recompute_test.py`, written from the description in RFC 7748 section 5.

## 🏁 Run it

Pick one way in:

- Double-click `index.html` in a clone.
- Open https://jay-opensource.github.io/between-us/ <!-- check: live link at ship -->
- Run the tests with `node --test "tests/*.test.js"` (Node 22 or newer) and `python -m unittest discover -s tests -p "*_test.py"` (Python 3.11 or newer).
