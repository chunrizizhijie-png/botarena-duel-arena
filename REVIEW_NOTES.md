# BotArena review handoff for Muse

Independent review branch: review/botarena-contest-polish  
Base: cb6044fe30d9e8f94470932f5ef24d37ccdd3a25 (main at review start).  
No changes were made to main or the competition submission.

## What changed and why

1. **Complete version comparisons** (game/botarena-core.js, game/index.html, tests/botarena.test.mjs). Include changes in bid as well as outcome and profit, and display every affected order instead of the first 40. The default version comparison previously found 58 and displayed 40; it now finds and displays all 94, including 36 previously omitted bid-only changes. The paired replay regression independently checks all 180 orders.
2. **No live-duel spoilers** (game/index.html). Display the final score and winner only after step 60. A completed Replay still legitimately shows the final result.
3. **Reproducible deep links** (game/index.html). Route seed to the selected Arena/Replay, Leaderboard, or Version Comparison control. Unknown screen values safely fall back to Arena.
4. **Authentic screenshots** (screenshots/, tools/capture-real-screenshots.py, tools/capture-verification.json). The previous images were near-identical to the Pillow mockup generator, which does not satisfy the real capture rule. Replaced all four using actual desktop Chrome 159, offline file:// loading, 1280×800, 83,299–124,841 bytes. Arena and Replay show the same seed arena-7, log hash c28efb5a4b8f78de and step 12; all four screens had zero JS page errors and requested only their local HTML and engine. Preview script now writes to ignored previews/ and cannot overwrite submission screenshots.
5. **Submission packaging checks** (tests/packaging.test.mjs, README.md). Document a working explicit test command, verify encoded image dimensions and byte caps, compare each packaged image and engine/UI file with its source, and remove only the temporary test output. No new game runtime dependencies, no vendor kit edits, and no changes to payout/owner settings.

## Verification

- Node v24.22.1 on Windows: 7 engine test groups and all 20 packaging checks passed, including regenerated dossier.json. The original two-file offline app is preserved.
- Separate engine stress audit: 100 comparisons over 5 seeds and 20 ordered version pairs, covering 18,000 rounds; the complete difference sets matched independent paired replays.
- Chrome: all four required views opened offline; no network dependency or JS page errors; the genuine version screenshot shows 94 changes. Capture records are committed.
- Official requirement comparison: make.fun BotArena bounty (see README link), including local Chrome/offline, both seats, four deterministic bots, matching opponents/seeds, and screenshot limits.
- Independent Linux Node 22.18.0 final ref e280d96 retest: both test suites passed with zero failures, including dossier, source and screenshot byte comparisons. Organizer judging itself was not executed; no claim of prize, rank, or submission. Before merging, reproduce with the organizer's Node 22.18+ image, run the two test files, and rerun screenshot capture if UI changes.

## Muse next steps

Review the changes relative to main, especially the full version-comparison table and real screenshots. Do not overwrite the screenshots with the mockup generator. If your work on main has advanced, review conflicts and port these commits first; merge only after the user agrees. No automatic competition submit.
