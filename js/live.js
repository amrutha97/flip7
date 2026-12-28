// The live odds panels. Each function returns HTML for one panel, worked out
// from a single frame of a recorded game, so they update with every card.
import { FULL_DECK, FREEZE, FLIP3, SECOND, X2, PLUS, KINDS, cardLabel } from './engine.js';
import { survival } from './replay.js';
import { esc } from './charts.js';

const pc = (x) => `${Math.round(x * 100)}%`;
const STATUS_TEXT = {
  stayed: 'has banked and is out of this round',
  frozen: 'was frozen and is out of this round',
  busted: 'busted this round',
  flip7: 'hit Flip 7',
};
const SHORT = { [X2]: 'x2', [FREEZE]: 'Frz', [FLIP3]: 'F3', [SECOND]: '2nd' };
const roundOver = (frame) => frame.type === 'score' || frame.type === 'end';
const inPlay = (frame, p) => p.status === 'active' && !roundOver(frame);

// What the next card would do to this player.
function kindOf(card, p) {
  if (card <= 12) return p.mask & (1 << card) ? (p.second ? 'saved' : 'bust') : 'fresh';
  if (card <= X2) return 'bonus';
  return card === SECOND ? 'second' : 'action';
}

const KIND_LABEL = {
  bust: 'Bust', saved: 'Duplicate, absorbed', fresh: 'New number',
  bonus: 'Bonus card', second: 'Second Chance', action: 'Freeze or Flip Three',
};

// One bar split by what the next card would do, then the unseen deck as pips.
export function nextCardPanel(frame, seat) {
  const p = frame.players[seat];
  const live = inPlay(frame, p);
  const n = frame.deckSize || 1;
  const kind = (c) => (live ? kindOf(c, p) : 'none');

  let mix = '';
  if (live) {
    const share = { bust: 0, saved: 0, fresh: 0, bonus: 0, second: 0, action: 0 };
    for (let c = 0; c < KINDS; c++) share[kindOf(c, p)] += frame.deck[c] / n;
    const parts = Object.keys(share).filter((k) => share[k] > 0);
    mix = `<div class="mix">${parts.map((k) => `<i class="k-${k}" style="width:${(share[k] * 100).toFixed(2)}%" title="${KIND_LABEL[k]}: ${pc(share[k])}"></i>`).join('')}</div>
      <div class="mix-key">${parts.map((k) => `<span><i class="k-${k}"></i>${KIND_LABEL[k]} <b>${pc(share[k])}</b></span>`).join('')}</div>`;
  }

  const column = (c) => {
    const left = frame.deck[c];
    const pips = '<i class="on"></i>'.repeat(left) + '<i></i>'.repeat(FULL_DECK[c] - left);
    return `<div class="deck-col k-${kind(c)}" title="${cardLabel(c)}: ${left} of ${FULL_DECK[c]} left">
      <div class="pips">${pips}</div><span>${SHORT[c] ?? cardLabel(c)}</span></div>`;
  };
  const cols = [];
  for (let c = 0; c < KINDS; c++) {
    if (c === PLUS || c === FREEZE) cols.push('<div class="deck-gap"></div>');
    cols.push(column(c));
  }
  return `${mix}
    <div class="deck">${cols.join('')}</div>
    <p class="fine">${frame.deckSize} cards unseen. Each pip is one card still to come; hollow pips have been played.</p>`;
}

export const meter = (label, value, max, cls, text) => `
  <div class="meter">
    <span>${label}</span>
    <div class="meter-track"><i class="${cls}" style="width:${Math.min(100, (value / (max || 1)) * 100).toFixed(1)}%"></i></div>
    <b>${text}</b>
  </div>`;

// Why the player in focus hits or stays. `turn` is true when they are the one
// about to choose; otherwise this is what they would do if it were their turn.
export function decisionPanel(frame, seat, name, turn) {
  const p = frame.players[seat];
  if (roundOver(frame)) return '<p class="call-note">The round is over.</p>';
  if (p.status !== 'active') return `<p class="call-note">${esc(name)} ${STATUS_TEXT[p.status]}.</p>`;
  const w = p.why;
  const words = turn ? { hit: 'Hits', stay: 'Stays' } : { hit: 'Would hit', stay: 'Would stay' };
  if (!w) {
    return `<div class="verdict hit">${words.hit}</div>
      <p class="call-note">No number cards yet, so nothing can bust and the rules make the hit automatic.</p>`;
  }
  const verdict = w.hit === null ? ['coin', 'Coin flip'] : w.hit ? ['hit', words.hit] : ['stay', words.stay];
  let body = '';
  if (w.rule === 'odds' && !p.second) {
    const risk = w.weight * w.loss;
    const max = Math.max(w.gain, risk, 0.01);
    body = meter('Average gain', w.gain, max, 'pos', `+${w.gain.toFixed(1)}`)
      + meter('Weighted risk', risk, max, 'neg', `-${risk.toFixed(1)}`)
      + `<p class="fine">The risk is ${p.hand} points at stake, times a ${pc(w.believed)} chance of a duplicate,
         times a caution of ${w.weight.toFixed(2)}. Hits when the gain is bigger.</p>`;
  } else if (w.rule === 'points') {
    body = meter('Hand', w.have, w.need, 'gold', `${w.have} of ${Math.round(w.need)}`);
  } else if (w.rule === 'cards') {
    body = meter('Number cards', w.have, w.need, 'gold', `${w.have} of ${w.need}`);
  } else if (w.rule === 'risk') {
    body = meter('Bust risk', w.have, Math.max(w.need, w.have), w.have > w.need ? 'neg' : 'pos', `${pc(w.have)} of ${pc(w.need)}`);
  }
  const gap = Math.abs(w.believed - p.risk) >= 0.01 && !p.second && (w.rule === 'odds' || w.rule === 'risk')
    ? `<p class="fine">Working from a full deck, they put the chance of a duplicate at ${pc(w.believed)}. Counting the cards already played, it is ${pc(p.risk)}.</p>`
    : '';
  const moodNote = w.mood < 1 ? 'Playing bolder than usual right now.' : w.mood > 1 ? 'Playing tighter than usual right now.' : '';
  const notes = [w.note, moodNote].filter(Boolean).join(' ');
  return `<div class="verdict ${verdict[0]}">${verdict[1]}</div>${body}${notes ? `<p class="call-note">${esc(notes)}</p>` : ''}${gap}`;
}

// How long this player would last if they never stopped. Empty when they are
// no longer in the round.
export function survivalPanel(frame, seat) {
  const p = frame.players[seat];
  if (!inPlay(frame, p)) return '';
  const s = survival(frame, seat);
  const row = (label, x, cls) => meter(label, x, 1, cls, pc(x));
  return row('Next card', s.through[0], 'pos')
    + row('Next 2 cards', s.through[1], 'pos')
    + row('Next 3 cards', s.through[2], 'pos')
    + row('Reaches Flip 7', s.flip7, 'gold')
    + '<p class="fine">Chance of getting through without a bust. Freeze and Flip Three are counted as blank cards.</p>';
}

// One bar split between the players by their chance of winning from here.
export function winPanel(chances, names, colors) {
  const order = chances.map((x, s) => s).sort((a, b) => chances[b] - chances[a]);
  const bar = chances.map((x, s) => (x > 0 ? `<i style="width:${(x * 100).toFixed(2)}%;--k:${colors[s]}" title="${esc(names[s])}: ${pc(x)}"></i>` : '')).join('');
  const list = order.map((s) => `
    <div class="win-row"><i class="dot" style="--c:${colors[s]}"></i><span>${esc(names[s])}</span><b>${pc(chances[s])}</b></div>`).join('');
  return `<div class="mix tall">${bar}</div><div class="win-list">${list}</div>`;
}
