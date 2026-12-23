# BotArena — Sealed-Bid Delivery Orders

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/chunrizizhijie-png/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/chunrizizhijie-png/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A replayable duel arena for autonomous bots. Two bots compete for delivery
orders under sealed bids; every duel is deterministic from its seed, so any
result can be replayed and verified order by order.

## How to open

No build step, no server, no network. Open **`game/index.html`** in desktop
Chrome directly from local disk (double-click it, or `File > Open`). The app
is two static files: `game/index.html` (UI) and `game/botarena-core.js`
(engine + bots).

Screenshot-friendly deep links (same file, query parameters):

- `game/index.html?screen=arena&seed=arena-7&step=12` — live duel mid-play
- `game/index.html?screen=replay&seed=arena-7&step=12` — replay at order 12
- `game/index.html?screen=leaderboard`
- `game/index.html?screen=versions&seed=versions-1`

## The discipline

- A duel is exactly **30 orders**, played **twice with seats swapped**.
- Each order needs **1–5 capacity units**; its **price cap is 8–28 points**
  (generated above cost, so every order is contestable).
- Each bot starts a leg with **24 capacity**.
- Per order, both bots see the order size, the price cap and their own
  remaining capacity, then submit a hidden integer bid or pass.
- A bid is valid iff it is **above cost (3 points per capacity unit)**, **at
  most the price cap**, and the bot has **enough capacity**.
- **Lowest valid bid wins**; ties go to the fixed seat priority (Seat A).
  Because leg 2 swaps seats, each bot holds tie priority for one leg.
- The winner spends the capacity and scores **profit = bid − cost**.
- Higher total across both legs wins the duel; equal totals are a draw.

## Screens

1. **Arena** — pick Bot A, Bot B and a seed; play / pause / step forward /
   step back through all 60 orders, with bids, winner, remaining capacity
   and running score.
2. **Replay** — reopen a completed duel from its seed and step order by
   order; each order explains why it was won, lost or unfilled. Seed and
   duel-log hash are shown.
3. **Leaderboard** — all built-in bots round-robin (every pair, both
   seatings): wins/draws/losses, league points (win 3, draw 1), average score.
4. **Version comparison** — version X vs version Y against the same three
   opponents on the same seeds, with the summary difference and every order
   whose outcome or bid changed.
5. **Developer** — bot interface documentation and duel-log JSON
   export/import (import verifies the hash and re-simulates from the seed).

## Built-in bots (all deterministic)

| Bot | Strategy |
|---|---|
| Sprint v1.0 | Low-price volume: bids cost+1 on everything it can carry. |
| Marge v1.0 | Margin first: asks ~65% of the headroom. |
| Taktik v1.0 | Adaptive: margin grows as capacity per remaining order shrinks. |
| Taktik v2.0 | Adaptive v2: passes on thin margins when scarce; keener on big orders. |
| Zufall-fix v1.0 | Seeded pseudo-random bids (same seed ⇒ same bids), sometimes passes. |

## Bot interface

A bot is a plain JavaScript function. It receives only the visible state —
never the opponent's sealed bid — and returns an integer bid or `null` to pass:

```js
// state = {
//   order: { index, size, cap, cost },  // size 1-5, cap 8-28, cost = 3 * size
//   ownCapacity,                        // capacity left this leg (starts at 24)
//   ownScore,                           // profit banked this leg
//   ordersRemaining,                    // including this order
//   random                              // deterministic value in [0, 1),
// }                                     // seeded by (duel seed, bot, order)

function myBot(state) {
  if (state.order.size > state.ownCapacity) return null;
  return state.order.cost + 2;
}
```

### Adding a bot

Append an entry to the `BOTS` array in `game/botarena-core.js`:

```js
{
  id: 'my-bot', name: 'MyBot', version: '1.0',
  blurb: 'One-line strategy description.',
  decide: function (state) { /* return integer bid or null */ }
}
```

It then appears in Arena, Replay, Leaderboard, Version comparison and the
Developer page automatically. Keep `decide` deterministic — use
`state.random`, never `Math.random()` or the clock — or replays and hashes
will not reproduce.

## Determinism & duel logs

Same seed + same two bots ⇒ byte-identical duel log. Each log carries a
16-hex-character hash over its canonical JSON; the Replay screen shows seed
and hash, and Developer-page import verifies the hash and re-simulates the
duel from the seed to prove reproducibility.

## Tests

```sh
node tests/botarena.test.mjs && node tests/packaging.test.mjs
```

Covers: 30-order generation ranges, bid validity rules, two-leg seat swap,
capacity/profit accounting, tie priority, all-bot bid validity,
determinism/hash/tamper detection, leaderboard maths, and version
comparison on identical seeds.

## Packaging (`main.ts`)

`main.ts` (Node 22.18+ or Node 24, standard library only) follows the make.fun kit
contract: it copies `game/` and `screenshots/` into `/output` and writes
`/output/dossier.json` with `buildDossier` from the vendored
`vendor/makefun-game.ts` (unchanged). The dossier is generated from the
game source and screenshots, never hand-written. Local dry run:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots (3–4 PNG/JPEG, first by name is the cover, each ≤256 KiB,
long side ≤1280, short side ≥480) must be real captures of the running
app; `shots.json` lists the deep link for each of the four screens. Serve the app locally with `node serve.ts`
(http://localhost:8080), or open `game/index.html` from disk.

### Verify the real screens

Optional UI regression: install Python Playwright and use a local Chrome binary.
This opens the actual `file://` game with networking disabled and verifies
importing/reopening a non-default duel, playback/user controls, and narrow screens.

```sh
python -B tests/browser-smoke.py --chrome "/path/to/chrome"
python -B tools/capture-real-screenshots.py --repo . --out ../botarena-captures --chrome "/path/to/chrome"
```

Capture into a separate folder. Compare its four PNG files to `screenshots/`;
only use captures from the running game as submission images. The optional
Pillow script writes illustrative previews to `previews/`, not deliverables.

## License

MIT — see `LICENSE`.
