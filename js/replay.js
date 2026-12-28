import { playGame, makeRng, handScore, cardLabel, FREEZE } from './engine.js';

const pct = (x) => `${Math.round(x * 100)}%`;

// Plays a whole game at once and returns one frame per visible event: the
// sentence to show and a snapshot of the table at that moment.
export function recordGame(strategies, names, seed) {
  const frames = [];
  const history = [strategies.map(() => 0)]; // totals after each finished round
  let round = 0;
  let hitRisk = null; // set by a voluntary hit, read by the card that follows

  const snapshot = (g) => g.players.map((p) => ({
    cards: p.cards.slice(), status: p.status, total: p.total, hand: handScore(p),
  }));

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
      type: e.t, text, tone, round,
      seat: e.t === 'play' ? e.target : (e.seat ?? e.winner ?? -1),
      done: history.length - 1,
      players: snapshot(g),
    });
    hitRisk = null;
  };

  const result = playGame(strategies, makeRng(seed), on);
  return { frames, history, winner: result.winner, rounds: result.rounds };
}
