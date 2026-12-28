// Arithmetic shared by the paper's experiments: the normal law, the exact
// round-score law of a stopping line, and exact contests between independent
// players. No simulation here.

// ---- Normal helpers -------------------------------------------------------
export const phi = (z) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
const STEP = 0.001; const LO = -9; const CELLS = 18000;
const cdf = new Float64Array(CELLS + 1);
for (let i = 1; i <= CELLS; i++) {
  const a = LO + (i - 1) * STEP;
  cdf[i] = cdf[i - 1] + (STEP / 6) * (phi(a) + 4 * phi(a + STEP / 2) + phi(a + STEP));
}
export const Phi = (x) => {
  if (x <= LO) return 0;
  if (x >= -LO) return 1;
  const t = (x - LO) / STEP; const i = Math.floor(t);
  return i >= CELLS ? 1 : cdf[i] + (t - i) * (cdf[i + 1] - cdf[i]);
};
export const integrate = (f) => { // Simpson on [-9, 9]
  const n = 3600; const h = 18 / n; let s = f(-9) + f(9);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(-9 + i * h);
  return (s * h) / 3;
};
// kappa_n = (E max^2 - 1) / E max for n standard normals.
export function kappa(n) {
  const m1 = integrate((z) => z * n * phi(z) * Phi(z) ** (n - 1));
  const m2 = integrate((z) => z * z * n * phi(z) * Phi(z) ** (n - 1));
  return { n, m1, m2, kappa: (m2 - 1) / m1 };
}
// Normal approximation to the chance of beating n-1 rivals over R rounds.
export const normalWin = (n, R, mu, sd, mu0, sd0) => integrate(
  (z) => phi(z) * Phi((Math.sqrt(R) * (mu - mu0) + sd * z) / sd0) ** (n - 1),
);

// ---- Flip 7's number cards ------------------------------------------------
// Deck 0..12 (79 cards), reshuffled every round; seven distinct numbers end
// the round and add 15. law(L) is the exact round score of "stop at L".
const HANDS = 8192; const NUMBER_CARDS = 79;
export const hands = Array.from({ length: HANDS }, (_, m) => {
  let k = 0; let H = 0; for (let c = 0; c <= 12; c++) if (m & (1 << c)) { k++; H += c; } return { k, H };
});
export function law(L) {
  const pr = new Float64Array(HANDS); pr[0] = 1; const pmf = new Float64Array(100);
  for (let m = 0; m < HANDS; m++) {
    const p = pr[m]; if (!p) continue; const { k, H } = hands[m];
    if (k === 7) { pmf[H + 15] += p; continue; }
    if (k && H >= L) { pmf[H] += p; continue; }
    const left = NUMBER_CARDS - k; let ok = 0;
    for (let c = 0; c <= 12; c++) if (!(m & (1 << c))) { const q = Math.max(1, c) / left; pr[m | (1 << c)] += p * q; ok += q; }
    pmf[0] += p * (1 - ok);
  }
  return { L, pmf, ...moments(pmf) };
}
export function moments(pmf) {
  let mu = 0; let m2 = 0; pmf.forEach((p, s) => { mu += p * s; m2 += p * s * s; });
  return { mu, sd: Math.sqrt(m2 - mu * mu), bust: pmf[0] };
}

// ---- Contests between independent players ---------------------------------
export const conv = (a, b) => {
  const r = new Float64Array(a.length + b.length - 1);
  for (let i = 0; i < a.length; i++) if (a[i]) for (let j = 0; j < b.length; j++) r[i + j] += a[i] * b[j];
  return r;
};
export const convPower = (pmf, R) => { let p = pmf; for (let i = 1; i < R; i++) p = conv(p, pmf); return p; };

// One draw from A against n-1 independent draws from B; highest wins, ties
// shared. ((F+b)^n - F^n) / (n b) is the shared-tie formula.
const share = (F, b, n) => (b > 1e-15 ? ((F + b) ** n - F ** n) / (n * b) : F ** (n - 1));
export function beat(A, B, n) {
  let F = 0; let w = 0;
  for (let t = 0; t < A.length; t++) {
    const b = t < B.length ? B[t] : 0;
    if (A[t]) w += A[t] * share(F, b, n);
    F += b;
  }
  return w;
}

// A race to T with round scores drawn from pmf. Row r describes round r+1:
// u is the chance of still being below T afterwards, and cross[o] the chance
// of first reaching T in that round with total T + o.
export function crossings(pmf, T, maxR) {
  let live = new Float64Array(T); live[0] = 1; const rows = [];
  for (let r = 0; r < maxR; r++) {
    const next = new Float64Array(T); const cross = new Float64Array(pmf.length); let u = 0;
    for (let t = 0; t < T; t++) {
      if (!live[t]) continue;
      for (let s = 0; s < pmf.length; s++) {
        if (!pmf[s]) continue;
        const q = live[t] * pmf[s];
        if (t + s >= T) cross[t + s - T] += q; else { next[t + s] += q; u += q; }
      }
    }
    rows.push({ u, cross }); live = next;
    if (u < 1e-15) break;
  }
  return rows;
}
// P(win) for a player with crossings A against n-1 rivals with crossings B.
// All play every round; the game ends with the first round in which anyone
// reaches T. Among those who reach it together the highest total wins (ties
// shared), or, with fair = true, a winner is drawn at random.
export function race(A, B, n, fair = false) {
  let w = 0;
  for (let r = 0; r < A.length; r++) {
    const before = r === 0 ? 1 : r <= B.length ? B[r - 1].u : 0;
    if (before < 1e-15) break; // some rival has certainly finished already
    const after = r < B.length ? B[r].u : 0;
    if (fair) {
      let a = 0; for (const x of A[r].cross) a += x;
      w += a * share(after, before - after, n);
      continue;
    }
    let F = after;
    for (let o = 0; o < A[r].cross.length; o++) {
      const b = r < B.length && o < B[r].cross.length ? B[r].cross[o] : 0;
      if (A[r].cross[o]) w += A[r].cross[o] * share(F, b, n);
      F += b;
    }
  }
  return w;
}

// The best integer argument of f on a list, and a sub-integer peak from the
// three points round it.
export const best = (list, f) => list.reduce((a, L) => { const v = f(L); return v > a.v ? { L, v } : a; }, { v: -1 });
export const vertex = (f, L) => {
  const a = f(L - 1); const b = f(L); const c = f(L + 1);
  return L + (a - c) / (2 * (a - 2 * b + c));
};
