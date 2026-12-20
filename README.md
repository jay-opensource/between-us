# Between Us

A group finds its total, its spread over bands, or the result of a secret vote, and nobody sees anyone else's answer. It is one local web page, and the codes travel through the group chat.

**Status:** being built during the Code Olympics Winter Championship 2026, in the Sprint lane (300 counted lines at most, standard library only). Nothing runs yet; this README says how to run it once it does.

## Run the tests

Node 22 or newer, no packages to install:

```
node --test "tests/*.test.js"
```

This also checks the code rules for `core.js` and `ui.js`: lines of 100 characters or less, functions of 20 lines or less, 4 parameters at most, nesting 3 deep at most.

## Count the lines

Download the official counter from https://codeolympics.com/winter-2026/sprint_count.py into this folder and run it:

```
python sprint_count.py
```

`.gitignore` keeps the downloaded file out of git. The limit is 300 counted lines.
