// Runs every experiment behind the Findings page and writes data/results.json.
// Usage: node scripts/simulate.mjs [scale]   (scale 0.05 is a quick smoke run)
import { mkdirSync, writeFileSync } from 'node:fs';
import { playGame, makeRng, handScore, unseen } from '../js/engine.js';
import {
  plainRules, personas, points, counter, never, fromId, fromProfile, hitOdds, MBTI_TYPES, CAUTION,
} from '../js/strategies.js';

const SEED = 7;
const scale = Number(process.argv[2] ?? 1);
const games = (n) => Math.max(200, Math.round(n * scale));
const TABLE = 4;

const round = (x, d = 4) => Number(x.toFixed(d));
const rate = (wins, n) => ({ rate: round(wins / n), se: round(Math.sqrt((wins / n) * (1 - wins / n) / n)) });
let unfinished = 0;

function play(table, rng, on) {
  const r = playGame(table, rng, on);
  if (r.winner < 0) unfinished++;
  return r;
}

// Pick k different entries of list, in random seat order.
function sample(list, k, rng) {
  const a = list.slice();
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rng() * (a.length - i));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a.slice(0, k);
}

// Four players all using the same rule: what does the rule earn per round?
function sameRule(make, n, seed) {
  const rng = makeRng(seed);
  let playerRounds = 0; let pts = 0; let busts = 0; let flip7s = 0; let rounds = 0;
  const on = (e, g) => {
    if (e.t !== 'score') return;
    for (const p of g.players) {
      playerRounds++;
      pts += handScore(p);
      if (p.status === 'busted') busts++;
      if (p.status === 'flip7') flip7s++;
    }
  };
  for (let i = 0; i < n; i++) rounds += play(Array.from({ length: TABLE }, make), rng, on).rounds;
  return {
    pointsPerRound: round(pts / playerRounds, 2),
    bustRate: round(busts / playerRounds),
    flip7Rate: round(flip7s / playerRounds),
    roundsPerGame: round(rounds / n, 2),
  };
}

// Random tables drawn from a roster; win rate is wins per game played.
function league(roster, n, seed) {
  const rng = makeRng(seed);
  const zero = () => new Map(roster.map((s) => [s.id, 0]));
  const wins = zero(); const seen = zero(); const pts = zero(); const rounds = zero();
  const add = (map, id, x) => map.set(id, map.get(id) + x);
  for (let i = 0; i < n; i++) {
    const table = sample(roster, TABLE, rng);
    const r = play(table, rng);
    table.forEach((s, seat) => {
      add(seen, s.id, 1);
      add(pts, s.id, r.game.players[seat].total);
      add(rounds, s.id, r.rounds);
    });
    if (r.winner >= 0) add(wins, table[r.winner].id, 1);
  }
  const perRound = (id) => round(pts.get(id) / rounds.get(id), 2);
  return { wins, seen, perRound };
}

// Seat 0 against three copies of the same opponent.
function heroRate(hero, rival, n, seed) {
  const rng = makeRng(seed);
  let wins = 0; let pts = 0; let rounds = 0;
  for (let i = 0; i < n; i++) {
    const r = play([hero, rival, rival, rival], rng);
    if (r.winner === 0) wins++;
    pts += r.game.players[0].total;
    rounds += r.rounds;
  }
  return { ...rate(wins, n), pointsPerRound: round(pts / rounds, 2) };
}

const t0 = Date.now();
const out = { meta: { seed: SEED, tableSize: TABLE } };

// 1. "Stay at N" sweep.
{
  const n = games(20000);
  out.sweep = { games: n, rows: [] };
  for (let limit = 5; limit <= 60; limit += 5) {
    out.sweep.rows.push({ limit, ...sameRule(() => points(limit), n, SEED + limit) });
  }
}

// 2. Every plain rule at a table of its own kind.
{
  const n = games(20000);
  out.sameRule = {
    games: n,
    rows: plainRules().map((s, i) => ({ id: s.id, name: s.name, ...sameRule(() => fromId(s.id), n, SEED + 100 + i) })),
  };
}

// 3. League of plain rules.
{
  const n = games(600000);
  const roster = plainRules();
  const { wins, seen, perRound } = league(roster, n, SEED + 200);
  out.league = {
    games: n,
    rows: roster
      .map((s) => ({
        id: s.id, name: s.name, blurb: s.blurb, games: seen.get(s.id),
        ...rate(wins.get(s.id), seen.get(s.id)), pointsPerRound: perRound(s.id),
      }))
      .sort((a, b) => b.rate - a.rate),
  };
}

// 4. How cautious should you be? One card counter with a caution dial against
// three neutral card counters.
{
  const n = games(150000);
  out.caution = { games: n, rows: [] };
  for (const c of [30, 40, 50, 60, 70, 80, 90, 100, 125, 150, 200, 300]) {
    out.caution.rows.push({ caution: c / 100, ...heroRate(counter(c), counter(), n, SEED + 300 + c) });
  }
}

// 5. MBTI league.
{
  const n = games(1200000);
  const roster = personas();
  const { wins, seen } = league(roster, n, SEED + 400);
  const rows = roster.map((s) => ({ type: s.id, blurb: s.blurb, games: seen.get(s.id), ...rate(wins.get(s.id), seen.get(s.id)) }));
  const letters = ['EI', 'SN', 'TF', 'JP'].map((pair, axis) => {
    const pool = (letter) => {
      let w = 0; let g = 0;
      for (const t of MBTI_TYPES) if (t[axis] === letter) { w += wins.get(t); g += seen.get(t); }
      return rate(w, g);
    };
    const a = pool(pair[0]); const b = pool(pair[1]);
    return {
      a: pair[0], b: pair[1], aRate: a.rate, bRate: b.rate,
      diff: round(a.rate - b.rate), se: round(Math.hypot(a.se, b.se)),
    };
  });
  out.mbti = { games: n, rows, letters };
}

// 6. Chance the next number card is a duplicate, by number cards already held.
{
  const n = games(30000);
  const rng = makeRng(SEED + 500);
  const draws = new Array(7).fill(0);
  const dups = new Array(7).fill(0);
  const on = (e) => {
    if (e.t !== 'card' || e.card > 12) return;
    draws[e.held]++;
    if (e.result === 'bust' || e.result === 'saved') dups[e.held]++;
  };
  for (let i = 0; i < n; i++) play(Array.from({ length: TABLE }, never), rng, on);
  out.duplicates = {
    games: n,
    rows: draws.map((d, held) => ({ held, draws: d, chance: round(dups[held] / d) })).filter((r) => r.held > 0),
  };
}

// 7. Luck and skill: how often does the better player come out on top of a
// series of k games? Ties for most wins are shared.
{
  const n = games(400000);
  const hero = fromId('watcher');
  const rival = fromId('points-25');
  const rng = makeRng(SEED + 600);
  const winners = new Int8Array(n);
  for (let i = 0; i < n; i++) winners[i] = play([hero, rival, rival, rival], rng).winner;
  const rows = [];
  for (const k of [1, 3, 5, 10, 20, 50, 100, 200]) {
    const blocks = Math.floor(n / k);
    let credit = 0;
    for (let b = 0; b < blocks; b++) {
      const w = [0, 0, 0, 0];
      for (let i = b * k; i < (b + 1) * k; i++) if (winners[i] >= 0) w[winners[i]]++;
      const top = Math.max(...w);
      if (w[0] === top) credit += 1 / w.filter((x) => x === top).length;
    }
    rows.push({ k, series: blocks, chance: round(credit / blocks) });
  }
  out.series = { games: n, hero: hero.name, rival: rival.name, rows };
}

// 8. What each habit is worth: an odds player with one habit changed, against
// three plain odds players.
{
  const n = games(150000);
  const habits = [
    ['counts', { counts: true }],
    ['scoreboard', { scoreboard: true }],
    ['bold', { caution: CAUTION.P }],
    ['careful', { caution: CAUTION.J }],
    ['gentle', { actions: 'gentle' }],
    ['tilt', { tilt: 'bolder' }],
    ['gunshy', { tilt: 'careful' }],
    ['comeback', { comeback: true }],
    ['chase7', { chase7: true }],
    ['none', {}], // control: should come out at 25%
  ];
  out.habits = {
    games: n,
    rows: habits.map(([key, spec], i) => ({ key, ...heroRate(fromProfile(spec), fromProfile({}), n, SEED + 700 + i) })),
  };
}

// 9. The hit-or-stay card: average points gained by one more card, by number
// cards held and hand total. Hands with a modifier or a Second Chance are left
// out so the grid reads cleanly.
{
  const n = games(60000);
  const BUCKET = 5;
  const COLS = 13;
  const rng = makeRng(SEED + 800);
  const grid = Array.from({ length: 6 }, () => Array.from({ length: COLS }, () => ({ n: 0, ev: 0, risk: 0 })));
  const on = (e, g) => {
    if (e.t !== 'hit') return;
    const p = g.players[e.seat];
    if (p.count === 0 || p.second || p.x2 || p.plus) return;
    const u = unseen(g);
    const { gain, loss } = hitOdds(p, u.counts, u.n);
    const cell = grid[p.count - 1][Math.min(COLS - 1, Math.floor(p.sum / BUCKET))];
    cell.n++; cell.ev += gain - loss; cell.risk += e.risk;
  };
  for (let i = 0; i < n; i++) play(Array.from({ length: TABLE }, never), rng, on);
  out.card = {
    games: n, bucket: BUCKET, columns: COLS,
    rows: grid.map((cells, i) => ({
      held: i + 1,
      cells: cells
        .map((c, col) => ({ col, n: c.n, ev: c.n ? round(c.ev / c.n, 2) : 0, risk: c.n ? round(c.risk / c.n, 3) : 0 }))
        .filter((c) => c.n >= 300),
    })),
  };
}

out.meta.unfinished = unfinished;
out.meta.totalGames = out.sweep.games * out.sweep.rows.length
  + out.sameRule.games * out.sameRule.rows.length
  + out.league.games
  + out.caution.games * out.caution.rows.length
  + out.mbti.games + out.duplicates.games + out.series.games
  + out.habits.games * out.habits.rows.length + out.card.games;
mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
writeFileSync(new URL('../data/results.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)}s, unfinished games: ${unfinished}`);
