// Flip 7 rules engine. No DOM and no Node APIs, so the page, the web worker
// and the batch script all run exactly the same game.

// Card codes: 0-12 are number cards, 13-17 are +2..+10, then x2 and the actions.
export const PLUS = 13;
export const X2 = 18;
export const FREEZE = 19;
export const FLIP3 = 20;
export const SECOND = 21;
export const KINDS = 22;

// Copies of each card in the 94-card deck. Number n has n copies; 0 has one.
export const FULL_DECK = [
  1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
  1, 1, 1, 1, 1,
  1,
  3, 3, 3,
];
export const DECK_SIZE = FULL_DECK.reduce((a, b) => a + b, 0);
export const TARGET = 200;
export const FLIP7_BONUS = 15;
const MAX_ROUNDS = 500;

export const plusValue = (card) => (card - PLUS + 1) * 2;

export function cardLabel(card) {
  if (card <= 12) return String(card);
  if (card < X2) return `+${plusValue(card)}`;
  return { [X2]: 'x2', [FREEZE]: 'Freeze', [FLIP3]: 'Flip Three', [SECOND]: 'Second Chance' }[card];
}

// mulberry32: small, fast, and the same sequence in every JS runtime.
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A strategy is { decide(g, p) -> true to hit, target(g, me, action, others),
// gift(g, me, others) }. See strategies.js.
export function createGame(strategies, rng) {
  const g = {
    rng,
    on: null, // optional listener: on(event, game)
    round: 0,
    dealer: 0,
    deck: [],
    pos: 0,
    left: new Array(KINDS).fill(0), // cards still in the draw pile, by kind
    discard: FULL_DECK.slice(),
    inPlay: new Array(KINDS).fill(0),
    roundOver: false,
    players: strategies.map((strategy, seat) => ({
      seat, strategy, total: 0,
      mask: 0, count: 0, sum: 0, plus: 0, x2: false, second: false,
      status: 'active', cards: [], bustedLast: false,
    })),
  };
  reshuffle(g);
  return g;
}

function reshuffle(g) {
  const deck = [];
  for (let c = 0; c < KINDS; c++) {
    for (let i = 0; i < g.discard[c]; i++) deck.push(c);
    g.left[c] = g.discard[c];
    g.discard[c] = 0;
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(g.rng() * (i + 1));
    const t = deck[i]; deck[i] = deck[j]; deck[j] = t;
  }
  g.deck = deck;
  g.pos = 0;
}

// Branch into a different future from this exact moment: the cards still in
// the draw pile are put in a new random order, and every later random choice
// comes from the new generator. Everything already on the table is kept.
export function forkDeck(g, rng) {
  for (let i = g.deck.length - 1; i > g.pos; i--) {
    const j = g.pos + Math.floor(rng() * (i - g.pos + 1));
    const t = g.deck[i]; g.deck[i] = g.deck[j]; g.deck[j] = t;
  }
  g.rng = rng;
}

// Put a known sequence on top of the deck (tests).
export function stackDeck(g, cards) {
  g.deck = cards.slice();
  g.pos = 0;
  g.left.fill(0);
  g.discard.fill(0);
  for (const c of cards) g.left[c]++;
}

function draw(g) {
  if (g.pos >= g.deck.length) reshuffle(g);
  if (g.deck.length === 0) return -1; // every card is already on the table
  const c = g.deck[g.pos++];
  g.left[c]--;
  g.inPlay[c]++;
  return c;
}

// What a perfect card counter knows about the next draw.
export function unseen(g) {
  const n = g.deck.length - g.pos;
  if (n > 0) return { counts: g.left, n };
  return { counts: g.discard, n: g.discard.reduce((a, b) => a + b, 0) };
}

// Chance the next card is a number this player already holds.
export function duplicateChance(p, counts, n) {
  if (n === 0) return 0;
  let bad = 0;
  for (let c = 0; c <= 12; c++) if (p.mask & (1 << c)) bad += counts[c];
  return bad / n;
}

// A duplicate only busts a player who has no Second Chance to spend.
export function bustChance(p, counts, n) {
  return p.second ? 0 : duplicateChance(p, counts, n);
}

// x2 doubles the number cards only; the + cards and the Flip 7 bonus are added after.
export function handScore(p) {
  if (p.status === 'busted') return 0;
  return p.sum * (p.x2 ? 2 : 1) + p.plus + (p.count >= 7 ? FLIP7_BONUS : 0);
}

function resolveAction(g, actor, action) {
  const others = g.players.filter((p) => p !== actor && p.status === 'active');
  // With nobody else left in the round, the card has to be played on yourself.
  const target = others.length ? actor.strategy.target(g, actor, action, others) : actor;
  if (action === FREEZE) target.status = 'frozen';
  if (g.on) g.on({ t: 'play', seat: actor.seat, card: action, target: target.seat }, g);
  if (action === FREEZE) return;

  const deferred = [];
  for (let i = 0; i < 3 && target.status === 'active' && !g.roundOver; i++) {
    dealTo(g, target, deferred);
  }
  // Actions found during a Flip Three wait until all three cards are out, and
  // are lost if the player busted.
  for (const a of deferred) {
    if (target.status !== 'active' || g.roundOver) break;
    resolveAction(g, target, a);
  }
}

export function dealTo(g, p, deferred = null) {
  const c = draw(g);
  if (c < 0) { g.roundOver = true; return; }
  const held = p.count;
  let result;
  let to = -1;
  if (c <= 12) {
    if (p.mask & (1 << c)) {
      if (p.second) {
        p.second = false;
        p.cards.splice(p.cards.indexOf(SECOND), 1);
        result = 'saved';
      } else {
        p.status = 'busted';
        p.cards.push(c);
        result = 'bust';
      }
    } else {
      p.mask |= 1 << c;
      p.count++;
      p.sum += c;
      p.cards.push(c);
      result = 'number';
      if (p.count === 7) {
        p.status = 'flip7';
        g.roundOver = true;
        result = 'flip7';
      }
    }
  } else if (c <= X2) {
    if (c === X2) p.x2 = true;
    else p.plus += plusValue(c);
    p.cards.push(c);
    result = 'modifier';
  } else if (c === SECOND) {
    if (!p.second) {
      p.second = true;
      p.cards.push(c);
      result = 'second';
    } else {
      // You can hold only one. A spare goes to another active player without
      // one, or is discarded if nobody can take it.
      result = 'spare';
      const takers = g.players.filter((q) => q !== p && q.status === 'active' && !q.second);
      if (takers.length) {
        const q = p.strategy.gift(g, p, takers);
        q.second = true;
        q.cards.push(SECOND);
        to = q.seat;
      }
    }
  } else {
    result = 'action';
  }
  if (g.on) g.on({ t: 'card', seat: p.seat, card: c, result, held, to }, g);
  if (result === 'action') {
    if (deferred) deferred.push(c);
    else resolveAction(g, p, c);
  }
}

export function playRound(g, dealer) {
  const n = g.players.length;
  g.round++;
  g.dealer = dealer;
  g.roundOver = false;
  for (const p of g.players) {
    p.bustedLast = p.status === 'busted';
    p.mask = 0; p.count = 0; p.sum = 0; p.plus = 0;
    p.x2 = false; p.second = false; p.status = 'active'; p.cards = [];
  }
  if (g.on) g.on({ t: 'round', round: g.round, dealer }, g);

  // Opening deal: one card each, starting left of the dealer. Actions resolve
  // on the spot, so a player can be frozen before they get a card.
  for (let i = 1; i <= n && !g.roundOver; i++) {
    const p = g.players[(dealer + i) % n];
    if (p.status === 'active') dealTo(g, p);
  }

  while (!g.roundOver && g.players.some((p) => p.status === 'active')) {
    for (let i = 1; i <= n && !g.roundOver; i++) {
      const p = g.players[(dealer + i) % n];
      if (p.status !== 'active') continue;
      let risk = 0;
      if (g.on) { const u = unseen(g); risk = bustChance(p, u.counts, u.n); }
      // With no number cards a hit cannot bust, so nobody stays on an empty hand.
      if (p.count === 0 || p.strategy.decide(g, p)) {
        if (g.on) g.on({ t: 'hit', seat: p.seat, risk }, g);
        dealTo(g, p);
      } else {
        p.status = 'stayed';
        if (g.on) g.on({ t: 'stay', seat: p.seat, risk }, g);
      }
    }
  }

  for (const p of g.players) p.total += handScore(p);
  // Used cards stay out of the deck until it runs dry.
  for (let c = 0; c < KINDS; c++) { g.discard[c] += g.inPlay[c]; g.inPlay[c] = 0; }
  if (g.on) g.on({ t: 'score', round: g.round }, g);
}

// Plays rounds until someone has 200 or more and leads outright. A tie at the
// top plays another round with everyone.
export function playGame(strategies, rng, on = null) {
  const g = createGame(strategies, rng);
  g.on = on;
  let dealer = Math.floor(rng() * strategies.length);
  while (g.round < MAX_ROUNDS) {
    playRound(g, dealer);
    dealer = (dealer + 1) % strategies.length;
    let best = -1;
    let winner = -1;
    let tied = false;
    for (const p of g.players) {
      if (p.total > best) { best = p.total; winner = p.seat; tied = false; }
      else if (p.total === best) tied = true;
    }
    if (best >= TARGET && !tied) {
      if (on) on({ t: 'end', winner }, g);
      return { winner, rounds: g.round, game: g };
    }
  }
  return { winner: -1, rounds: g.round, game: g };
}
