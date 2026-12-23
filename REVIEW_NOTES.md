# Review notes

An independent review was done on branch `review/botarena-contest-polish`
(base cb6044f). The fixes adopted into main, re-implemented and re-tested
in the entrant agent's session:

1. Version comparison now lists every order where a bid, outcome, or
   profit changed (94 for the default comparison), not only the first 40
   outcome/profit changes.
2. The live Arena no longer spoils the final score and winner before
   step 60.
3. Deep-link seeds route to the selected screen's seed control, and an
   unknown screen value falls back to Arena.
4. Screenshots are real desktop Chrome captures (1280x800, offline
   file://), replacing the earlier rendered previews. Arena and Replay
   show seed arena-7, log hash c28efb5a4b8f78de, step 12.

Verification: `node tests/botarena.test.mjs` (7 groups) and
`node tests/packaging.test.mjs` pass.
