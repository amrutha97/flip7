// Every exact (simulation-free) number in the paper, plus the large-deck
// Monte Carlo behind the bust-rate figure. Writes exact.json.
// Usage: node paper/experiments/exact.mjs
import { writeFileSync } from 'node:fs';
import { makeRng } from '../../js/engine.js';
import { kappa, law, hands, conv, beat, crossings, race, best, vertex } from './lib.mjs';

const out = {};
const C = Math.exp(-0.5);

out.kappa = [2, 3, 4, 5, 6, 7, 8, 10, 20, 50, 100].map(kappa);

// ---- 1. The universal bust rate: decks 1..M with n copies of n ------------
// No zero and no seven-card bonus. value/bust for the optimum, the one-card
// rule and the best fixed line.
function solveDeck(M) {
  const size = 1 << M; const N = (M * (M + 1)) / 2;
  const S2 = (M * (M + 1) * (2 * M + 1)) / 6;
  const top = new Float64Array(size); const bustB = new Float64Array(size);
  const one = new Float64Array(size); const bustO = new Float64Array(size);
  const sum = new Uint16Array(size); const cnt = new Uint8Array(size); const sq = new Uint16Array(size);
  for (let m = 1; m < size; m++) {
    const b = 31 - Math.clz32(m & -m); const r = m & (m - 1);
    sum[m] = sum[r] + b + 1; cnt[m] = cnt[r] + 1; sq[m] = sq[r] + (b + 1) ** 2;
  }
  for (let m = size - 1; m >= 0; m--) {
    const left = N - cnt[m]; const H = sum[m];
    let vb = 0; let bb = 0; let vo = 0; let bo = 0;
    for (let b = 0; b < M; b++) {
      if (m & (1 << b)) continue;
      const p = (b + 1) / left; const q = m | (1 << b);
      vb += p * top[q]; bb += p * bustB[q]; vo += p * one[q]; bo += p * bustO[q];
    }
    const dup = left ? (H - cnt[m]) / left : 1;
    if (m === 0 || vb > H) { top[m] = vb; bustB[m] = bb + dup; } else { top[m] = H; }
    if (m === 0 || H * (H - cnt[m]) + sq[m] < S2) { one[m] = vo; bustO[m] = bo + dup; } else { one[m] = H; }
  }
  // Fixed lines: forward pass.
  let line = { v: -1 };
  const guess = M ** 1.5 / Math.sqrt(3);
  for (let L = Math.max(1, Math.floor(guess * 0.7)); L <= Math.ceil(guess * 1.4) + 2; L++) {
    const pr = new Float64Array(size); pr[0] = 1; let v = 0; let bust = 0;
    for (let m = 0; m < size; m++) {
      const pm = pr[m]; if (!pm) continue;
      if (sum[m] >= L) { v += pm * sum[m]; continue; }
      const left = N - cnt[m];
      bust += (pm * (sum[m] - cnt[m])) / left;
      for (let b = 0; b < M; b++) if (!(m & (1 << b))) pr[m | (1 << b)] += (pm * (b + 1)) / left;
    }
    if (v > line.v) line = { L, v, bust };
  }
  const scale = C * M ** 1.5 / Math.sqrt(3);
  return {
    M, value: top[0], bust: bustB[0], oneCard: one[0], oneCardBust: bustO[0],
    line: line.L, lineValue: line.v, lineBust: line.bust, limitLine: guess, limitValue: scale, ratio: top[0] / scale,
  };
}
out.decks = [];
for (let M = 4; M <= 20; M += 2) { out.decks.push(solveDeck(M)); console.log(JSON.stringify(out.decks.at(-1))); }

// Larger decks and other multiplicities m_n = ceil(n^alpha), by Monte Carlo
// with the one-card rule.
function bigDeck(M, alpha, trials, seed) {
  const rng = makeRng(seed);
  const m = Array.from({ length: M + 1 }, (_, n) => (n ? Math.ceil(n ** alpha - 1e-9) : 0));
  const cum = new Float64Array(M + 1); let S = 0;
  for (let n = 1; n <= M; n++) { cum[n] = cum[n - 1] + m[n]; S += n * m[n]; }
  const N = cum[M];
  const pick = () => { const u = rng() * N; let a = 1; let b = M; while (a < b) { const c = (a + b) >> 1; if (cum[c] > u) b = c; else a = c + 1; } return a; };
  let tot = 0; let busts = 0;
  for (let t = 0; t < trials; t++) {
    const held = new Set(); let H = 0; let D = 0; let G = S; let bust = false;
    while (held.size === 0 || H * D < G) {
      // Draw without replacement: redraw when a card already taken comes up.
      let c = pick();
      while (held.has(c) && rng() * m[c] < 1) c = pick();
      if (held.has(c)) { bust = true; break; }
      held.add(c); H += c; D += m[c] - 1; G -= c * m[c];
    }
    if (bust) busts++; else tot += H;
  }
  const lim = C * M ** 1.5 * Math.sqrt(2 * alpha + 1) / (alpha + 2);
  return { M, alpha, trials, value: tot / trials, bust: busts / trials, ratio: tot / trials / lim };
}
out.big = [];
let seed = 1;
for (const alpha of [0.5, 1, 2]) {
  for (const M of [12, 100, 1000, 10000, 100000]) { out.big.push(bigDeck(M, alpha, 400000, seed++)); console.log(JSON.stringify(out.big.at(-1))); }
}

// ---- 2. Flip 7's own number cards: exact round-score law for each line ----
const LINES = []; for (let L = 10; L <= 50; L++) LINES.push(L);
const laws = new Map(LINES.map((L) => [L, law(L)]));
out.laws = LINES.map((L) => { const { mu, sd, bust } = laws.get(L); return { L, mu, sd, bust }; });
const L0 = LINES.reduce((a, b) => (laws.get(b).mu > laws.get(a).mu ? b : a));
out.L0 = L0;
console.log('mean-maximising line', L0, laws.get(L0).mu, laws.get(L0).sd);

// Local derivatives of mean and sd by a quadratic least-squares fit.
function fit(center, w, key) {
  let s0 = 0; let s2 = 0; let s4 = 0; let y0 = 0; let y1 = 0; let y2 = 0;
  for (let d = -w; d <= w; d++) { const y = laws.get(center + d)[key]; s0++; s2 += d * d; s4 += d ** 4; y0 += y; y1 += d * y; y2 += d * d * y; }
  const c2 = (s0 * y2 - s2 * y0) / (s0 * s4 - s2 * s2);
  return { value: (y0 - c2 * s2) / s0, d1: y1 / s2, d2: 2 * c2 };
}
const fm = fit(L0, 6, 'mu'); const fs = fit(L0, 6, 'sd');
const peak = L0 - fm.d1 / fm.d2;
out.fit = { peak, muPP: fm.d2, sdP: fs.d1, sd: fs.value };
console.log('fit', out.fit);
const predicted = (n, R) => peak - kappa(n).kappa * fs.d1 / (fm.d2 * Math.sqrt(R));
// A line that is a best reply to itself, among fixed lines.
const equilibria = (f) => LINES.filter((L) => best(LINES, f(L)).v <= f(L)(L) + 1e-12);

// Fixed horizon: most points after R rounds.
const totals = new Map(); // `${L}:${R}` -> pmf
const HORIZONS = [5, 10, 20, 40, 80, 160];
for (const L of LINES) {
  const base = laws.get(L).pmf; let p = base; let have = 1;
  for (; have < 5; have++) p = conv(p, base);
  for (const R of HORIZONS) { while (have < R) { p = conv(p, p); have *= 2; } totals.set(`${L}:${R}`, p); }
}
out.horizon = [];
for (const n of [2, 3, 4, 6, 10]) for (const R of HORIZONS) {
  const f = (rival) => (L) => beat(totals.get(`${L}:${R}`), totals.get(`${rival}:${R}`), n);
  const br = best(LINES, f(L0));
  const row = { n, R, reply: br.L, replySmooth: vertex(f(L0), br.L), replyRate: br.v, atMean: f(L0)(L0), eq: equilibria(f), predicted: predicted(n, R) };
  out.horizon.push(row); console.log(JSON.stringify(row));
}

// Race to 200: the first round in which anyone reaches 200 is the last, and
// the highest total wins.
const cr = new Map(LINES.map((L) => [L, crossings(laws.get(L).pmf, 200, 120)]));
out.race = []; out.raceCurves = [];
for (const n of [2, 3, 4, 5, 6, 8, 10]) {
  const f = (rival) => (L) => race(cr.get(L), cr.get(rival), n);
  const br = best(LINES, f(L0));
  const row = { n, reply: br.L, replyRate: br.v, atMean: f(L0)(L0), eq: equilibria(f), predicted: predicted(n, 200 / laws.get(L0).mu) };
  out.race.push(row); console.log('race', JSON.stringify(row));
  out.raceCurves.push({ n, rows: LINES.map((L) => ({ L, rate: f(L0)(L) })) });
}

// Races to other targets. R = T / mu is the length a race would need for the
// fixed-horizon formula to apply. `fair` settles a shared finish by lot
// rather than by the higher total, which removes the value of overshooting.
out.targets = [];
{
  const near = LINES.filter((L) => L >= 15 && L <= 36);
  for (const T of [100, 200, 400, 800, 1600, 3200]) {
    const rows = new Map(near.map((L) => [L, crossings(laws.get(L).pmf, T, Math.ceil((4 * T) / laws.get(L0).mu) + 60)]));
    const R = T / laws.get(L0).mu;
    for (const n of [2, 3, 4, 6, 10]) {
      const f = (fair) => (L) => race(rows.get(L), rows.get(L0), n, fair);
      const inner = near.slice(1, -1);
      const a = best(inner, f(false)); const b = best(inner, f(true));
      const row = {
        T, n, R, reply: a.L, replySmooth: vertex(f(false), a.L), replyRate: a.v,
        fairReply: b.L, fairSmooth: vertex(f(true), b.L), predicted: predicted(n, R),
      };
      out.targets.push(row); console.log('target', JSON.stringify(row));
    }
  }
}

// ---- 3. The one-card rule for the full 94-card deck -----------------------
// Hand of numbers only: hit iff H(H-k-1) + sum of squares < 680 (k < 6).
{
  let agree = 0; let all = 0; const byK = {};
  for (let m = 1; m < hands.length; m++) {
    const { k, H } = hands[m]; if (k > 5) continue;
    let Q = 0; let pos = 0; for (let c = 1; c <= 12; c++) if (m & (1 << c)) { Q += c * c; pos++; }
    const hit = H * (H - pos - 1) + Q < 680;
    all++; const s = (byK[k] ??= { lowestStop: 99, highestHit: 0 });
    if (hit) s.highestHit = Math.max(s.highestHit, H); else s.lowestStop = Math.min(s.lowestStop, H);
    if (hit === H < 24) agree++;
  }
  out.rule680 = { hands: all, agreeWithLine24: agree / all, byK };
  console.log(out.rule680);
}

writeFileSync(new URL('./exact.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
