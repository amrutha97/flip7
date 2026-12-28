// Compares the theory with exact.json, tables.json and marginals.json, and
// writes the plot data in paper/data/. Nothing here is fitted to a win rate.
// Usage: node paper/experiments/analyse.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { hitOdds, freshDeckFor } from '../../js/strategies.js';
import { handOf } from '../../js/theory.js';
import { normalWin, crossings, race, beat, convPower } from './lib.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)));
const ex = read('./exact.json'); const tb = read('./tables.json'); const mg = read('./marginals.json');
const dir = new URL('../data/', import.meta.url); mkdirSync(dir, { recursive: true });
const save = (name, head, rows) => writeFileSync(new URL(name, dir), `${head}\n${rows.map((r) => r.join(' ')).join('\n')}\n`);
const summary = {};

// 0. The 680 rule against the engine's own arithmetic, over every hand.
{
  let bad = 0; let n = 0;
  for (let m = 1; m < 8192; m++) {
    const cards = []; for (let c = 0; c <= 12; c++) if (m & (1 << c)) cards.push(c);
    if (cards.length > 5) continue;
    const p = handOf(cards); const v = freshDeckFor(p); const { gain, loss } = hitOdds(p, v.counts, v.n);
    const pos = cards.filter((c) => c > 0); const H = p.sum; const Q = pos.reduce((a, c) => a + c * c, 0);
    n++; if ((gain - loss > 1e-9) !== (H * (H - pos.length - 1) + Q < 680)) bad++;
  }
  console.log(`680 rule: ${bad} disagreements in ${n} hands`);
}

// 1. Exact fixed-horizon contests with the number deck: the formula and the
// normal approximation against the exact best reply.
{
  const law = new Map(ex.laws.map((l) => [l.L, l])); const base = law.get(ex.L0);
  let hit = 0; let near = 0;
  for (const r of ex.horizon) {
    let b = { v: -1 };
    for (const l of ex.laws) { const v = normalWin(r.n, r.R, l.mu, l.sd, base.mu, base.sd); if (v > b.v) b = { L: l.L, v }; }
    r.gauss = b.L; if (b.L === r.reply) hit++; if (Math.abs(b.L - r.reply) <= 1) near++;
  }
  console.log(`horizon: normal-approximation line equals exact in ${hit}/${ex.horizon.length}, within one in ${near}`);
  for (const n of [2, 3, 4, 6, 10]) save(`horizon-${n}.dat`, 'x exact formula', ex.horizon.filter((r) => r.n === n && r.R >= 10).map((r) => [1 / Math.sqrt(r.R), r.replySmooth, r.predicted]));
}

// 2. Exact races to a target T with the number deck.
{
  console.log('\nrace to T (number deck): best reply to rivals at the scoring line');
  console.log(' T     R   n  formula  by lot  by total');
  for (const r of ex.targets) console.log(`${String(r.T).padStart(5)} ${r.R.toFixed(1).padStart(5)} ${String(r.n).padStart(3)}  ${r.predicted.toFixed(2)}   ${r.fairSmooth.toFixed(2)}   ${r.replySmooth.toFixed(2)}`);
  for (const n of [2, 3, 4, 6, 10]) save(`target-${n}.dat`, 'x total lot formula', ex.targets.filter((r) => r.n === n && r.T >= 200).map((r) => [1 / Math.sqrt(r.R), r.replySmooth, r.fairSmooth, r.predicted]));
}

// 3. The full game. Three predictions of the simulated win rate, each using
// only how one player's round scores are distributed:
//   normal   the normal approximation over the mean number of rounds;
//   horizon  independent players, exact, over a fixed number of rounds;
//   indep    independent players, exact, racing to 200.
const norm = (a) => { const s = a.reduce((x, y) => x + y, 0); return Float64Array.from(a, (x) => x / s); };
// Quadratic least squares on lines within 5 of the maximum.
const peakOf = (lines, ys) => {
  const top = lines[ys.indexOf(Math.max(...ys))]; const pts = lines.map((L, i) => [L - top, ys[i]]).filter(([d]) => Math.abs(d) <= 5);
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; const B = [0, 0, 0];
  for (const [d, y] of pts) { const v = [1, d, d * d]; for (let i = 0; i < 3; i++) { B[i] += v[i] * y; for (let j = 0; j < 3; j++) A[i][j] += v[i] * v[j]; } }
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) { const f = A[j][i] / A[i][i]; for (let k = 0; k < 3; k++) A[j][k] -= f * A[i][k]; B[j] -= f * B[i]; }
  const c = B[2] / A[2][2]; const b = (B[1] - A[1][2] * c) / A[1][1]; return { top, peak: top - b / (2 * c) };
};
const rms = (a, b) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0) / a.length);
summary.full = [];
console.log('\nfull game');
for (const field of [26, 29]) for (const n of [2, 3, 4, 6, 8]) {
  const rows = tb.rows.filter((r) => r.field === field && r.players === n); if (!rows.length) continue;
  const base = rows.find((r) => r.line === field); const R = base.roundsPerGame;
  const lines = rows.map((r) => r.line); const sim = rows.map((r) => r.rate);
  const normal = rows.map((r) => normalWin(n, R, r.mean, r.sd, base.mean, base.sd));
  const indep = []; const lot = []; const horizon = [];
  for (const r of rows) {
    const m = mg.find((x) => x.players === n && x.field === field && x.line === r.line);
    const h = norm(m.hero); const v = norm(m.rival);
    const A = crossings(h, 200, 200); const B = crossings(v, 200, 200);
    indep.push(race(A, B, n)); lot.push(race(A, B, n, true));
    const lo = Math.floor(R); const w = R - lo;
    horizon.push((1 - w) * beat(convPower(h, lo), convPower(v, lo), n) + w * beat(convPower(h, lo + 1), convPower(v, lo + 1), n));
  }
  const at = rows[sim.indexOf(Math.max(...sim))];
  // How often two or more of n independent players at the field's line first
  // reach 200 in the same, final, round.
  let shared = 0;
  {
    const C = crossings(norm(mg.find((x) => x.players === n && x.field === field && x.line === field).rival), 200, 200);
    C.forEach((c, r) => { const u0 = r ? C[r - 1].u : 1; shared += u0 ** n - c.u ** n - n * (u0 - c.u) * c.u ** (n - 1); });
  }
  const row = {
    shared,
    field, n, R, meanPeak: peakOf(lines, rows.map((r) => r.mean)).peak,
    sim: peakOf(lines, sim), normal: peakOf(lines, normal), horizon: peakOf(lines, horizon), lot: peakOf(lines, lot), indep: peakOf(lines, indep),
    rmsNormal: 100 * rms(sim, normal), rmsHorizon: 100 * rms(sim, horizon), rmsIndep: 100 * rms(sim, indep),
    maxIndep: 100 * Math.max(...sim.map((x, i) => Math.abs(x - indep[i]))),
    best: at.line, bestRate: at.rate, bestSe: at.se, bestBust: at.bust, baseRate: base.rate,
    corrHero: rows.reduce((a, r) => a + r.corrHero, 0) / rows.length,
    corrRivals: n > 2 ? rows.reduce((a, r) => a + r.corrRivals, 0) / rows.length : null,
  };
  summary.full.push(row);
  const f = (x) => x.toFixed(2);
  console.log(`field ${field} n=${n} R=${f(R)} | scoring peak ${f(row.meanPeak)} | winning peak: normal ${f(row.normal.peak)} horizon ${f(row.horizon.peak)} race-by-lot ${f(row.lot.peak)} race ${f(row.indep.peak)} sim ${f(row.sim.peak)} (best ${at.line}: ${(100 * at.rate).toFixed(2)}% vs ${(100 * base.rate).toFixed(2)}%)`
    + ` | shared finish ${(100 * shared).toFixed(1)}%`
    + ` | rms pp: normal ${f(row.rmsNormal)} horizon ${f(row.rmsHorizon)} race ${f(row.rmsIndep)} (max ${f(row.maxIndep)}) | corr ${row.corrHero.toFixed(4)} ${row.corrRivals === null ? '' : row.corrRivals.toFixed(4)}`);
  save(`table-${field}-${n}.dat`, 'line sim normal indep mean sd', rows.map((r, i) => [r.line, r.rate * n, normal[i] * n, indep[i] * n, r.mean, r.sd]));
}

// 4. Bust rates against deck size.
save('bust-exact.dat', 'M bust ratio', ex.decks.map((d) => [d.M, d.bust, d.ratio]));
for (const a of [0.5, 1, 2]) save(`bust-${a * 10}.dat`, 'M bust ratio', ex.big.filter((d) => d.alpha === a).map((d) => [d.M, d.bust, d.ratio]));
save('laws.dat', 'L mu sd bust', ex.laws.map((l) => [l.L, l.mu, l.sd, l.bust]));
console.log(`\nkappa: ${ex.kappa.map((k) => `${k.n}: ${k.kappa.toFixed(4)}`).join('  ')}`);
writeFileSync(new URL('./summary.json', import.meta.url), `${JSON.stringify(summary, null, 1)}\n`);
