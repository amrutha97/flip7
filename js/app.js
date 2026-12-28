import { cardLabel, SECOND, TARGET } from './engine.js';
import { fromProfile } from './strategies.js';
import { recordGame } from './replay.js';
import { lineChart, barChart, esc } from './charts.js';
import { nextCardPanel, decisionPanel, survivalPanel, winPanel } from './live.js';
import { renderFindings } from './findings.js';
import { renderPlaybook } from './playbook.js';
import { renderThesis } from './thesis.js';
import { loadResults } from './data.js';

const COLORS = ['#2563eb', '#e11d48', '#059669', '#7c3aed', '#ea580c', '#0891b2'];
const MIN_SEATS = 3;
const MAX_SEATS = 6;
const BATCH_GAMES = 5000;
const FORKS = 600; // simulated endings behind each win chance
const PAUSE = 350; // wait for a slider to settle before replaying
const STATUS = { stayed: 'Banked', frozen: 'Frozen', busted: 'Bust', flip7: 'Flip 7' };
const VIEWS = ['play', 'playbook', 'findings', 'thesis'];

const $ = (id) => document.getElementById(id);
const percent = (x) => `${(x * 100).toFixed(1)}%`;
const whole = (x) => `${Math.round(x * 100)}%`;
const randomSeed = () => Math.floor(Math.random() * 2 ** 32);

// ---- The players ----------------------------------------------------------
// Everyone plays the same way except for one number: the score they stop at.

const LINE_MIN = 10;
const LINE_MAX = 50;
const START = [15, 20, 28, 40];
let lines = START.slice();

const profileFor = (line) => ({ stop: 'points', limit: line });

// Two players with the same line get numbered names.
function seatNames() {
  const seen = {};
  return lines.map((line) => {
    const name = `Stops at ${line}`;
    if (lines.filter((x) => x === line).length === 1) return name;
    seen[line] = (seen[line] ?? 0) + 1;
    return `${name} (${seen[line]})`;
  });
}

function renderSeats() {
  $('seats').innerHTML = lines.map((line, i) => `
    <div class="seat" style="--c:${COLORS[i]}">
      <i class="dot"></i>
      <label for="line-${i}">Stops at <b>${line}</b></label>
      <button class="quiet" type="button" data-remove="${i}" aria-label="Remove player ${i + 1}" ${lines.length <= MIN_SEATS ? 'disabled' : ''}>Remove</button>
      <input id="line-${i}" type="range" min="${LINE_MIN}" max="${LINE_MAX}" value="${line}" data-line="${i}">
    </div>`).join('');
  $('add').disabled = lines.length >= MAX_SEATS;
}

let settling = 0;
function tableChanged() {
  clearTimeout(settling);
  if (pinned >= lines.length) pinned = -1;
  deal(false);
  runBatch();
}

$('seats').addEventListener('input', (e) => {
  const i = Number(e.target.dataset.line);
  lines[i] = Number(e.target.value);
  e.target.closest('.seat').querySelector('b').textContent = lines[i];
  clearTimeout(settling);
  settling = setTimeout(tableChanged, PAUSE);
});
$('seats').addEventListener('click', (e) => {
  if (e.target.dataset.remove === undefined) return;
  lines.splice(Number(e.target.dataset.remove), 1);
  renderSeats();
  tableChanged();
});
$('add').addEventListener('click', () => {
  lines.push([25, 32, 45, 22].find((x) => !lines.includes(x)) ?? 25);
  renderSeats();
  tableChanged();
});
$('restore').addEventListener('click', () => { lines = START.slice(); renderSeats(); tableChanged(); });

// ---- One game, frame by frame ---------------------------------------------

let game = null;
let seed = randomSeed();
let timer = 0;
let pinned = -1; // seat the odds panels are held on, or -1 to follow the action
let focus = 0;
let oddsWorker = null;
let oddsJob = 0;

// A changed table replays the same shuffle, so the difference on screen is
// down to the players. `fresh` asks for a new shuffle.
function deal(fresh) {
  clearTimeout(timer);
  if (fresh) seed = randomSeed();
  const names = seatNames();
  const profiles = lines.map(profileFor);
  const record = recordGame(profiles.map((p) => fromProfile(p)), names, seed);
  const win = new Array(record.frames.length).fill(null);
  win[win.length - 1] = names.map((_, s) => (s === record.winner ? 1 : 0));
  game = { ...record, names, profiles, stops: lines.slice(), win, at: 0, playing: true, drawn: -1 };
  $('scrub').max = record.frames.length - 1;
  startOdds();
  show(0);
  schedule();
}

function startOdds() {
  oddsWorker?.terminate();
  const job = ++oddsJob;
  oddsWorker = new Worker(new URL('./odds-worker.js', import.meta.url), { type: 'module' });
  oddsWorker.onmessage = ({ data }) => {
    if (data.id !== job) return;
    data.chances.forEach((c, i) => { game.win[data.from + i] ??= c; });
    if (data.from <= game.at) renderWin();
  };
  oddsWorker.postMessage({ id: job, profiles: game.profiles, names: game.names, seed: game.seed, forks: FORKS });
}

function schedule() {
  clearTimeout(timer);
  const last = game.at >= game.frames.length - 1;
  if (last) game.playing = false;
  $('toggle').textContent = last ? 'Watch again' : game.playing ? 'Pause' : 'Play';
  $('step').disabled = last;
  $('skip').disabled = last;
  $('back').disabled = game.at === 0;
  if (!game.playing) return;
  const pause = Number($('speed').value) * (game.frames[game.at].type === 'score' ? 2.5 : 1);
  timer = setTimeout(() => { show(game.at + 1); schedule(); }, pause);
}

function show(at) {
  const forward = at === game.at + 1;
  game.at = at;
  const f = game.frames[at];
  const box = $('narration');
  box.textContent = f.text;
  box.className = `narration ${f.tone}`;
  $('scrub').value = at;
  $('where').textContent = `Round ${f.round}, step ${at + 1} of ${game.frames.length}`;

  // Follow whoever is about to choose; failing that, whoever just acted.
  if (pinned >= 0) focus = pinned;
  else if (f.next >= 0) focus = f.next;
  else if (f.seat >= 0) focus = f.seat;
  if (focus >= game.names.length) focus = 0;

  renderPlayers(f, forward);
  renderScenes(forward);
  renderFocus(f);
  renderWin();
  if (f.done !== game.drawn) drawRace(f.done);
}

// The 3D views load separately. Without WebGL the page keeps the flat hands.
let table3d = null;
let landscape3d = null;
async function load3d() {
  const { createTable } = await import('./table3d.js');
  table3d = createTable($('scene'), { colors: COLORS, onPick: pin });
  renderScenes(false);
  const [{ createLandscape }, results] = await Promise.all([import('./landscape3d.js'), loadResults()]);
  if (!results) throw new Error('no results file');
  landscape3d = createLandscape($('landscape'), results.card, { colors: COLORS });
  renderScenes(false);
}
$('reset-view').addEventListener('click', () => table3d?.resetView());
$('reset-land').addEventListener('click', () => landscape3d?.resetView());

function renderScenes(forward) {
  const f = game.frames[game.at];
  const view = {
    names: game.names, stops: game.stops, focus, forward,
    winner: f.type === 'end' ? game.winner : -1,
    duration: Math.min(520, Number($('speed').value) * 0.85),
  };
  table3d?.show(f, view);
  landscape3d?.show(f, view);
}

function riskLine(f, p) {
  if (p.status !== 'active' || f.type === 'score' || f.type === 'end') return '';
  if (p.count === 0) return '<span>Cannot bust yet</span>';
  const bar = `<div class="meter-track"><i class="${p.second ? 'pink' : 'neg'}" style="width:${(p.risk * 100).toFixed(1)}%"></i></div>`;
  return p.second
    ? `<span>${whole(p.risk)} duplicate, covered</span>${bar}`
    : `<span>${whole(p.risk)} bust risk</span>${bar}`;
}

function renderPlayers(f, forward) {
  const over = f.type === 'end';
  const held = document.activeElement?.closest?.('.player')?.dataset.seat;
  $('players').innerHTML = f.players.map((p, s) => {
    const fresh = forward && f.holder === s && p.cards.at(-1) === f.card ? p.cards.length - 1 : -1;
    const hand = p.cards.map((c, k) => {
      const dup = p.status === 'busted' && k === p.cards.length - 1;
      const kind = dup ? 'dup' : c <= 12 ? 'num' : c === SECOND ? 'second' : 'mod';
      return `<span class="card ${kind}${k === fresh ? ' new' : ''}" style="--h:${210 - c * 17}">${c === SECOND ? '2nd chance' : esc(cardLabel(c))}</span>`;
    }).join('');
    const won = over && s === game.winner;
    const badge = won ? 'Winner' : STATUS[p.status];
    const classes = ['player', s === focus ? 'focus' : '', p.status === 'busted' ? 'out' : ''].join(' ');
    return `
      <div class="${classes}" data-seat="${s}" style="--c:${COLORS[s]}" role="button" tabindex="0" aria-pressed="${s === pinned}">
        <div class="who">
          <b>${esc(game.names[s])}</b>
          <span>
            ${badge ? `<span class="badge ${won ? 'winner' : p.status}">${badge}</span>` : ''}
            ${s === pinned ? '<span class="badge pin">Pinned</span>' : ''}
          </span>
        </div>
        <div class="hand">${hand}</div>
        <div class="tally"><b>${p.total}</b><small>+${p.hand} this round</small></div>
        <div class="riskline">${riskLine(f, p)}</div>
      </div>`;
  }).join('');
  if (held !== undefined) $('players').querySelector(`[data-seat="${held}"]`)?.focus();
}

function renderFocus(f) {
  const name = game.names[focus];
  $('focus-name').textContent = name;
  $('focus-dot').style.setProperty('--c', COLORS[focus]);
  $('focus-mode').textContent = pinned >= 0 ? 'Pinned' : 'Following the action';
  $('unpin').hidden = pinned < 0;
  const turn = f.next === focus;
  $('call-title').textContent = turn ? 'The call they are about to make' : 'What they would do on their turn';
  $('call').innerHTML = decisionPanel(f, focus, name, turn);
  $('next').innerHTML = nextCardPanel(f, focus);
  const ladder = survivalPanel(f, focus);
  $('ladder-box').hidden = !ladder;
  $('ladder').innerHTML = ladder;
}

function renderWin() {
  const chances = game.win[game.at];
  $('win-now').innerHTML = chances
    ? winPanel(chances, game.names, COLORS)
    : '<p class="fine">Working out the odds...</p>';
  drawWinLine();
}

function drawWinLine() {
  const n = game.frames.length;
  const series = game.names.map((name, s) => ({ name, color: COLORS[s], points: [] }));
  for (let i = 0; i <= game.at; i++) {
    const c = game.win[i];
    if (c) c.forEach((x, s) => series[s].points.push([i, x]));
  }
  const starts = [];
  game.frames.forEach((f, i) => { if (f.type === 'round') starts.push(i); });
  const every = Math.ceil(starts.length / 8);
  lineChart($('win-line'), series, {
    title: 'Chance of winning through the game',
    xMin: 0, xMax: Math.max(1, n - 1), yMin: 0, yMax: 1, yFormat: whole,
    xTicks: starts.filter((_, k) => k % every === 0), xFormat: (i) => `R${game.frames[i].round}`,
    refs: [{ y: 1 / game.names.length, label: 'Even', side: 'left' }],
    legend: false, endDots: true, height: 230,
  });
  // Two standard errors at the widest point, where a chance is near one half.
  const margin = Math.round(100 * Math.sqrt(1 / FORKS));
  $('win-note').textContent = `R1, R2 mark the start of each round. Each figure comes from replaying the `
    + `rest of the game ${FORKS} times with the unseen cards reshuffled, so it is good to about ±${margin} points.`;
}

function drawRace(done) {
  game.drawn = done;
  const series = game.names.map((name, s) => ({
    name, color: COLORS[s],
    points: game.history.slice(0, done + 1).map((totals, r) => [r, totals[s]]),
  }));
  const step = Math.ceil(game.rounds / 10);
  const xTicks = [];
  for (let r = 0; r <= game.rounds; r += step) xTicks.push(r);
  lineChart($('race'), series, {
    title: 'Total points after each round',
    xLabel: 'Round', yLabel: 'Total points',
    xMin: 0, xMax: game.rounds, xTicks,
    yMax: Math.max(TARGET, ...game.history.at(-1)) * 1.1,
    refs: [{ y: TARGET, label: `${TARGET} to win`, side: 'left' }],
    dots: true, height: 230,
  });
}

function pin(seat) {
  pinned = pinned === seat ? -1 : seat;
  show(game.at);
}
$('players').addEventListener('click', (e) => {
  const row = e.target.closest('.player');
  if (row) pin(Number(row.dataset.seat));
});
$('players').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const row = e.target.closest('.player');
  if (!row) return;
  e.preventDefault();
  pin(Number(row.dataset.seat));
});
$('unpin').addEventListener('click', () => { pinned = -1; show(game.at); });

$('deal').addEventListener('click', () => deal(true));
$('toggle').addEventListener('click', () => {
  if (game.at >= game.frames.length - 1) { game.playing = true; show(0); }
  else game.playing = !game.playing;
  schedule();
});
const jump = (at) => { game.playing = false; show(at); schedule(); };
$('back').addEventListener('click', () => jump(game.at - 1));
$('step').addEventListener('click', () => jump(game.at + 1));
$('skip').addEventListener('click', () => jump(game.frames.length - 1));
$('scrub').addEventListener('input', (e) => jump(Number(e.target.value)));
$('speed').addEventListener('change', schedule);

// ---- The same table over thousands of games -------------------------------

let batchWorker = null;
const batch = { names: [], data: null };

function runBatch() {
  batchWorker?.terminate();
  batch.names = seatNames();
  batch.data = null;
  $('batch-note').textContent = 'Starting...';
  batchWorker = new Worker(new URL('./sim-worker.js', import.meta.url), { type: 'module' });
  batchWorker.onerror = () => { $('batch-note').textContent = 'The simulation could not start in this browser.'; };
  batchWorker.onmessage = ({ data }) => { batch.data = data; drawBatch(); };
  batchWorker.postMessage({
    profiles: lines.map(profileFor), games: BATCH_GAMES, seed: randomSeed(),
  });
}

function drawBatch() {
  const { names, data } = batch;
  if (!data) return;
  const even = 1 / names.length;
  barChart($('batch-bars'), names.map((name, s) => ({
    label: name, value: data.wins[s] / data.done, color: COLORS[s],
  })), {
    format: percent,
    max: Math.max(0.5, ...data.wins.map((w) => w / data.done)),
    ref: { value: even, label: `Even share (${percent(even)})` },
  });
  // Two standard errors for a share near the even one.
  const margin = 200 * Math.sqrt((even * (1 - even)) / data.done);
  $('batch-note').textContent = `${data.done.toLocaleString()} of ${data.games.toLocaleString()} games, `
    + `${(data.rounds / data.done).toFixed(1)} rounds per game on average. `
    + `Each share is good to about ±${margin.toFixed(1)} points, so smaller gaps are noise.`;
}

// ---- Views ----------------------------------------------------------------

function route() {
  const hash = location.hash.slice(1);
  const view = VIEWS.includes(hash) ? hash : 'play';
  for (const el of document.querySelectorAll('.view')) el.hidden = el.id !== view;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.dataset.view === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (view === 'findings') renderFindings($('findings'));
  if (view === 'playbook') renderPlaybook($('playbook'));
  if (view === 'thesis') renderThesis($('thesis'));
  if (view === 'play') {
    // Charts drawn while the view was hidden had no width to measure.
    drawRace(game.frames[game.at].done);
    renderWin();
  } else if (game.playing) {
    game.playing = false;
    schedule();
  }
  window.scrollTo(0, 0);
}

let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!$('findings').hidden) renderFindings($('findings'));
    if (!$('playbook').hidden) renderPlaybook($('playbook'));
    if (!$('thesis').hidden) renderThesis($('thesis'));
    if (!$('play').hidden) { drawRace(game.frames[game.at].done); renderWin(); }
  }, 150);
});
window.addEventListener('hashchange', route);

renderSeats();
deal(true);
runBatch();
route();
load3d().catch((err) => {
  console.warn('3D view unavailable:', err);
  if (!table3d) $('scene-box').hidden = true;
  if (!landscape3d) $('land-box').hidden = true;
});
