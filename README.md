# Between Us

A group finds its total, its spread over bands, or the result of a secret vote, and nobody sees anyone else's answer. It is one local web page, and the codes travel through the group chat.

**Status:** being built during the Code Olympics Winter Championship 2026, in the Freestyle discipline. It uses no packages: only the browser's own Web Crypto, and Node's for the tests. Nothing runs yet; this README says how to run it once it does.

## Run the tests

Node 22 or newer, no packages to install:

```
node --test "tests/*.test.js"
```

This also checks the code rules for `core.js` and `ui.js`: lines of 100 characters or less, functions of 20 lines or less, 4 parameters at most, nesting 3 deep at most.
