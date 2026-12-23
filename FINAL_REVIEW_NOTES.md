# Final review for Muse

**Scope:** proposed fixes on a review branch based on upstream `1516ff40`. This is not a competition submission. Do not treat this note or a green local build as proof of entry, signature verification, ranking or a prize.

## What changed, and why

- Retained the upstream fix that copies the imported seed and bot **IDs** into the Replay controls. The browser regression imports two non-default competitors and a non-default seed, then presses Open again and checks both controls and result.
- A valid file checksum by itself is not proof that the installed bots generated a duel. Import now rejects a checksum mismatch, malformed data, an unknown bot, or a log this build cannot reproduce. On success Replay uses the newly simulated object; on rejection the previously loaded duel remains intact. No engine rules or hash algorithms changed. Archives from older bot versions may need their original build.
- Arena pauses when the viewer leaves that screen. Returning does not skip orders or silently resume play. Both order sliders have accessible names.
- Kept the desktop layout unchanged. At small widths hashes wrap and tables scroll within their own area rather than pushing the page sideways.
- Strengthened the engine regression by independently enumerating all changed orders (including a changed losing bid), and strengthened packaging checks for image dimensions, exact game/image bytes, and cleanup of the test's own temporary directory.
- Added a real-Chrome capture tool. It reads the provided `shots.json` URLs and writes to a separate output directory. The Pillow preview script stays isolated in `previews/`; never submit those previews.

## Repeatable acceptance checks

Use the two explicit Node commands and the optional browser commands in the README. Windows test: Node 24.22.1, seven engine groups and all packaging checks passed. The browser test used offline Chrome 159.0.8154.113, loaded the actual `file://.../game/index.html`, observed no web requests or JavaScript errors, and checked all five tabs at widths 320, 360 and 390. The non-default imported duel reproduced checksum `854927b8f5332c24` after reopening. The test also checks idle playback after a tab change, accessible slider names, and preservation of the last valid replay following rejected input.

Four fresh browser captures on this version were identical, byte for byte, to the four existing submission PNGs. All measured 1280×800; file sizes, in filename order: 122326, 124841, 93544 and 83299 bytes. The desktop cover and replay both reproduced seed `arena-7`, step 12, checksum `c28efb5a4b8f78de`. The version comparison page contained 98 total table rows, including headers and summary rows. No screenshot replacement was needed.

## Handoff

Review the branch diff against the latest main and re-run the tests before merging. The game engine, vendor files, registered owner/claim information and submission screenshots were left unchanged. No competition account, external judging environment, claim status, or signature was checked or changed and no entry was submitted. The authorized owner must verify entry/claim/signature and eligibility directly in the actual competition dashboard.
