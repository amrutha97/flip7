import test from 'node:test';
import assert from 'node:assert/strict';
import { playGame, makeRng } from '../js/engine.js';
import { fromProfile, fromId, plainRules, pocket, points } from '../js/strategies.js';
import { recordGame, winChances, survival } from '../js/replay.js';

const table = (...ids) => ids.map(fromId);

test('the explanation agrees with the decision at every choice', () => {
  const names = [...plainRules().map((r) => r.id).filter((id) => id !== 'coin'), 'points-28', 'odds'];
  let checked = 0;
  for (let i = 0; i + 4 <= names.length; i += 4) {
    const seats = table(...names.slice(i, i + 4));
    const on = (e, g) => {
      if (e.t !== 'card' && e.t !== 'round' && e.t !== 'play') return;
      for (const p of g.players) {
        if (p.status !== 'active' || p.count === 0 || g.roundOver) continue;
        assert.equal(p.strategy.explain(g, p).hit, p.strategy.decide(g, p), p.strategy.name);
        checked++;
      }
    };
    for (let s = 0; s < 20; s++) playGame(seats, makeRng(s), on);
  }
  assert.ok(checked > 5000);
});

test('a recorded game marks who is about to choose, and what they then do', () => {
  const seats = table('watcher', 'counter', 'points-28', 'points-20');
  const rec = recordGame(seats, ['A', 'B', 'C', 'D'], 42);
  let choices = 0;
  rec.frames.forEach((f, i) => {
    if (f.next < 0) return;
    const after = rec.frames[i + 1];
    const why = f.players[f.next].why;
    assert.equal(f.players[f.next].status, 'active');
    // A stay shows up as a stay frame for the same seat; a hit as a card.
    if (why && why.hit === false) assert.deepEqual([after.type, after.seat], ['stay', f.next]);
    else assert.equal(after.type, 'card');
    choices++;
  });
  assert.ok(choices > 20);
  assert.equal(rec.frames.at(-1).type, 'end');
});

test('win chances sum to one, start near even for equal players, and end on the winner', () => {
  const seats = [0, 1, 2, 3].map(() => fromProfile({}));
  const rec = recordGame(seats, ['A', 'B', 'C', 'D'], 5);
  const first = winChances(rec, rec.frames[0], 400);
  assert.ok(Math.abs(first.reduce((a, b) => a + b) - 1) < 1e-9);
  for (const x of first) assert.ok(Math.abs(x - 0.25) < 0.1, String(first));
  const last = winChances(rec, rec.frames.at(-1));
  assert.deepEqual(last, [0, 1, 2, 3].map((s) => (s === rec.winner ? 1 : 0)));
  // Same frame, same answer: the forks are seeded.
  assert.deepEqual(winChances(rec, rec.frames[10], 50), winChances(rec, rec.frames[10], 50));
});

test('surviving more cards is never likelier than surviving fewer', () => {
  const rec = recordGame(table('never', 'watcher', 'points-20'), ['A', 'B', 'C'], 9);
  for (const f of rec.frames) {
    f.players.forEach((p, seat) => {
      if (p.status !== 'active' || p.count === 0) return;
      const s = survival(f, seat, 500);
      assert.ok(s.through[0] >= s.through[1] && s.through[1] >= s.through[2]);
      if (!p.second) assert.ok(Math.abs(s.through[0] - (1 - p.risk)) < 0.08);
    });
  }
});

test('pocket rules move the line only in the situations they name', () => {
  const rule = pocket({ line: 28, urgent: 40, six: 45 });
  const me = { total: 100, sum: 30, plus: 0, x2: false, count: 4, second: false, status: 'active' };
  const at = (rival, part = {}) => {
    const p = { ...me, ...part };
    return rule.decide({ players: [p, { total: rival, status: 'active' }] }, p);
  };
  assert.equal(at(100), false);
  assert.equal(at(180), true); // a rival is one round from winning
  assert.equal(at(180, { total: 190 }), false); // but not when already ahead of them
  assert.equal(at(100, { count: 6, sum: 40 }), true);
  assert.equal(at(100, { sum: 60, second: true }), true);
  assert.equal(at(100, { sum: 27 }), true);
});

test('a bare pocket rule plays exactly like banking at the same line', () => {
  for (let s = 0; s < 50; s++) {
    const totals = (hero) => playGame([hero, points(25), points(25)], makeRng(s)).game.players.map((p) => p.total);
    assert.deepEqual(totals(pocket({ line: 25 })), totals(points(25)));
  }
});
