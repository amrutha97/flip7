// Full Flip 7 (94 cards, action cards, race to 200): one player's line against
// a field that shares another line. Writes tables.json (one summary row per
// experiment) and marginals.json (how often each round score occurred, for
// the player under test and for the rivals).
// Usage: node paper/experiments/tables.mjs [scale]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { cpus } from 'node:os';
import { writeFileSync } from 'node:fs';
import { playGame, makeRng, handScore } from '../../js/engine.js';
import { points } from '../../js/strategies.js';

const SEED = 20261228;
const TOP = 200; // no round score reaches this

function run({ players, line, field, games, seed }) {
  const table = [points(line), ...Array.from({ length: players - 1 }, () => points(field))];
  const rng = makeRng(seed);
  const m = players - 1;
  const hero = new Array(TOP).fill(0); const rival = new Array(TOP).fill(0);
  let wins = 0; let rounds = 0; let s1 = 0; let s2 = 0; let busts = 0;
  let r1 = 0; let r2 = 0; let hr = 0; let rr = 0;
  const on = (e, g) => {
    if (e.t !== 'score') return;
    const s = handScore(g.players[0]);
    s1 += s; s2 += s * s; hero[s]++; if (g.players[0].status === 'busted') busts++;
    let sum = 0; let sq = 0;
    for (let j = 1; j < players; j++) { const x = handScore(g.players[j]); rival[x]++; sum += x; sq += x * x; }
    r1 += sum; r2 += sq; hr += s * sum; rr += sum * sum - sq;
  };
  for (let i = 0; i < games; i++) {
    const r = playGame(table, rng, on);
    if (r.winner === 0) wins++;
    rounds += r.rounds;
  }
  const rate = wins / games; const mean = s1 / rounds; const sd = Math.sqrt(s2 / rounds - mean * mean);
  const rivalMean = r1 / rounds / m; const rivalSd = Math.sqrt(r2 / rounds / m - rivalMean * rivalMean);
  return {
    summary: {
      rate, se: Math.sqrt(rate * (1 - rate) / games), roundsPerGame: rounds / games,
      mean, sd, bust: busts / rounds, rivalMean, rivalSd,
      // Correlation of two players' scores in the same round.
      corrHero: (hr / rounds / m - mean * rivalMean) / (sd * rivalSd),
      corrRivals: m > 1 ? (rr / rounds / (m * (m - 1)) - rivalMean * rivalMean) / (rivalSd * rivalSd) : null,
    },
    hero, rival,
  };
}

if (!isMainThread) {
  parentPort.on('message', ({ i, job }) => parentPort.postMessage({ i, result: run(job) }));
} else {
  const games = Math.max(500, Math.round(400000 * Number(process.argv[2] ?? 1)));
  const jobs = [];
  const add = (players, line, field) => jobs.push({ players, line, field, games, seed: SEED + jobs.length * 7919 });
  for (const players of [2, 3, 4, 6, 8]) for (let line = 20; line <= 38; line++) add(players, line, 26);
  for (const players of [4, 6]) for (let line = 24; line <= 34; line++) add(players, line, 29);
  const results = new Array(jobs.length); let next = 0; let done = 0; const t0 = Date.now();
  await new Promise((resolve, reject) => {
    for (let w = 0; w < Math.min(cpus().length, jobs.length); w++) {
      const worker = new Worker(new URL(import.meta.url));
      const feed = () => { if (next < jobs.length) { worker.postMessage({ i: next, job: jobs[next] }); next++; } else worker.terminate(); };
      worker.on('error', reject);
      worker.on('message', ({ i, result }) => { results[i] = result; done++; if (done === jobs.length) resolve(); feed(); });
      feed();
    }
  });
  const rows = jobs.map((j, i) => ({ ...j, ...results[i].summary }));
  writeFileSync(new URL('./tables.json', import.meta.url), `${JSON.stringify({ seed: SEED, games, total: games * jobs.length, rows }, null, 1)}\n`);
  const trim = (a) => a.slice(0, a.findLastIndex((x) => x > 0) + 1);
  const marginals = jobs.map((j, i) => ({ players: j.players, line: j.line, field: j.field, hero: trim(results[i].hero), rival: trim(results[i].rival) }));
  writeFileSync(new URL('./marginals.json', import.meta.url), `[\n${marginals.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`);
  console.log(`${(games * jobs.length).toLocaleString()} games in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
