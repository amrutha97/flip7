// The live odds panels. Each function returns HTML for one panel, worked out
// from a single frame of a recorded game, so they update with every card.
import { FULL_DECK, FREEZE, FLIP3, SECOND, X2, PLUS, KINDS, cardLabel, plusValue } from './engine.js';
import { hitOdds } from './strategies.js';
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

const meter = (label, value, max, cls, text) => `
  <div class="meter">
    <span>${label}</span>
    <div class="meter-track"><i class="${cls}" style="width:${Math.min(100, (value / (max || 1)) * 100).toFixed(1)}%"></i></div>
    <b>${text}</b>
  </div>`;

// What one more card gains and costs on average, given the cards left.
function oneMore(frame, p) {
  const hand = { mask: p.mask, count: p.count, second: p.second, status: 'active', sum: 0, plus: 0, x2: false };
  for (const c of p.cards) {
    if (c <= 12) hand.sum += c;
    else if (c < X2) hand.plus += plusValue(c);
    else if (c === X2) hand.x2 = true;
  }
  return hitOdds(hand, frame.deck, frame.deckSize);
}

// The choice facing the player in focus: their stopping line, and what the
// odds say. `turn` is true when they are the one about to choose.
export function decisionPanel(frame, seat, name, turn) {
  const p = frame.players[seat];
  if (roundOver(frame)) return '<p class="call-note">The round is over.</p>';
  if (p.status !== 'active') return `<p class="call-note">This player ${STATUS_TEXT[p.status]}.</p>`;
  const words = turn ? { hit: 'Hits', stay: 'Stops' } : { hit: 'Would hit', stay: 'Would stop' };
  const w = p.why;
  if (!w) {
    return `<div class="verdict hit">${words.hit}</div>
      <p class="call-note">No number cards yet, so nothing can bust and the hit is automatic.</p>`;
  }
  // Rounded first, so the figures shown add up.
  const [gain, loss] = ['gain', 'loss'].map((k) => Math.round(oneMore(frame, p)[k] * 10) / 10);
  const worth = gain - loss;
  const max = Math.max(gain, loss, 0.01);
  const amount = `${Math.abs(worth).toFixed(1)} points on average`;
  const view = p.second
    ? 'A Second Chance is in hand, so this card is free.'
    : Math.abs(worth) < 0.05
      ? 'The odds call it even.'
      : `The odds ${w.hit === worth > 0 ? 'agree' : 'disagree'}: one more card would ${worth > 0 ? 'gain' : 'lose'} ${amount}.`;
  return `<div class="verdict ${w.hit ? 'hit' : 'stay'}">${w.hit ? words.hit : words.stay}</div>
    ${meter('Their line', w.have, w.need, 'gold', `${w.have} of ${w.need}`)}
    ${meter('Average gain', gain, max, 'pos', `+${gain.toFixed(1)}`)}
    ${meter('Average cost', loss, max, 'neg', `-${loss.toFixed(1)}`)}
    <p class="call-note">${view}</p>`;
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
