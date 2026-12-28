import test from 'node:test';
import assert from 'node:assert/strict';
import { bustChance } from '../js/engine.js';
import { freshDeckFor } from '../js/strategies.js';
import { handOf, breakEvenTotal } from '../js/theory.js';

test('bust risk is (H - k) / (94 - k) for a hand without the 0', () => {
  for (const cards of [[5], [8, 9, 10], [1, 2, 3, 4], [12, 11, 7, 3, 2]]) {
    const p = handOf(cards);
    const view = freshDeckFor(p);
    assert.equal(bustChance(p, view.counts, view.n), (p.sum - p.count) / (94 - p.count));
  }
});

test('the calculated stopping line is in the low-to-mid twenties', () => {
  for (const size of [3, 4, 5]) assert.ok(breakEvenTotal(size) >= 22 && breakEvenTotal(size) <= 27);
});
