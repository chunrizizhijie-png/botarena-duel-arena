// BotArena automated tests — run: node --test tests/
// (plain `node tests/botarena.test.mjs` also works)
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const BA = require('../game/botarena-core.js');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('ok -', name);
}

/* 30 orders, in range */
check('exactly 30 orders, size 1-5, cap 8-28, cost = 3*size', () => {
  for (const seed of ['arena-7', 'x', 'league-1', '12345']) {
    const orders = BA.generateOrders(seed);
    assert.equal(orders.length, 30);
    for (const o of orders) {
      assert.ok(Number.isInteger(o.size) && o.size >= 1 && o.size <= 5, JSON.stringify(o));
      assert.ok(Number.isInteger(o.cap) && o.cap >= 8 && o.cap <= 28, JSON.stringify(o));
      assert.equal(o.cost, o.size * 3);
      assert.ok(o.cap > o.cost, 'every order is contestable');
    }
  }
});

/* bid validity */
check('bid validity: above cost, at most cap, integer, capacity', () => {
  const order = { index: 0, size: 2, cap: 20, cost: 6 };
  assert.equal(BA.validateBid(7, order, 24).valid, true);
  assert.equal(BA.validateBid(20, order, 24).valid, true);
  assert.equal(BA.validateBid(6, order, 24).valid, false, 'bid == cost invalid');
  assert.equal(BA.validateBid(5, order, 24).valid, false, 'bid below cost invalid');
  assert.equal(BA.validateBid(21, order, 24).valid, false, 'bid above cap invalid');
  assert.equal(BA.validateBid(10.5, order, 24).valid, false, 'non-integer invalid');
  assert.equal(BA.validateBid(10, order, 1).valid, false, 'insufficient capacity invalid');
  assert.equal(BA.validateBid(null, order, 24).pass, true, 'null is a pass');
});

/* duel structure: two legs, seats swapped, capacity & profit accounting */
check('duel = 2 legs x 30 orders, seats swapped, accounting exact', () => {
  const log = BA.playDuel('arena-7', 'taktik-2', 'sprint');
  assert.equal(log.legs.length, 2);
  assert.equal(log.legs[0].seatA, 'taktik-2');
  assert.equal(log.legs[0].seatB, 'sprint');
  assert.equal(log.legs[1].seatA, 'sprint', 'leg 2 seats swapped');
  assert.equal(log.legs[1].seatB, 'taktik-2');
  assert.deepEqual(
    log.legs[0].rounds.map(r => r.order),
    log.legs[1].rounds.map(r => r.order),
    'same order sequence in both legs'
  );
  for (const leg of log.legs) {
    assert.equal(leg.rounds.length, 30);
    const capacity = { [leg.seatA]: 24, [leg.seatB]: 24 };
    const score = { [leg.seatA]: 0, [leg.seatB]: 0 };
    for (const r of leg.rounds) {
      for (const id of [leg.seatA, leg.seatB]) {
        const v = BA.validateBid(r.bids[id], { ...r.order, index: r.index }, capacity[id]);
        assert.equal(r.valid[id], v.valid, `validity flag matches rules (leg ${leg.leg} order ${r.index})`);
      }
      const validBids = [leg.seatA, leg.seatB].filter(id => r.valid[id]);
      if (validBids.length === 0) {
        assert.equal(r.winner, null);
        assert.equal(r.profit, 0);
      } else {
        const lowest = Math.min(...validBids.map(id => r.bids[id]));
        assert.equal(r.bids[r.winner], lowest, 'lowest valid bid wins');
        if (validBids.length === 2 && r.bids[leg.seatA] === r.bids[leg.seatB]) {
          assert.equal(r.winner, leg.seatA, 'tie goes to Seat A');
        }
        assert.equal(r.profit, r.bids[r.winner] - r.order.cost, 'profit = bid - cost');
        capacity[r.winner] -= r.order.size;
        score[r.winner] += r.profit;
      }
      assert.deepEqual(r.capacityAfter, { ...capacity });
      assert.deepEqual(r.scoreAfter, { ...score });
      assert.ok(capacity[leg.seatA] >= 0 && capacity[leg.seatB] >= 0, 'capacity never negative');
    }
    assert.deepEqual(leg.scores, score);
    assert.deepEqual(leg.capacityLeft, capacity);
  }
  assert.equal(log.totals['taktik-2'], log.legs[0].scores['taktik-2'] + log.legs[1].scores['taktik-2']);
  assert.equal(log.totals['sprint'], log.legs[0].scores['sprint'] + log.legs[1].scores['sprint']);
  const expectedWinner = log.totals['taktik-2'] === log.totals['sprint'] ? null
    : (log.totals['taktik-2'] > log.totals['sprint'] ? 'taktik-2' : 'sprint');
  assert.equal(log.winner, expectedWinner);
});

/* every built-in bot always bids validly or passes (never invalid) */
check('all built-in bots bid validly or pass, in every pairing', () => {
  assert.ok(BA.BOTS.length >= 4, 'at least 4 built-in bots');
  for (const a of BA.BOTS) for (const b of BA.BOTS) {
    if (a.id === b.id) continue;
    const log = BA.playDuel('validity-' + a.id + '-' + b.id, a.id, b.id);
    for (const leg of log.legs) for (const r of leg.rounds) {
      for (const id of [a.id, b.id]) {
        assert.ok(r.bids[id] === null || r.valid[id],
          `${id} produced invalid bid ${r.bids[id]} on ${JSON.stringify(r.order)}`);
      }
    }
  }
});

/* determinism + hash */
check('determinism: same seed + bots => identical log and hash', () => {
  const one = BA.playDuel('arena-7', 'zufall-fix', 'marge');
  const two = BA.playDuel('arena-7', 'zufall-fix', 'marge');
  assert.deepEqual(one, two);
  assert.equal(one.hash, two.hash);
  assert.match(one.hash, /^[0-9a-f]{16}$/);
  assert.equal(BA.verifyLog(one).ok, true);
  const tampered = JSON.parse(JSON.stringify(one));
  tampered.totals['marge'] += 1;
  assert.equal(BA.verifyLog(tampered).ok, false, 'tampered log fails hash check');
  const otherSeed = BA.playDuel('arena-8', 'zufall-fix', 'marge');
  assert.notEqual(otherSeed.hash, one.hash, 'different seed, different log');
});

/* leaderboard */
check('leaderboard: round-robin both seatings, points 3/1/0, average score', () => {
  const league = BA.leaderboard('league-1');
  const n = BA.BOTS.length;
  assert.equal(league.rows.length, n);
  assert.equal(league.matches.length, n * (n - 1), 'each pair twice (both seatings)');
  for (const row of league.rows) {
    assert.equal(row.played, 2 * (n - 1));
    assert.equal(row.wins + row.draws + row.losses, row.played);
    assert.equal(row.points, row.wins * 3 + row.draws);
    assert.ok(Math.abs(row.averageScore - row.scoreFor / row.played) < 0.011);
  }
  const totalWins = league.rows.reduce((s, r) => s + r.wins, 0);
  const totalLosses = league.rows.reduce((s, r) => s + r.losses, 0);
  assert.equal(totalWins, totalLosses, 'every win is someone else\'s loss');
  for (let i = 1; i < league.rows.length; i++) {
    assert.ok(league.rows[i - 1].points >= league.rows[i].points, 'sorted by points');
  }
  assert.deepEqual(BA.leaderboard('league-1').rows, league.rows, 'league is deterministic');
});

/* version comparison */
check('version comparison: same opponents, same seeds, changed orders listed', () => {
  const opponents = ['sprint', 'marge', 'zufall-fix'];
  const cmp = BA.compareVersions('versions-1', 'taktik-1', 'taktik-2', opponents);
  assert.equal(cmp.xRuns.length, 3);
  assert.equal(cmp.yRuns.length, 3);
  cmp.xRuns.forEach((r, i) => assert.equal(r.seed, cmp.yRuns[i].seed, 'identical seeds for X and Y'));
  for (const s of [cmp.x, cmp.y]) {
    assert.equal(s.wins + s.draws + s.losses, 3);
    assert.equal(s.points, s.wins * 3 + s.draws);
  }
  for (const c of cmp.changedOrders) {
    assert.ok(opponents.includes(c.opponent));
    assert.ok(c.leg === 1 || c.leg === 2);
    assert.ok(c.index >= 0 && c.index < 30);
    assert.ok(c.xOutcome !== c.yOutcome || c.xProfit !== c.yProfit || c.xBid !== c.yBid,
      'listed orders are ones whose bid, outcome or profit changed');
  }
  // Compare each of the 180 orders independently, including losing bids.
  const expected = [];
  for (const opponent of opponents) {
    const seed = 'versions-1:vs-' + opponent;
    const x = BA.playDuel(seed, 'taktik-1', opponent);
    const y = BA.playDuel(seed, 'taktik-2', opponent);
    x.legs.forEach((leg, li) => leg.rounds.forEach((xr, ri) => {
      const yr = y.legs[li].rounds[ri];
      const xo = xr.winner == null ? 'none' : xr.winner === 'taktik-1' ? 'won' : 'lost';
      const yo = yr.winner == null ? 'none' : yr.winner === 'taktik-2' ? 'won' : 'lost';
      if (xo !== yo || (xo === 'won' ? xr.profit : 0) !== (yo === 'won' ? yr.profit : 0) || xr.bids['taktik-1'] !== yr.bids['taktik-2']) {
        expected.push([opponent, li + 1, ri]);
      }
    }));
  }
  assert.deepEqual(cmp.changedOrders.map(c => [c.opponent,c.leg,c.index]), expected);
  assert.equal(cmp.changedOrders.length, 94);
  assert.ok(cmp.changedOrders.some(c => c.opponent === 'sprint' && c.leg === 1 && c.index === 0 && c.xBid === 23 && c.yBid === 20 && c.xOutcome === 'lost' && c.yOutcome === 'lost'));
  const again = BA.compareVersions('versions-1', 'taktik-1', 'taktik-2', opponents);
  assert.deepEqual(again.changedOrders, cmp.changedOrders, 'comparison is deterministic');
});

console.log(`\nAll ${passed} test groups passed.`);
