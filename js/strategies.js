import {
  FULL_DECK, X2, PLUS, FREEZE, FLIP7_BONUS, TARGET,
  plusValue, handScore, unseen, bustChance, duplicateChance,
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

// ---- Profiles -------------------------------------------------------------
// Every player, from "Stay at 25" to a typed-in personality, is one of these.
// It is plain JSON, so it can be sent to the web worker.

export const DEFAULT_PROFILE = {
  stop: 'odds',        // 'odds' | 'points' | 'cards' | 'risk' | 'never' | 'coin'
  limit: 0,            // points, cards or percent, for the rules that need one
  caution: 1,          // odds rule: weight of a bust against an equal gain
  counts: false,       // tracks every card played, or assumes a full deck
  scoreboard: false,   // plays the scoreboard in the final round
  actions: 'ruthless', // 'ruthless' | 'gentle'
  tilt: null,          // 'bolder' | 'careful' in the round after a bust
  comeback: false,     // bolder when well behind, more careful when well ahead
  chase7: false,       // cannot stop with five or more number cards
};

// Mood multiplies caution: below 1 is bolder, above 1 more careful.
export const MOOD = { bolder: 0.6, careful: 1.6, behind: 0.7, ahead: 1.3, gap: 30 };
export const CHASE_FROM = 5;

function mood(g, p, pr) {
  let f = 1;
  if (pr.tilt && p.bustedLast) f *= MOOD[pr.tilt];
  if (pr.comeback) {
    let best = -Infinity;
    for (const q of g.players) if (q !== p && q.total > best) best = q.total;
    const lead = p.total - best;
    if (lead <= -MOOD.gap) f *= MOOD.behind;
    else if (lead >= MOOD.gap) f *= MOOD.ahead;
  }
  return f;
}

const viewOf = (g, p, pr) => (pr.counts ? unseen(g) : freshDeckFor(p));
// A card limit cannot be scaled smoothly, so mood moves it by one card.
const cardLimit = (limit, f) => limit + (f < 1 ? 1 : f > 1 ? -1 : 0);

// True to hit. This runs millions of times in a batch, so it allocates as
// little as it can; explainer() below gives the same answer with the reasons.
function decider(pr) {
  const moody = Boolean(pr.tilt || pr.comeback);
  return (g, p) => {
    if (pr.scoreboard) {
      const call = scoreboardCall(g, p);
      if (call !== null) return call;
    }
    if (pr.stop === 'coin') return g.rng() < 0.5;
    if (pr.stop === 'never') return true;
    if (pr.chase7 && p.count >= CHASE_FROM) return true;
    const f = moody ? mood(g, p, pr) : 1;
    switch (pr.stop) {
      case 'points': return p.second || handScore(p) < pr.limit / f;
      case 'cards': return p.second || p.count < cardLimit(pr.limit, f);
      case 'risk': {
        const u = viewOf(g, p, pr);
        return bustChance(p, u.counts, u.n) <= pr.limit / 100 / f;
      }
      default: {
        // A Second Chance makes the next card free, so it is always taken.
        if (p.second) return true;
        const u = viewOf(g, p, pr);
        const { gain, loss } = hitOdds(p, u.counts, u.n);
        return gain > pr.caution * f * loss;
      }
    }
  };
}

// The same decision as decider(), with what the player is looking at. `hit`
// is null only for the coin flipper, whose choice is not knowable in advance.
function explainer(pr) {
  return (g, p) => {
    const u = viewOf(g, p, pr);
    const out = {
      hit: null, rule: pr.stop, note: '',
      believed: duplicateChance(p, u.counts, u.n), // the bust risk this player thinks they face
      mood: 1, have: 0, need: 0, gain: 0, loss: 0, weight: 0,
    };
    const say = (rule, hit, note) => Object.assign(out, { rule, hit, note });
    if (pr.scoreboard) {
      const call = scoreboardCall(g, p);
      if (call === true) return say('scoreboard', true, 'A rival has banked a winning score, so stopping now loses.');
      if (call === false) return say('scoreboard', false, 'The game is already won, so another card can only hurt.');
    }
    if (pr.stop === 'coin') return say('coin', null, 'Flips a coin.');
    if (pr.stop === 'never') return say('never', true, 'Never stops.');
    if (pr.chase7 && p.count >= CHASE_FROM) return say('chase7', true, 'Too close to Flip 7 to stop.');
    const f = mood(g, p, pr);
    out.mood = f;
    const free = p.second ? ' Holding a Second Chance, so this card is free.' : '';
    if (pr.stop === 'points') {
      out.have = handScore(p); out.need = pr.limit / f;
      return say('points', p.second || out.have < out.need, `Banks at ${Math.round(out.need)} points.${free}`);
    }
    if (pr.stop === 'cards') {
      out.have = p.count; out.need = cardLimit(pr.limit, f);
      return say('cards', p.second || out.have < out.need, `Banks at ${out.need} number cards.${free}`);
    }
    if (pr.stop === 'risk') {
      out.have = bustChance(p, u.counts, u.n); out.need = pr.limit / 100 / f;
      return say('risk', out.have <= out.need, `Hits while the risk is ${Math.round(out.need * 100)}% or less.${free}`);
    }
    const { gain, loss } = hitOdds(p, u.counts, u.n);
    Object.assign(out, { gain, loss, weight: pr.caution * f });
    return say('odds', p.second || gain > out.weight * loss, free.trim());
  };
}

export function fromProfile(spec, meta = {}) {
  const profile = { ...DEFAULT_PROFILE, ...spec };
  return {
    id: meta.id ?? 'custom',
    name: meta.name ?? 'Custom',
    blurb: meta.blurb ?? describe(profile).join(' · '),
    profile,
    ...(profile.actions === 'gentle' ? gentle : ruthless),
    decide: decider(profile),
    explain: explainer(profile),
  };
}

// Short labels for what a profile does, in a fixed order.
export function describe(pr) {
  const out = [];
  const lean = (c) => (c < 0.55 ? 'Reckless' : c < 0.95 ? 'Leans bold' : c <= 1.05 ? 'Plays it even' : c < 2 ? 'Leans careful' : 'Very careful');
  if (pr.stop === 'points') out.push(`Banks at ${pr.limit} points`);
  else if (pr.stop === 'cards') out.push(`Banks at ${pr.limit} cards`);
  else if (pr.stop === 'risk') out.push(`Hits up to ${pr.limit}% risk`);
  else if (pr.stop === 'never') out.push('Never stops');
  else if (pr.stop === 'coin') out.push('Flips a coin');
  else out.push(lean(pr.caution));
  if (pr.stop === 'odds' || pr.stop === 'risk') out.push(pr.counts ? 'Counts cards' : 'Goes on full-deck odds');
  out.push(pr.scoreboard ? 'Watches the scoreboard' : 'Plays own hand');
  out.push(pr.actions === 'gentle' ? 'Gentle' : 'Ruthless');
  if (pr.tilt === 'bolder') out.push('Tilts after a bust');
  if (pr.tilt === 'careful') out.push('Gun-shy after a bust');
  if (pr.comeback) out.push('Presses when behind');
  if (pr.chase7) out.push('Chases Flip 7');
  return out;
}

// ---- Plain rules ----------------------------------------------------------
// All of them use ruthless targeting, so they differ only in when they stop.

const rule = (id, name, blurb, spec) => fromProfile(spec, { id, name, blurb });

export const points = (limit) => rule(
  `points-${limit}`, `Stay at ${limit}`,
  `Banks as soon as the hand is worth ${limit} points or more.`,
  { stop: 'points', limit },
);

export const cards = (limit) => rule(
  `cards-${limit}`, `Stay at ${limit} cards`,
  `Banks after ${limit} number cards, whatever they are.`,
  { stop: 'cards', limit },
);

export const riskCap = (percent) => rule(
  `risk-${percent}`, `${percent}% risk cap`,
  `Hits while the chance of busting is ${percent}% or less.`,
  { stop: 'risk', limit: percent, counts: true },
);

export const odds = () => rule(
  'odds', 'Odds player',
  'Hits when one more card gains points on average. Does not track played cards.',
  {},
);

// caution is passed in hundredths so the id stays a plain string.
export const counter = (caution100 = 100) => rule(
  caution100 === 100 ? 'counter' : `counter-${caution100}`,
  caution100 === 100 ? 'Card counter' : `Card counter (caution ${caution100 / 100})`,
  'Same maths as the odds player, but tracks every card that has been played.',
  { counts: true, caution: caution100 / 100 },
);

export const watcher = () => rule(
  'watcher', 'Scoreboard watcher',
  'A card counter who also plays the scoreboard in the final round.',
  { counts: true, scoreboard: true },
);

export const never = () => rule('never', 'Never stays', 'Flip 7 or bust, every round.', { stop: 'never' });

export const coin = () => rule('coin', 'Coin flipper', 'Heads hit, tails stay.', { stop: 'coin' });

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

export const mbtiProfile = ([ei, sn, tf, jp]) => ({
  scoreboard: ei === 'E',
  counts: sn === 'S',
  actions: tf === 'T' ? 'ruthless' : 'gentle',
  caution: CAUTION[jp],
});

export const persona = (type) => fromProfile(mbtiProfile(type), {
  id: type,
  name: type,
  blurb: [...type].map((l) => TRAITS[l].short).join(' · '),
});

export const personas = () => MBTI_TYPES.map(persona);

// Rebuild a named strategy from its id.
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

