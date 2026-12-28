// Turns a plain-English description of a player into a profile.
//
// This is phrase matching, not a language model: the site is static, so there
// is nowhere safe to keep an API key. Every phrase it acts on is reported back
// so the reader can see exactly what was understood.
import { DEFAULT_PROFILE, MBTI_TYPES, CAUTION, mbtiProfile } from './strategies.js';

const BOLD = CAUTION.P; // the same lean the MBTI "P" uses
const CAREFUL = CAUTION.J;

// Within a group the first matching pattern wins, so negations come first.
const STOP = [
  [/\b(never|won't|doesn't|does not|refuses to) (stops?|stays?|banks?|quits?|folds?)\b|\balways hits?\b|flip 7 or bust|\ball[- ]in\b|all the way every/, { stop: 'never' }],
  [/\bcoin\b|\brandom(ly)?\b|\bno (plan|strategy|idea|clue)\b|\bclueless\b|\bchaotic\b|on a whim/, { stop: 'coin' }],
  [/(\d{1,2})\s*(%|percent)/, (m) => ({ stop: 'risk', limit: clamp(Number(m[1]), 1, 95) })],
  [/\b([1-6]|one|two|three|four|five|six)\s+(number\s+)?cards?\b/, (m) => ({ stop: 'cards', limit: WORDS[m[1]] ?? Number(m[1]) })],
  [/(\d{1,3})\s*(points?|pts?)\b/, (m) => ({ stop: 'points', limit: clamp(Number(m[1]), 1, 150) })],
  [/\b(stays?|stops?|banks?|quits?) (at|on|around|near) (\d{1,3})\b/, (m) => ({ stop: 'points', limit: clamp(Number(m[3]), 1, 150) })],
];
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

const COUNTS = [
  [/(doesn't|does not|never|can't|cannot|won't|not|no) (count|track|remember|keep track)|without (counting|tracking)|forgetful|\bgut\b|instinct|intuiti|\bvibes?\b|by feel|\bhunch|trusts? the gist|full[- ]deck odds/, { counts: false }],
  [/count(s|ing)? (the |every |all |all the )?cards?|card[- ]count|(tracks?|remembers?|memori[sz]es?|watches) (every|all|the|each|which) (the )?(cards?|discards?)|keeps? track|photographic|sharp memory|knows what's left/, { counts: true }],
];

const SCOREBOARD = [
  [/own (hand|game|cards|little world)|(ignores?|never (looks?|checks?|watches)|doesn't (look|watch|check|care about)|oblivious to) (at )?(the )?(score|scoreboard|others|table|everyone|standings)|head down|in (their|his|her) own world/, { scoreboard: false }],
  [/scoreboard|(watch(es)?|eyes?|reads?|tracks?|checks?|knows?|aware of|mindful of) (the )?(scores?|table|room|leader|standings|others|opponents|rivals)|plays? the table|plays? to win|endgame|final round|competitive/, { scoreboard: true }],
];

// Several of these can match; the strongest word on each side is kept and the
// result is their geometric mean, so "bold but careful" lands near even.
const NERVE = [
  [/reckless|daredevil|fearless|\bwild\b|yolo|adrenaline|thrill|greedy|gambl|degenerate|loves? (the )?risk|lives? dangerously|no fear|maniac/, 0.5, 'bold'],
  [/\bbold\b|aggressive|brave|confident|optimis|pushes on|pushy|risk[- ]taker|ambitious|daring|hungry|impatient|cocky|swings? big/, BOLD, 'bold'],
  [/timid|nervous|anxious|scared|fearful|terrified|afraid|hates? (to lose|losing|risk|busting)|paranoid|worrier|skittish|jumpy|(very|extremely|super) (careful|cautious)/, 2.5, 'careful'],
  [/careful|cautious|prudent|conservative|sensible|steady|patient|disciplined|risk[- ]averse|\bsafe\b|banks? early|modest|measured/, CAREFUL, 'careful'],
  [/balanced|rational|by the (odds|numbers|book|math)|calculated|mathematical|logical|optimal|expected value|even[- ]keeled|level[- ]headed|neutral/, 1, 'even'],
];

const ACTIONS = [
  [/gentle|\bkind\b|\bnice\b|friendly|polite|generous|merciful|diplomat|peace|harmless|\bsoft\b|sweet|(never|doesn't|won't|wouldn't) (attack|hurt|target|pick on)|pacifist|considerate|\bwarm\b/, { actions: 'gentle' }],
  [/ruthless|cutthroat|\bmean\b|merciless|vicious|shark|savage|attacks?|targets? the leader|spiteful|vengeful|cold[- ]blooded|killer|no mercy|brutal|for the throat|punish/, { actions: 'ruthless' }],
];

const TILT = [
  [/gun[- ]shy|once bitten|shaken|loses? (their|his|her) nerve|rattled|spooked|retreats?/, { tilt: 'careful' }],
  [/\btilt|chases? (their |his |her )?loss|doubles? down|revenge|hot[- ]?head|temper|sore loser|frustrat|sees? red|steams?\b/, { tilt: 'bolder' }],
];

const COMEBACK = [
  [/comeback|when (they're |they are |he's |she's )?(behind|losing|trailing)|catch(es|ing)? up|(protects?|sits? on|guards?) (a|the|their|his|her) lead|front[- ]?runner|nothing to lose/, { comeback: true }],
];

const CHASE7 = [
  [/can't resist|so close|(goes?|going|reach(es)?) for (the )?(flip 7|seven|bonus|glory|jackpot)|chases? (the )?(flip 7|seven|bonus|dream|jackpot)|\bdream(s|er)?\b|flip 7 (fever|hunter|chaser)|loves? (the )?(flip 7|bonus)/, { chase7: true }],
];

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

function first(text, group) {
  for (const [re, patch] of group) {
    const m = text.match(re);
    if (m) return { patch: typeof patch === 'function' ? patch(m) : patch, quote: m[0] };
  }
  return null;
}

// Returns the profile and, for each part of it, the phrase it came from.
export function parsePrompt(raw) {
  const text = String(raw).toLowerCase().replace(/[\u2018\u2019]/g, "'");
  const profile = { ...DEFAULT_PROFILE };
  const from = {}; // part of the profile -> the words that set it

  const type = MBTI_TYPES.find((t) => new RegExp(`\\b${t}\\b`, 'i').test(text));
  if (type) {
    Object.assign(profile, mbtiProfile(type));
    for (const key of ['scoreboard', 'counts', 'actions', 'caution']) from[key] = type;
  }

  const apply = (key, group) => {
    const hit = first(text, group);
    if (!hit) return;
    Object.assign(profile, hit.patch);
    from[key] = hit.quote;
  };
  apply('stop', STOP);
  apply('counts', COUNTS);
  apply('scoreboard', SCOREBOARD);
  apply('actions', ACTIONS);
  apply('tilt', TILT);
  apply('comeback', COMEBACK);
  if (profile.stop !== 'never') apply('chase7', CHASE7);

  const sides = {};
  for (const [re, value, side] of NERVE) {
    const m = text.match(re);
    if (m && !sides[side]) sides[side] = { value, quote: m[0] };
  }
  const found = Object.values(sides);
  if (found.length) {
    profile.caution = found.length === 1
      ? found[0].value
      : Math.exp(found.reduce((a, s) => a + Math.log(s.value), 0) / found.length);
    from.caution = found.map((s) => s.quote).join(', ');
  }

  return { profile, from, type: type ?? null };
}

// What to show under a prompt: one chip per part of the profile, saying
// whether the prompt set it or it was left at the default.
export function chips(profile, from) {
  const out = [];
  const add = (key, text) => out.push({ text, quote: from[key] ?? null });
  const lean = (c) => (c < 0.55 ? 'Reckless' : c < 0.95 ? 'Leans bold' : c <= 1.05 ? 'Plays it even' : c < 2 ? 'Leans careful' : 'Very careful');
  const byOdds = profile.stop === 'odds';

  if (profile.stop === 'points') add('stop', `Banks at ${profile.limit} points`);
  else if (profile.stop === 'cards') add('stop', `Banks at ${profile.limit} cards`);
  else if (profile.stop === 'risk') add('stop', `Hits up to ${profile.limit}% risk`);
  else if (profile.stop === 'never') add('stop', 'Never stops');
  else if (profile.stop === 'coin') add('stop', 'Flips a coin');
  else add('caution', lean(profile.caution));

  if (byOdds || profile.stop === 'risk') add('counts', profile.counts ? 'Counts cards' : 'Full-deck odds');
  add('scoreboard', profile.scoreboard ? 'Watches the scoreboard' : 'Plays own hand');
  add('actions', profile.actions === 'gentle' ? 'Gentle with actions' : 'Ruthless with actions');
  if (profile.tilt === 'bolder') add('tilt', 'Tilts after a bust');
  if (profile.tilt === 'careful') add('tilt', 'Gun-shy after a bust');
  if (profile.comeback) add('comeback', 'Presses when behind');
  if (profile.chase7) add('chase7', 'Chases Flip 7');
  return out;
}

// ---- Vocabulary -----------------------------------------------------------
// What a description can change, with example phrases. The Playbook prints
// this table, and the tests check that every example sets what it claims to.

export const VOCAB = [
  {
    dial: 'Stopping rule',
    does: 'Banks at a points total, at a number of cards or at a bust-risk cap; never stops; or flips a coin. With none of these, the player weighs the average gain against the average loss.',
    examples: [
      ['stays at 25 points', { stop: 'points', limit: 25 }],
      ['stops at 3 cards', { stop: 'cards', limit: 3 }],
      ['hits while the risk is 25% or less', { stop: 'risk', limit: 25 }],
      ['never stops', { stop: 'never' }],
      ['flips a coin', { stop: 'coin' }],
    ],
  },
  {
    dial: 'Nerve',
    does: `How heavily a bust weighs against an equal gain: 0.5 for reckless, ${BOLD.toFixed(2)} for bold, 1 for even, ${CAREFUL} for careful and 2.5 for timid.`,
    examples: [
      ['fearless', { caution: 0.5 }],
      ['bold', { caution: BOLD }],
      ['by the numbers', { caution: 1 }],
      ['careful', { caution: CAREFUL }],
      ['nervous', { caution: 2.5 }],
    ],
  },
  {
    dial: 'Card counting',
    does: 'Tracks the cards already played, or assumes a full deck every time.',
    examples: [['counts cards', { counts: true }], ['plays on instinct', { counts: false }]],
  },
  {
    dial: 'Scoreboard',
    does: 'Uses the two final-round rules, or never looks at the scores.',
    examples: [['watches the scoreboard', { scoreboard: true }], ['plays their own hand', { scoreboard: false }]],
  },
  {
    dial: 'Action cards',
    does: 'Ruthless or gentle with Freeze, Flip Three and a spare Second Chance.',
    examples: [['ruthless', { actions: 'ruthless' }], ['kind', { actions: 'gentle' }]],
  },
  {
    dial: 'After a bust',
    does: 'Bolder or more careful for the next round.',
    examples: [['goes on tilt', { tilt: 'bolder' }], ['gun-shy', { tilt: 'careful' }]],
  },
  {
    dial: 'Behind and ahead',
    does: 'Bolder when well behind the leader, more careful when well ahead.',
    examples: [['takes more risk when behind', { comeback: true }], ['sits on a lead', { comeback: true }]],
  },
  {
    dial: 'Flip 7',
    does: 'Cannot stop once holding five number cards.',
    examples: [["can't resist going for Flip 7", { chase7: true }]],
  },
  {
    dial: 'MBTI code',
    does: 'Sets four dials at once: E or I for the scoreboard, S or N for card counting, T or F for action cards, J or P for nerve.',
    examples: [['ENTJ', { scoreboard: true, counts: false, actions: 'ruthless', caution: CAREFUL }]],
  },
];

// ---- Presets --------------------------------------------------------------

const LETTER_TEXT = {
  E: 'Watches the scoreboard.', I: 'Plays their own hand.',
  S: 'Counts cards.', N: 'Goes on gut feel for the odds.',
  T: 'Ruthless with action cards.', F: 'Gentle with action cards.',
  J: 'Careful, and banks early.', P: 'Pushes on.',
};

export const PRESETS = [
  { group: 'Characters', name: 'The Shark', prompt: 'Counts every card and watches the scoreboard. Bold, and ruthless with action cards.' },
  { group: 'Characters', name: 'The Accountant', prompt: 'Counts every card and plays strictly by the numbers. Keeps to their own hand and is gentle with action cards.' },
  { group: 'Characters', name: 'The Daredevil', prompt: 'Fearless. Never stops: it is Flip 7 or bust.' },
  { group: 'Characters', name: 'The Worrier', prompt: 'Nervous about busting and kind to everyone. Plays their own hand.' },
  { group: 'Characters', name: 'The Hothead', prompt: 'Aggressive and ruthless. Goes on tilt after a bust and doubles down.' },
  { group: 'Characters', name: 'The Dreamer', prompt: "Plays on instinct and can't resist going for Flip 7 when it gets close. Friendly with action cards." },
  { group: 'Characters', name: 'The Comeback Kid', prompt: 'Watches the scoreboard. Sits on a lead, and takes more risk when behind.' },
  { group: 'Characters', name: 'Grandma', prompt: 'Sensible and kind. Stays at 20 points.' },
  { group: 'Characters', name: 'The Rookie', prompt: 'New to the game. Stops at 3 cards, whatever they are.' },
  { group: 'Characters', name: 'Coin Flipper', prompt: 'No plan at all. Flips a coin every turn.' },
  { group: 'Rules of thumb', name: 'Stay at 25', prompt: 'Stays at 25 points.' },
  { group: 'Rules of thumb', name: 'Risk cap', prompt: 'Counts cards and hits while the bust risk is 25% or less.' },
  { group: 'Rules of thumb', name: 'Odds player', prompt: 'Plays by the odds without counting cards.' },
  ...MBTI_TYPES.map((type) => ({
    group: 'MBTI types',
    name: type,
    prompt: `${type}. ${[...type].map((l) => LETTER_TEXT[l]).join(' ')}`,
  })),
];
