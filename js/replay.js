import {
  playGame, makeRng, handScore, cardLabel, forkDeck, unseen, duplicateChance, FREEZE, SECOND,
} from './engine.js';

const pct = (x) => `${Math.round(x * 100)}%`;

// Plays a whole game at once and returns one frame per visible event: the
// sentence to show, and a snapshot of the table and the deck at that moment.
export function recordGame(strategies, names, seed) {
  const frames = [];
  const history = [strategies.map(() => 0)]; // totals after each finished round
  let round = 0;
  let event = -1; // index of the engine event being handled
  let hitRisk = null; // set by a voluntary hit, read by the card that follows

  const snapshot = (g) => {
    const u = unseen(g);
    return {
      deck: u.counts.slice(), // what a card counter knows is still to come
      deckSize: u.n,
      players: g.players.map((p) => {
        const live = p.status === 'active' && !g.roundOver;
        return {
          cards: p.cards.slice(), status: p.status, total: p.total, hand: handScore(p),
          mask: p.mask, count: p.count, second: p.second,
          risk: live ? duplicateChance(p, u.counts, u.n) : 0,
          // An empty hand cannot bust, so the rules make that hit automatic.
          why: live && p.count > 0 ? p.strategy.explain(g, p) : null,
        };
      }),
    };
  };

  const cardText = (e) => {
    const who = names[e.seat];
    const label = cardLabel(e.card);
    const start = hitRisk === null
      ? `${who} gets ${label}.`
      : `${who} hits at ${pct(hitRisk)} bust risk: ${label}.`;
    switch (e.result) {
      case 'bust': return `${start} A duplicate. Bust.`;
      case 'saved': return `${start} A duplicate, but the Second Chance absorbs it.`;
      case 'flip7': return `${start} Seven different numbers: Flip 7, and the round ends.`;
      case 'spare':
        return e.to >= 0
          ? `${start} They already hold one, so it goes to ${names[e.to]}.`
          : `${start} They already hold one and nobody can take it, so it is discarded.`;
      default: return start;
    }
  };

  const on = (e, g) => {
    event++;
    // A hit or a stay is a choice made from the position in the frame before
    // it, so that frame is told who is about to choose.
    if (e.t === 'hit' || e.t === 'stay') frames.at(-1).next = e.seat;
    if (e.t === 'hit') { hitRisk = e.risk; return; }
    const who = names[e.seat];
    let text = '';
    let tone = '';
    if (e.t === 'round') {
      round = e.round;
      text = `Round ${e.round}. ${names[e.dealer]} deals.`;
    } else if (e.t === 'card') {
      text = cardText(e);
      if (e.result === 'bust') tone = 'bad';
      if (e.result === 'flip7') tone = 'good';
    } else if (e.t === 'play') {
      const target = g.players[e.target];
      if (e.card === FREEZE) {
        text = e.target === e.seat
          ? `${who} is the last one in and has to take the Freeze, banking ${handScore(target)}.`
          : `${who} freezes ${names[e.target]}, who banks ${handScore(target)}.`;
      } else {
        text = e.target === e.seat
          ? `${who} takes the Flip Three: three cards in a row.`
          : `${who} gives the Flip Three to ${names[e.target]}: three cards in a row.`;
      }
    } else if (e.t === 'stay') {
      text = `${who} stays on ${handScore(g.players[e.seat])}. The next card was a ${pct(e.risk)} bust risk.`;
    } else if (e.t === 'score') {
      history.push(g.players.map((p) => p.total));
      const gains = g.players.map((p) => `${names[p.seat]} +${handScore(p)}`).join(', ');
      text = `Round ${e.round} is over. ${gains}.`;
    } else if (e.t === 'end') {
      text = `${names[e.winner]} wins with ${g.players[e.winner].total} points after ${g.round} rounds.`;
      tone = 'good';
    }
    frames.push({
      type: e.t, text, tone, round, event,
      seat: e.t === 'play' ? e.target : (e.seat ?? e.winner ?? -1),
      done: history.length - 1,
      next: -1, // seat of the player about to choose, if the next event is a choice
      // Where the card that was just turned ended up, for the flip animation.
      card: e.t === 'card' ? e.card : -1,
      holder: e.t !== 'card' ? -1 : e.result === 'spare' ? e.to : e.seat,
      ...snapshot(g),
    });
    hitRisk = null;
  };

  const result = playGame(strategies, makeRng(seed), on);
  return { frames, history, winner: result.winner, rounds: result.rounds, strategies, seed };
}

// Chance that each player goes on to win from the moment of a frame.
//
// The game is replayed from its seed up to that exact event, then the unseen
// part of the deck is reshuffled and play carries on to the end. Doing that
// many times gives the true odds for these players from this position. Every
// frame uses the same set of reshuffles, so the numbers move because the
// position changed and not because the dice were different.
export function winChances(record, frame, forks = 300) {
  const n = record.strategies.length;
  if (frame.type === 'end') return record.strategies.map((_, s) => (s === record.winner ? 1 : 0));
  const wins = new Array(n).fill(0);
  for (let f = 0; f < forks; f++) {
    const branch = makeRng((record.seed ^ Math.imul(f + 1, 0x9e3779b1)) >>> 0);
    let seen = -1;
    const on = (e, g) => {
      if (++seen === frame.event) { forkDeck(g, branch); g.on = null; }
    };
    const r = playGame(record.strategies, makeRng(record.seed), on);
    if (r.winner >= 0) wins[r.winner]++;
  }
  return wins.map((w) => w / forks);
}

// If this player simply kept flipping: the chance of getting through the next
// one, two and three cards, and of reaching Flip 7. Freeze and Flip Three are
// treated as blank cards, since what they do depends on who plays them.
export function survival(frame, seat, trials = 4000) {
  const p = frame.players[seat];
  const rng = makeRng(frame.event * 7919 + seat + 1);
  const pool = [];
  frame.deck.forEach((copies, card) => { for (let i = 0; i < copies; i++) pool.push(card); });
  const through = [0, 0, 0];
  let flip7 = 0;
  for (let t = 0; t < trials; t++) {
    let mask = p.mask;
    let count = p.count;
    let second = p.second;
    let left = pool.length;
    let draws = 0;
    let bust = false;
    while (count < 7 && left > 0 && !bust) {
      const j = Math.floor(rng() * left);
      const c = pool[j];
      pool[j] = pool[--left];
      pool[left] = c;
      draws++;
      if (c <= 12) {
        if (!(mask & (1 << c))) { mask |= 1 << c; count++; }
        else if (second) second = false;
        else bust = true;
      } else if (c === SECOND) {
        second = true;
      }
      if (!bust && draws <= 3) through[draws - 1]++;
    }
    if (!bust) {
      // The round ended safely before three cards were needed.
      for (let d = draws; d < 3; d++) through[d]++;
      if (count >= 7) flip7++;
    }
  }
  return { through: through.map((x) => x / trials), flip7: flip7 / trials };
}
