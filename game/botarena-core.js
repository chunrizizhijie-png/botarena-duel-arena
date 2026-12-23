/*
 * BotArena core engine — deterministic, dependency-free.
 * Works in the browser (window.BotArena) and in Node (module.exports).
 *
 * Discipline: sealed-bid delivery orders.
 *  - A duel is exactly 30 orders, played twice with seats swapped.
 *  - Each order needs 1-5 capacity units; price cap is 8-28 points.
 *  - Each bot starts a leg with 24 capacity.
 *  - A bid is valid iff it is an integer, strictly above cost
 *    (3 points per capacity unit), at most the price cap, and the
 *    bot has enough remaining capacity. Passing is always allowed.
 *  - Lowest valid bid wins; ties go to the fixed seat priority
 *    (Seat A). Because the second leg swaps seats, each bot holds
 *    the tie priority for exactly one leg.
 *  - Winner spends the capacity and scores (bid - cost) profit.
 *  - Higher total score across both legs wins; equal totals draw.
 */
(function (global) {
  'use strict';

  var ORDERS_PER_DUEL = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;

  /* ---------- deterministic hashing / PRNG ---------- */

  function hashString(str) {
    // FNV-1a 32-bit, returned as unsigned int.
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  function mulberry32(seedInt) {
    var a = seedInt >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function canonical(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    var keys = Object.keys(value).sort();
    return '{' + keys.map(function (k) {
      return JSON.stringify(k) + ':' + canonical(value[k]);
    }).join(',') + '}';
  }

  function shortHash(value) {
    // Two independent FNV passes -> 16 hex chars, stable across runs.
    var s = typeof value === 'string' ? value : canonical(value);
    var h1 = hashString(s);
    var h2 = hashString(s + '::botarena');
    function hex(n) { return ('0000000' + n.toString(16)).slice(-8); }
    return hex(h1) + hex(h2);
  }

  /* ---------- orders ---------- */

  function generateOrders(seed) {
    var rng = mulberry32(hashString('orders:' + String(seed)));
    var orders = [];
    for (var i = 0; i < ORDERS_PER_DUEL; i++) {
      var size = 1 + Math.floor(rng() * 5); // 1..5
      var cost = size * COST_PER_UNIT;
      // Cap stays inside 8..28 and above cost, so every order is
      // contestable (a valid bid exists) while respecting the ranges.
      var minCap = Math.max(8, cost + 1);
      var cap = minCap + Math.floor(rng() * (28 - minCap + 1));
      orders.push({ index: i, size: size, cap: cap, cost: cost });
    }
    return orders;
  }

  /* ---------- bid validation ---------- */

  function validateBid(bid, order, capacity) {
    if (bid === null || bid === undefined || bid === 'pass' || bid === 0) {
      return { valid: false, pass: true, reason: 'pass' };
    }
    if (!Number.isInteger(bid)) {
      return { valid: false, pass: false, reason: 'bid is not an integer' };
    }
    if (bid <= order.cost) {
      return { valid: false, pass: false, reason: 'bid ' + bid + ' is not above cost ' + order.cost };
    }
    if (bid > order.cap) {
      return { valid: false, pass: false, reason: 'bid ' + bid + ' exceeds price cap ' + order.cap };
    }
    if (order.size > capacity) {
      return { valid: false, pass: false, reason: 'needs ' + order.size + ' capacity, only ' + capacity + ' left' };
    }
    return { valid: true, pass: false, reason: 'valid' };
  }

  /* ---------- built-in bots ----------
   * Bot interface: decide(state) -> integer bid, or null to pass.
   * Visible state only: the order (size, cap, cost), own remaining
   * capacity, own score, orders remaining (including this one),
   * and a deterministic `random` in [0,1) for seeded strategies.
   * The opponent's bid is never visible (sealed bid).
   */
  function clampBid(bid, state) {
    if (state.order.size > state.ownCapacity) return null;
    var b = Math.max(state.order.cost + 1, Math.min(state.order.cap, Math.round(bid)));
    return b;
  }

  var BOTS = [
    {
      id: 'sprint', name: 'Sprint', version: '1.0',
      blurb: 'Low-price volume: bids cost+1 on everything it can carry.',
      decide: function (s) { return clampBid(s.order.cost + 1, s); }
    },
    {
      id: 'marge', name: 'Marge', version: '1.0',
      blurb: 'Margin first: asks for about 65% of the headroom, accepts losing cheap orders.',
      decide: function (s) {
        var headroom = s.order.cap - s.order.cost;
        return clampBid(s.order.cost + Math.max(1, Math.ceil(headroom * 0.65)), s);
      }
    },
    {
      id: 'taktik-1', name: 'Taktik', version: '1.0',
      blurb: 'Adaptive v1: bids low while capacity is plentiful, raises the margin as capacity gets scarce.',
      decide: function (s) {
        if (s.order.size > s.ownCapacity) return null;
        var scarcity = s.ownCapacity / Math.max(1, s.ordersRemaining); // capacity per remaining order
        var headroom = s.order.cap - s.order.cost;
        var margin;
        if (scarcity >= 2.2) margin = 1;
        else if (scarcity >= 1.4) margin = Math.max(1, Math.ceil(headroom * 0.3));
        else if (scarcity >= 0.8) margin = Math.max(1, Math.ceil(headroom * 0.55));
        else margin = Math.max(1, Math.ceil(headroom * 0.8));
        return clampBid(s.order.cost + margin, s);
      }
    },
    {
      id: 'taktik-2', name: 'Taktik', version: '2.0',
      blurb: 'Adaptive v2: like v1, but passes on thin-margin orders when capacity is scarce and prices big orders keener.',
      decide: function (s) {
        if (s.order.size > s.ownCapacity) return null;
        var scarcity = s.ownCapacity / Math.max(1, s.ordersRemaining);
        var headroom = s.order.cap - s.order.cost;
        if (scarcity < 0.8 && headroom <= 3 && s.ordersRemaining > 4) return null; // save capacity
        var margin;
        if (scarcity >= 2.0) margin = 1;
        else if (scarcity >= 1.2) margin = Math.max(1, Math.ceil(headroom * 0.25));
        else if (scarcity >= 0.7) margin = Math.max(1, Math.ceil(headroom * 0.45));
        else margin = Math.max(1, Math.ceil(headroom * 0.7));
        if (s.order.size >= 4) margin = Math.max(1, margin - 1); // keen on big orders
        return clampBid(s.order.cost + margin, s);
      }
    },
    {
      id: 'zufall-fix', name: 'Zufall-fix', version: '1.0',
      blurb: 'Seeded pseudo-random: same seed, same bids. Sometimes passes, otherwise bids anywhere in range.',
      decide: function (s) {
        if (s.order.size > s.ownCapacity) return null;
        if (s.random < 0.15) return null;
        var span = s.order.cap - s.order.cost; // >=1 by construction
        return clampBid(s.order.cost + 1 + Math.floor(s.random * span), s);
      }
    }
  ];

  function botById(id) {
    for (var i = 0; i < BOTS.length; i++) if (BOTS[i].id === id) return BOTS[i];
    return null;
  }
  function botLabel(bot) { return bot.name + ' v' + bot.version; }

  /* ---------- duel engine ---------- */

  function playLeg(seed, orders, seatABot, seatBBot, legNumber) {
    var capacity = {}; capacity[seatABot.id] = START_CAPACITY; capacity[seatBBot.id] = START_CAPACITY;
    var score = {}; score[seatABot.id] = 0; score[seatBBot.id] = 0;
    var rounds = [];

    orders.forEach(function (order, idx) {
      function visibleState(bot) {
        return {
          order: { index: order.index, size: order.size, cap: order.cap, cost: order.cost },
          ownCapacity: capacity[bot.id],
          ownScore: score[bot.id],
          ordersRemaining: ORDERS_PER_DUEL - idx,
          // Deterministic per (seed, bot, order): identical in both legs
          // for the same bot, independent of seat.
          random: mulberry32(hashString('rand:' + seed + ':' + bot.id + ':' + idx))()
        };
      }
      var bidA = seatABot.decide(visibleState(seatABot));
      var bidB = seatBBot.decide(visibleState(seatBBot));
      var vA = validateBid(bidA, order, capacity[seatABot.id]);
      var vB = validateBid(bidB, order, capacity[seatBBot.id]);

      var winner = null, reason;
      if (vA.valid && vB.valid) {
        if (bidA < bidB) { winner = seatABot; reason = botLabel(seatABot) + ' bid lower (' + bidA + ' < ' + bidB + ')'; }
        else if (bidB < bidA) { winner = seatBBot; reason = botLabel(seatBBot) + ' bid lower (' + bidB + ' < ' + bidA + ')'; }
        else { winner = seatABot; reason = 'tied at ' + bidA + '; fixed seat priority gives the order to Seat A (' + botLabel(seatABot) + ')'; }
      } else if (vA.valid) {
        winner = seatABot;
        reason = 'only valid bid: ' + botLabel(seatBBot) + ' ' + (vB.pass ? 'passed' : 'bid invalid (' + vB.reason + ')');
      } else if (vB.valid) {
        winner = seatBBot;
        reason = 'only valid bid: ' + botLabel(seatABot) + ' ' + (vA.pass ? 'passed' : 'bid invalid (' + vA.reason + ')');
      } else {
        reason = 'no valid bid (' + botLabel(seatABot) + ': ' + vA.reason + '; ' + botLabel(seatBBot) + ': ' + vB.reason + ')';
      }

      var profit = 0;
      if (winner) {
        var winningBid = winner.id === seatABot.id ? bidA : bidB;
        profit = winningBid - order.cost;
        capacity[winner.id] -= order.size;
        score[winner.id] += profit;
      }

      var bids = {}; bids[seatABot.id] = (bidA === undefined ? null : bidA); bids[seatBBot.id] = (bidB === undefined ? null : bidB);
      var valid = {}; valid[seatABot.id] = vA.valid; valid[seatBBot.id] = vB.valid;
      var capAfter = {}; capAfter[seatABot.id] = capacity[seatABot.id]; capAfter[seatBBot.id] = capacity[seatBBot.id];
      var scoreAfter = {}; scoreAfter[seatABot.id] = score[seatABot.id]; scoreAfter[seatBBot.id] = score[seatBBot.id];

      rounds.push({
        leg: legNumber, index: idx,
        order: { size: order.size, cap: order.cap, cost: order.cost },
        bids: bids, valid: valid,
        winner: winner ? winner.id : null,
        profit: profit, reason: reason,
        capacityAfter: capAfter, scoreAfter: scoreAfter
      });
    });

    return {
      leg: legNumber, seatA: seatABot.id, seatB: seatBBot.id,
      rounds: rounds,
      scores: (function () { var s = {}; s[seatABot.id] = score[seatABot.id]; s[seatBBot.id] = score[seatBBot.id]; return s; })(),
      capacityLeft: (function () { var c = {}; c[seatABot.id] = capacity[seatABot.id]; c[seatBBot.id] = capacity[seatBBot.id]; return c; })()
    };
  }

  function playDuel(seed, botAId, botBId) {
    var botA = botById(botAId), botB = botById(botBId);
    if (!botA || !botB) throw new Error('unknown bot id: ' + (!botA ? botAId : botBId));
    if (botAId === botBId) throw new Error('a bot cannot duel itself');
    seed = String(seed);
    var orders = generateOrders(seed);
    var leg1 = playLeg(seed, orders, botA, botB, 1); // A in Seat A
    var leg2 = playLeg(seed, orders, botB, botA, 2); // seats swapped
    var totals = {};
    totals[botAId] = leg1.scores[botAId] + leg2.scores[botAId];
    totals[botBId] = leg1.scores[botBId] + leg2.scores[botBId];
    var winner = totals[botAId] === totals[botBId] ? null
      : (totals[botAId] > totals[botBId] ? botAId : botBId);
    var log = {
      game: 'botarena', discipline: 'sealed-bid-delivery-orders', version: 1,
      seed: seed, botA: botAId, botB: botBId,
      orders: orders, legs: [leg1, leg2], totals: totals, winner: winner
    };
    log.hash = shortHash(log);
    return log;
  }

  function verifyLog(log) {
    if (!log || log.game !== 'botarena' || !Array.isArray(log.legs)) return { ok: false, error: 'not a BotArena duel log' };
    var copy = JSON.parse(JSON.stringify(log));
    var claimed = copy.hash; delete copy.hash;
    var actual = shortHash(copy);
    return { ok: claimed === actual, claimed: claimed, actual: actual };
  }

  /* ---------- leaderboard ---------- */

  function leaderboard(seed) {
    seed = String(seed === undefined ? 'league-1' : seed);
    var table = {};
    BOTS.forEach(function (b) {
      table[b.id] = { id: b.id, label: botLabel(b), played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, averageScore: 0 };
    });
    var matches = [];
    for (var i = 0; i < BOTS.length; i++) {
      for (var j = i + 1; j < BOTS.length; j++) {
        // Every pair, both seatings. (Each duel already swaps seats
        // between legs; running both seatings makes the league
        // symmetric and matches the stated format.)
        [[BOTS[i], BOTS[j]], [BOTS[j], BOTS[i]]].forEach(function (pair) {
          var duelSeed = seed + ':' + pair[0].id + '-vs-' + pair[1].id;
          var log = playDuel(duelSeed, pair[0].id, pair[1].id);
          matches.push({ seed: duelSeed, botA: pair[0].id, botB: pair[1].id, totals: log.totals, winner: log.winner, hash: log.hash });
          [pair[0], pair[1]].forEach(function (bot) {
            var row = table[bot.id];
            row.played += 1;
            row.scoreFor += log.totals[bot.id];
            if (log.winner === null) { row.draws += 1; row.points += 1; }
            else if (log.winner === bot.id) { row.wins += 1; row.points += 3; }
            else { row.losses += 1; }
          });
        });
      }
    }
    var rows = Object.keys(table).map(function (id) {
      var r = table[id];
      r.averageScore = r.played ? Math.round((r.scoreFor / r.played) * 100) / 100 : 0;
      return r;
    }).sort(function (a, b) {
      return b.points - a.points || b.averageScore - a.averageScore || a.label.localeCompare(b.label);
    });
    return { seed: seed, rows: rows, matches: matches };
  }

  /* ---------- version comparison ---------- */

  function compareVersions(seed, versionXId, versionYId, opponentIds) {
    seed = String(seed);
    function run(versionId) {
      return opponentIds.map(function (oppId) {
        var duelSeed = seed + ':vs-' + oppId; // same seed for X and Y
        var log = playDuel(duelSeed, versionId, oppId);
        return { opponent: oppId, seed: duelSeed, log: log };
      });
    }
    var xRuns = run(versionXId), yRuns = run(versionYId);
    function summarise(runs, versionId) {
      var s = { wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0 };
      runs.forEach(function (r) {
        s.scoreFor += r.log.totals[versionId];
        s.scoreAgainst += r.log.totals[r.opponent];
        if (r.log.winner === null) { s.draws++; s.points += 1; }
        else if (r.log.winner === versionId) { s.wins++; s.points += 3; }
        else s.losses++;
      });
      return s;
    }
    var changedOrders = [];
    xRuns.forEach(function (xr, k) {
      var yr = yRuns[k];
      xr.log.legs.forEach(function (xLeg, legIdx) {
        var yLeg = yr.log.legs[legIdx];
        xLeg.rounds.forEach(function (xRound, rIdx) {
          var yRound = yLeg.rounds[rIdx];
          function outcome(round, versionId) {
            if (!round.winner) return 'none';
            return round.winner === versionId ? 'won' : 'lost';
          }
          var xo = outcome(xRound, versionXId), yo = outcome(yRound, versionYId);
          var xBid = xRound.bids[versionXId], yBid = yRound.bids[versionYId];
          var xProfit = xo === 'won' ? xRound.profit : 0;
          var yProfit = yo === 'won' ? yRound.profit : 0;
          // "Result changed" = outcome or banked profit changed,
          // not merely a different losing bid.
          if (xo !== yo || xProfit !== yProfit) {
            changedOrders.push({
              opponent: xr.opponent, leg: legIdx + 1, index: rIdx,
              order: xRound.order,
              xBid: xBid, yBid: yBid, xOutcome: xo, yOutcome: yo,
              xProfit: xProfit, yProfit: yProfit
            });
          }
        });
      });
    });
    return {
      seed: seed, versionX: versionXId, versionY: versionYId, opponents: opponentIds.slice(),
      x: summarise(xRuns, versionXId), y: summarise(yRuns, versionYId),
      xRuns: xRuns.map(function (r) { return { opponent: r.opponent, seed: r.seed, totals: r.log.totals, winner: r.log.winner, hash: r.log.hash }; }),
      yRuns: yRuns.map(function (r) { return { opponent: r.opponent, seed: r.seed, totals: r.log.totals, winner: r.log.winner, hash: r.log.hash }; }),
      changedOrders: changedOrders
    };
  }

  var api = {
    ORDERS_PER_DUEL: ORDERS_PER_DUEL, START_CAPACITY: START_CAPACITY, COST_PER_UNIT: COST_PER_UNIT,
    BOTS: BOTS, botById: botById, botLabel: botLabel,
    generateOrders: generateOrders, validateBid: validateBid,
    playDuel: playDuel, verifyLog: verifyLog, shortHash: shortHash,
    leaderboard: leaderboard, compareVersions: compareVersions
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BotArena = api;
})(typeof window !== 'undefined' ? window : globalThis);
