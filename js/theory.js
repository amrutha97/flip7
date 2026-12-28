// Exact one-card arithmetic for a hand of number cards against a full deck.
// Used by the Thesis page, with no simulation involved.
import { hitOdds, freshDeckFor } from './strategies.js';

export function handOf(cards) {
  return {
    cards, count: cards.length, sum: cards.reduce((a, b) => a + b, 0),
    mask: cards.reduce((m, c) => m | (1 << c), 0),
    plus: 0, x2: false, second: false, status: 'active',
  };
}

function* hands(size, from = 0, held = []) {
  if (held.length === size) { yield held; return; }
  for (let c = from; c <= 12; c++) yield* hands(size, c + 1, [...held, c]);
}

// Average gain and cost of one more card at each total, over every possible
// hand of `size` different numbers. Each hand counts once.
export function curves(size) {
  const at = new Map();
  for (const cards of hands(size)) {
    const p = handOf(cards);
    const view = freshDeckFor(p);
    const { gain, loss } = hitOdds(p, view.counts, view.n);
    const t = at.get(p.sum) ?? { total: p.sum, n: 0, gain: 0, loss: 0 };
    t.n++; t.gain += gain; t.loss += loss;
    at.set(p.sum, t);
  }
  return [...at.values()]
    .map((t) => ({ total: t.total, gain: t.gain / t.n, loss: t.loss / t.n }))
    .sort((a, b) => a.total - b.total);
}

// The lowest total at which another card costs more than it gains.
export const breakEvenTotal = (size) => curves(size).find((t) => t.loss > t.gain).total;

// Does it pay to think more than one card ahead? Solved exactly for a deck of
// number cards only: the best possible policy, and the one-card rule, each
// scored by the points it averages in a round.
export function lookAhead() {
  const best = new Float64Array(8192);
  const simple = new Float64Array(8192);
  let hands = 0;
  let differ = 0;
  for (let mask = 8191; mask >= 0; mask--) {
    let count = 0; let sum = 0;
    for (let c = 0; c <= 12; c++) if (mask & (1 << c)) { count++; sum += c; }
    if (count > 7) continue;
    if (count === 7) { best[mask] = simple[mask] = sum + 15; continue; }
    const left = 79 - count;
    let goBest = 0; let goSimple = 0; let oneCard = 0;
    for (let c = 0; c <= 12; c++) {
      if (mask & (1 << c)) continue;
      const chance = Math.max(1, c) / left;
      goBest += chance * best[mask | (1 << c)];
      goSimple += chance * simple[mask | (1 << c)];
      oneCard += chance * (sum + c + (count === 6 ? 15 : 0));
    }
    best[mask] = count ? Math.max(sum, goBest) : goBest;
    simple[mask] = !count || oneCard > sum ? goSimple : sum;
    if (count) { hands++; if ((goBest > sum) !== (oneCard > sum)) differ++; }
  }
  return { best: best[0], simple: simple[0], differ: differ / hands };
}
