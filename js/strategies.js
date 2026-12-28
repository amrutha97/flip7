import {
  FULL_DECK, X2, PLUS, FREEZE, FLIP7_BONUS, TARGET,
  plusValue, handScore, unseen, bustChance,
} from './engine.js';

// ---- Odds -----------------------------------------------------------------

// Average points one more card adds (gain) and the average it costs through a
// bust (loss). Action cards count as zero.
export function hitOdds(p, counts, n) {
  if (n === 0) return { gain: 0, loss: 0 };
  const mult = p.x2 ? 2 : 1;
  let gain = 0;
  let dup = 0;
  for (let c = 0; c <= 12; c++) {
    if (p.mask & (1 << c)) dup += counts[c];
    else gain += counts[c] * (c * mult + (p.count === 6 ? FLIP7_BONUS : 0));
  }
  for (let c = PLUS; c < X2; c++) gain += counts[c] * plusValue(c);
  if (!p.x2) gain += counts[X2] * p.sum;
  return { gain: gain / n, loss: p.second ? 0 : (dup * handScore(p)) / n };
}

// A full deck minus your own cards: the odds you can work out without counting.
export function freshDeckFor(p) {
  const counts = FULL_DECK.slice();
  for (const c of p.cards) counts[c]--;
  return { counts, n: counts.reduce((a, b) => a + b, 0) };
}

// caution > 1 makes a bust weigh more than an equal gain; < 1 the reverse.
// A Second Chance makes the next card free, so it is always taken.
function wantsHit(p, view, caution = 1) {
  if (p.second) return true;
  const { gain, loss } = hitOdds(p, view.counts, view.n);
  return gain > caution * loss;
}

// Final-round logic. Returns true/false when the scoreboard settles the
// decision, or null to fall back to the odds.
function scoreboardCall(g, p) {
  const mine = p.total + handScore(p);
  let banked = 0;
  let rivalsLive = false;
  for (const q of g.players) {
    if (q === p) continue;
    if (q.status === 'active') rivalsLive = true;
    else banked = Math.max(banked, q.total + handScore(q));
  }
  // Someone has locked in a winning score: stopping short of it loses for sure.
  if (banked >= TARGET && mine < banked) return true;
  // Already over 200, ahead, and nobody is left to catch up.
  if (mine >= TARGET && mine > banked && !rivalsLive) return false;
  return null;
}

// ---- Action cards ---------------------------------------------------------

// The player with the highest key. Ties are broken at random: always taking
// the first would single out the lowest seat, most visibly at the start of a
// game when every score is level.
function maxBy(g, list, key) {
  let pick = list[0];
  let top = key(pick);
  let ties = 1;
  for (let i = 1; i < list.length; i++) {
    const k = key(list[i]);
    if (k > top) { pick = list[i]; top = k; ties = 1; }
    else if (k === top && g.rng() * ++ties < 1) pick = list[i];
  }
  return pick;
}
const minBy = (g, list, key) => maxBy(g, list, (p) => -key(p));

function quickRisk(p) {
  const view = freshDeckFor(p);
  return bustChance(p, view.counts, view.n);
}
// Rough test for "more likely than not to get through three forced cards".
const survivesThree = (p) => (1 - quickRisk(p)) ** 3 >= 0.5;

// Ruthless: use action cards to do the most damage.
export const ruthless = {
  target(g, me, action, others) {
    // Freeze whoever is ahead on the board but has little banked this round.
    if (action === FREEZE) return maxBy(g, others, (p) => p.total - handScore(p));
    // Flip Three goes to the likeliest bust; with no good victim, keep the cards.
    const victim = maxBy(g, others, quickRisk);
    if (!survivesThree(victim)) return victim;
    return survivesThree(me) ? me : victim;
  },
  gift: (g, me, takers) => minBy(g, takers, (p) => p.total),
};

// Gentle: use action cards where they hurt least.
export const gentle = {
  target(g, me, action, others) {
    // Freeze the player with the most to bank already.
    if (action === FREEZE) return maxBy(g, others, handScore);
    // Take the Flip Three yourself if you can; otherwise give it to the safest hand.
    return survivesThree(me) ? me : minBy(g, others, quickRisk);
  },
  gift: (g, me, takers) => maxBy(g, takers, handScore),
};

// ---- Plain rules ----------------------------------------------------------
// All of them use ruthless targeting, so they differ only in when they stop.

const rule = (id, name, blurb, decide) => ({ id, name, blurb, ...ruthless, decide });

export const points = (limit) => rule(
  `points-${limit}`, `Stay at ${limit}`,
  `Banks as soon as the hand is worth ${limit} points or more.`,
  (g, p) => p.second || handScore(p) < limit,
);

export const cards = (limit) => rule(
  `cards-${limit}`, `Stay at ${limit} cards`,
  `Banks after ${limit} number cards, whatever they are.`,
  (g, p) => p.second || p.count < limit,
);

export const riskCap = (percent) => rule(
  `risk-${percent}`, `${percent}% risk cap`,
  `Hits while the chance of busting is ${percent}% or less.`,
  (g, p) => { const u = unseen(g); return bustChance(p, u.counts, u.n) <= percent / 100; },
);

export const odds = () => rule(
  'odds', 'Odds player',
  'Hits when one more card gains points on average. Does not track played cards.',
  (g, p) => wantsHit(p, freshDeckFor(p)),
);

// caution is passed in hundredths so the id stays a plain string.
export const counter = (caution100 = 100) => rule(
  caution100 === 100 ? 'counter' : `counter-${caution100}`,
  caution100 === 100 ? 'Card counter' : `Card counter (caution ${caution100 / 100})`,
  'Same maths as the odds player, but tracks every card that has been played.',
  (g, p) => wantsHit(p, unseen(g), caution100 / 100),
);

export const watcher = () => rule(
  'watcher', 'Scoreboard watcher',
  'A card counter who also plays the scoreboard in the final round.',
  (g, p) => scoreboardCall(g, p) ?? wantsHit(p, unseen(g)),
);

export const never = () => rule(
  'never', 'Never stays',
  'Flip 7 or bust, every round.',
  () => true,
);

export const coin = () => rule(
  'coin', 'Coin flipper',
  'Heads hit, tails stay.',
  (g) => g.rng() < 0.5,
);

export const plainRules = () => [
  watcher(), counter(), odds(), riskCap(20), riskCap(30),
  points(15), points(20), points(25), points(30), points(35),
  cards(3), cards(4), cards(5), coin(), never(),
];

// ---- MBTI personalities ---------------------------------------------------
// A caricature, not psychology: each letter switches exactly one behaviour, so
// the simulations can measure what that behaviour is worth.

export const CAUTION = { J: 1.5, P: 1 / 1.5 };

export const TRAITS = {
  E: { short: 'Plays the table', long: 'Watches the scoreboard: chases a locked-in winner and stops once the game is won.' },
  I: { short: 'Plays own hand', long: 'Never looks at the scoreboard.' },
  S: { short: 'Counts cards', long: 'Tracks every card played, so the odds are exact.' },
  N: { short: 'Trusts the gist', long: 'Uses full-deck odds and ignores what has already been played.' },
  T: { short: 'Ruthless', long: 'Freezes the leader and hands Flip Three to whoever is likeliest to bust.' },
  F: { short: 'Gentle', long: 'Freezes whoever has the most to bank and takes Flip Three on themselves.' },
  J: { short: 'Banks early', long: 'A bust weighs 1.5 times as much as an equal gain.' },
  P: { short: 'Pushes on', long: 'A gain weighs 1.5 times as much as an equal bust.' },
};

// Laid out like the usual 4 x 4 type table.
export const MBTI_TYPES = [
  'ISTJ', 'ISFJ', 'INFJ', 'INTJ',
  'ISTP', 'ISFP', 'INFP', 'INTP',
  'ESTP', 'ESFP', 'ENFP', 'ENTP',
  'ESTJ', 'ESFJ', 'ENFJ', 'ENTJ',
];

export function persona(type) {
  const [ei, sn, tf, jp] = type;
  const caution = CAUTION[jp];
  return {
    id: type,
    name: type,
    blurb: [...type].map((l) => TRAITS[l].short).join(' · '),
    ...(tf === 'T' ? ruthless : gentle),
    decide(g, p) {
      if (ei === 'E') {
        const call = scoreboardCall(g, p);
        if (call !== null) return call;
      }
      return wantsHit(p, sn === 'S' ? unseen(g) : freshDeckFor(p), caution);
    },
  };
}

export const personas = () => MBTI_TYPES.map(persona);

// Rebuild a strategy from its id (the web worker only receives ids).
export function fromId(id) {
  if (MBTI_TYPES.includes(id)) return persona(id);
  const [kind, arg] = id.split('-');
  const n = Number(arg);
  switch (kind) {
    case 'points': return points(n);
    case 'cards': return cards(n);
    case 'risk': return riskCap(n);
    case 'counter': return counter(arg ? n : 100);
    case 'odds': return odds();
    case 'watcher': return watcher();
    case 'never': return never();
    case 'coin': return coin();
    default: throw new Error(`Unknown strategy: ${id}`);
  }
}
