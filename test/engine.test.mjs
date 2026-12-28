import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, dealTo, playGame, playRound, stackDeck, handScore, makeRng, bustChance,
  DECK_SIZE, FULL_DECK, X2, FREEZE, FLIP3, SECOND, PLUS,
} from '../js/engine.js';
import {
  plainRules, personas, points, never, persona, fromId, hitOdds, freshDeckFor,
} from '../js/strategies.js';

const game = (n = 2, make = never) => createGame(Array.from({ length: n }, make), makeRng(1));
const deal = (g, p, times) => { for (let i = 0; i < times; i++) dealTo(g, p); };

test('deck has 94 cards, 79 of them numbers', () => {
  assert.equal(DECK_SIZE, 94);
  assert.equal(FULL_DECK.slice(0, 13).reduce((a, b) => a + b), 79);
});

test('x2 doubles the number cards only', () => {
  const g = game();
  stackDeck(g, [10, 5, X2, PLUS + 4]);
  deal(g, g.players[0], 4);
  assert.equal(handScore(g.players[0]), 15 * 2 + 10);
});

test('a duplicate busts and scores zero', () => {
  const g = game();
  stackDeck(g, [12, PLUS, 12]);
  deal(g, g.players[0], 3);
  assert.equal(g.players[0].status, 'busted');
  assert.equal(handScore(g.players[0]), 0);
});

test('Second Chance absorbs exactly one duplicate', () => {
  const g = game();
  const p = g.players[0];
  stackDeck(g, [SECOND, 12, 12, 12]);
  deal(g, p, 3);
  assert.equal(p.status, 'active');
  assert.equal(handScore(p), 12);
  assert.deepEqual(p.cards, [12]);
  deal(g, p, 1);
  assert.equal(p.status, 'busted');
});

test('a spare Second Chance goes to another player, or nowhere', () => {
  const g = game();
  stackDeck(g, [SECOND, SECOND, SECOND]);
  deal(g, g.players[0], 2);
  assert.equal(g.players[1].second, true);
  deal(g, g.players[0], 1);
  assert.equal(g.players[0].second, true);
});

test('seven different numbers end the round with the 15 bonus', () => {
  const g = game();
  stackDeck(g, [0, 1, 2, 3, 4, 5, 6]);
  deal(g, g.players[0], 7);
  assert.equal(g.roundOver, true);
  assert.equal(handScore(g.players[0]), 21 + 15);
});

test('Freeze banks the points of the player it hits', () => {
  const g = game();
  stackDeck(g, [9, FREEZE, 4]);
  dealTo(g, g.players[1]);
  dealTo(g, g.players[0]);
  assert.equal(g.players[1].status, 'frozen');
  assert.equal(handScore(g.players[1]), 9);
});

test('the last active player must play an action on themselves', () => {
  const g = game();
  g.players[1].status = 'stayed';
  stackDeck(g, [7, FREEZE]);
  deal(g, g.players[0], 2);
  assert.equal(g.players[0].status, 'frozen');
  assert.equal(handScore(g.players[0]), 7);
});

test('a Freeze found during Flip Three waits for all three cards', () => {
  const g = game();
  g.players[1].status = 'stayed';
  stackDeck(g, [FLIP3, FREEZE, 4, 9, 11]);
  dealTo(g, g.players[0]);
  assert.equal(g.players[0].sum, 13);
  assert.equal(g.players[0].status, 'frozen');
  assert.equal(g.left[11], 1);
});

test('a Freeze found during Flip Three is lost if the player busts', () => {
  const g = game();
  g.players[1].status = 'stayed';
  stackDeck(g, [FLIP3, FREEZE, 9, 9]);
  dealTo(g, g.players[0]);
  assert.equal(g.players[0].status, 'busted');
});

test('Flip Three stops at Flip 7', () => {
  const g = game();
  g.players[1].status = 'stayed';
  stackDeck(g, [0, 1, 2, 3, 4, 5, FLIP3, 6, 7, 8]);
  deal(g, g.players[0], 7);
  assert.equal(g.players[0].count, 7);
  assert.equal(g.left[7], 1);
});

test('no card is created or lost across rounds and reshuffles', () => {
  const g = createGame(plainRules().slice(0, 5), makeRng(7));
  for (let r = 0; r < 500; r++) {
    playRound(g, r % 5);
    const total = g.left.reduce((a, b) => a + b) + g.discard.reduce((a, b) => a + b);
    assert.equal(total, 94);
  }
});

test('games end with one outright leader on 200 or more, and seeds repeat', () => {
  const table = () => [points(20), points(25), points(30)];
  for (let s = 0; s < 200; s++) {
    const a = playGame(table(), makeRng(s));
    const b = playGame(table(), makeRng(s));
    const totals = a.game.players.map((p) => p.total);
    assert.ok(totals[a.winner] >= 200);
    assert.equal(totals.filter((t) => t === totals[a.winner]).length, 1);
    assert.deepEqual(totals, b.game.players.map((p) => p.total));
  }
});

test('every strategy finishes its games and can be rebuilt from its id', () => {
  for (const s of [...plainRules(), ...personas()]) {
    assert.equal(fromId(s.id).name, s.name);
    const r = playGame([s, fromId(s.id), points(25)], makeRng(3));
    assert.notEqual(r.winner, -1, s.id);
  }
});

test('no seat has an edge when everyone plays the same way', () => {
  const games = 40000;
  for (const id of ['counter', 'ENFP']) {
    const rng = makeRng(11);
    const table = [0, 1, 2, 3].map(() => fromId(id));
    const wins = [0, 0, 0, 0];
    for (let i = 0; i < games; i++) wins[playGame(table, rng).winner]++;
    // One standard error is about 0.22 points here; allow five.
    for (const w of wins) assert.ok(Math.abs(w / games - 0.25) < 0.011, `${id}: ${wins}`);
  }
});

test('odds helpers match a hand-worked case', () => {
  const p = { mask: 1 << 12, count: 1, sum: 12, plus: 0, x2: false, second: false, status: 'active', cards: [12] };
  const counts = new Array(22).fill(0);
  counts[12] = 1; counts[10] = 3;
  assert.equal(bustChance(p, counts, 4), 0.25);
  assert.deepEqual(hitOdds(p, counts, 4), { gain: 30 / 4, loss: 12 / 4 });
  const fresh = freshDeckFor(p);
  assert.equal(fresh.n, 93);
  assert.equal(fresh.counts[12], 11);
});

test('E types chase a locked-in winner; I types do not', () => {
  const setup = (type) => {
    const g = createGame([persona(type), never()], makeRng(1));
    const [me, rival] = g.players;
    Object.assign(rival, { total: 190, sum: 20, status: 'stayed' });
    Object.assign(me, { total: 150, mask: (1 << 12) | (1 << 11) | (1 << 10), count: 3, sum: 33, cards: [12, 11, 10] });
    return me.strategy.decide(g, me);
  };
  assert.equal(setup('ESTJ'), true);
  assert.equal(setup('ISTJ'), false);
});
