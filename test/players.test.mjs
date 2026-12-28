import test from 'node:test';
import assert from 'node:assert/strict';
import { playGame, makeRng } from '../js/engine.js';
import {
  DEFAULT_PROFILE, MBTI_TYPES, mbtiProfile, fromProfile, CAUTION,
} from '../js/strategies.js';
import { parsePrompt, chips, PRESETS, VOCAB } from '../js/prompt.js';
import { recordGame, winChances, survival } from '../js/replay.js';

const preset = (name) => parsePrompt(PRESETS.find((p) => p.name === name).prompt).profile;
const table = (...names) => names.map((n) => fromProfile(preset(n)));

test('an empty description is the default player', () => {
  const { profile, from } = parsePrompt('');
  assert.deepEqual(profile, DEFAULT_PROFILE);
  assert.deepEqual(from, {});
  assert.ok(chips(profile, from).every((c) => c.quote === null));
});

test('each MBTI preset parses to exactly that type', () => {
  for (const type of MBTI_TYPES) {
    assert.deepEqual(preset(type), { ...DEFAULT_PROFILE, ...mbtiProfile(type) }, type);
  }
});

test('character presets set the dials they describe', () => {
  const has = (name, part) => {
    const profile = preset(name);
    for (const [k, v] of Object.entries(part)) assert.equal(profile[k], v, `${name}: ${k}`);
  };
  has('The Shark', { stop: 'odds', counts: true, scoreboard: true, caution: CAUTION.P, actions: 'ruthless' });
  has('The Accountant', { stop: 'odds', counts: true, scoreboard: false, caution: 1, actions: 'gentle' });
  has('The Daredevil', { stop: 'never' });
  has('The Worrier', { caution: 2.5, actions: 'gentle', scoreboard: false });
  has('The Hothead', { caution: CAUTION.P, actions: 'ruthless', tilt: 'bolder' });
  has('The Dreamer', { counts: false, chase7: true, actions: 'gentle' });
  has('The Comeback Kid', { scoreboard: true, comeback: true, caution: 1 });
  has('Grandma', { stop: 'points', limit: 20, actions: 'gentle' });
  has('The Rookie', { stop: 'cards', limit: 3 });
  has('Coin Flipper', { stop: 'coin' });
  has('Stay at 25', { stop: 'points', limit: 25 });
  has('Risk cap', { stop: 'risk', limit: 25, counts: true });
  has('Odds player', { stop: 'odds', counts: false, caution: 1 });
});

test('every phrase in the vocabulary table sets what it says', () => {
  for (const { dial, examples } of VOCAB) {
    for (const [text, expected] of examples) {
      const { profile, from } = parsePrompt(text);
      for (const [k, v] of Object.entries(expected)) assert.equal(profile[k], v, `${dial}: "${text}" ${k}`);
      assert.ok(Object.keys(from).length > 0, `${dial}: "${text}" was not recognised`);
    }
  }
});

test('negations are read before the words they negate', () => {
  assert.equal(parsePrompt('Never counts cards.').profile.counts, false);
  assert.equal(parsePrompt('Ignores the scoreboard.').profile.scoreboard, false);
  assert.equal(parsePrompt('Would never attack anyone.').profile.actions, 'gentle');
});

test('the explanation agrees with the decision at every choice', () => {
  const names = PRESETS.filter((p) => p.name !== 'Coin Flipper').map((p) => p.name);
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
  const seats = table('The Shark', 'The Accountant', 'The Hothead', 'Grandma');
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
  const rec = recordGame(table('The Daredevil', 'The Shark', 'Grandma'), ['A', 'B', 'C'], 9);
  for (const f of rec.frames) {
    f.players.forEach((p, seat) => {
      if (p.status !== 'active' || p.count === 0) return;
      const s = survival(f, seat, 500);
      assert.ok(s.through[0] >= s.through[1] && s.through[1] >= s.through[2]);
      if (!p.second) assert.ok(Math.abs(s.through[0] - (1 - p.risk)) < 0.08);
    });
  }
});
