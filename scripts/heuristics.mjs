// Tests rules a person could actually use at the table, and writes
// data/heuristics.json for the Thesis page. Work is spread over all cores.
// Usage: node scripts/heuristics.mjs [scale]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { cpus } from 'node:os';
import { writeFileSync } from 'node:fs';
import { playGame, makeRng } from '../js/engine.js';
import { pocket, points, fromId } from '../js/strategies.js';

const SEED = 77;
// The rules in the final ladder. Values are chosen from the sweeps, then
// measured again with fresh shuffles.
const LADDER = [
  ['line25', { line: 25 }],
  ['line28', { line: 28 }],
  ['scoreboard', { line: 28, scoreboard: true }],
  ['urgent', { line: 28, scoreboard: true, urgent: 40 }],
  ['six', { line: 28, scoreboard: true, urgent: 40, six: 40 }],
];

function run({ hero, rivals, games, seed }) {
  const me = typeof hero === 'string' ? fromId(hero) : pocket(hero);
  const table = [me, ...Array.from({ length: rivals }, () => points(25))];
  const rng = makeRng(seed);
  let wins = 0; let pts = 0; let rounds = 0;
  for (let i = 0; i < games; i++) {
    const r = playGame(table, rng);
    if (r.winner === 0) wins++;
    pts += r.game.players[0].total;
    rounds += r.rounds;
  }
  const rate = wins / games;
  return { rate: +rate.toFixed(4), se: +Math.sqrt((rate * (1 - rate)) / games).toFixed(4), pointsPerRound: +(pts / rounds).toFixed(2) };
}

if (!isMainThread) {
  parentPort.on('message', ({ i, job }) => parentPort.postMessage({ i, result: run(job) }));
} else {
  const scale = Number(process.argv[2] ?? 1);
  const n = (x) => Math.max(500, Math.round(x * scale));
  const jobs = [];
  const add = (group, key, hero, rivals, games) => jobs.push({ group, key, job: { hero, rivals, games: n(games), seed: SEED + jobs.length * 1009 } });

  for (let line = 12; line <= 44; line += 2) add('line', { line }, { line }, 3, 400000);
  for (const players of [2, 3, 4, 5, 6]) {
    for (const line of [20, 23, 26, 29, 32, 35, 38]) add('tableSize', { players, line }, { line }, players - 1, 200000);
  }
  for (const line of [20, 25, 30, 35, 40, 45, 50]) add('behind', { line }, { line: 25, behind: line }, 3, 400000);
  for (const line of [10, 15, 20, 25, 30, 35]) add('ahead', { line }, { line: 25, ahead: line }, 3, 400000);
  for (const line of [25, 30, 35, 40, 45, 50, 60]) add('urgent', { line }, { line: 25, urgent: line }, 3, 400000);
  for (const line of [25, 30, 35, 40, 45]) add('six', { line }, { line: 25, six: line }, 3, 400000);
  for (const id of ['odds', 'counter', 'watcher']) add('experts', { id }, id, 3, 400000);
  for (const [name, spec] of LADDER) add('ladder', { name }, spec, 3, 1000000);

  const results = new Array(jobs.length);
  let next = 0; let done = 0;
  const t0 = Date.now();
  await new Promise((resolve, reject) => {
    for (let w = 0; w < Math.min(cpus().length, jobs.length); w++) {
      const worker = new Worker(new URL(import.meta.url));
      const feed = () => { if (next < jobs.length) { worker.postMessage({ i: next, job: jobs[next].job }); next++; } else worker.terminate(); };
      worker.on('error', reject);
      worker.on('message', ({ i, result }) => { results[i] = result; if (++done === jobs.length) resolve(); feed(); });
      feed();
    }
  });
  const out = { meta: { seed: SEED, totalGames: jobs.reduce((a, j) => a + j.job.games, 0) } };
  jobs.forEach((j, i) => { (out[j.group] ??= []).push({ ...j.key, games: j.job.games, ...results[i] }); });
  writeFileSync(new URL('../data/heuristics.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
  console.log(`${out.meta.totalGames.toLocaleString()} games in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
