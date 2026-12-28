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
