import { cardLabel, SECOND, TARGET } from './engine.js';
import { personas, plainRules, fromId, TRAITS, MBTI_TYPES } from './strategies.js';
import { recordGame } from './replay.js';
import { lineChart, barChart, esc } from './charts.js';
import { renderFindings } from './findings.js';

const COLORS = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2'];
const MIN_SEATS = 3;
const MAX_SEATS = 6;
const BATCH_GAMES = 5000;
const STATUS = { stayed: 'Stayed', frozen: 'Frozen', busted: 'Bust', flip7: 'Flip 7' };

const $ = (id) => document.getElementById(id);
const percent = (x) => `${(x * 100).toFixed(1)}%`;
const randomSeed = () => Math.floor(Math.random() * 2 ** 32);

const groups = [
  { label: 'MBTI personalities', list: personas() },
  { label: 'Plain rules', list: plainRules() },
];
const byId = new Map(groups.flatMap((g) => g.list).map((s) => [s.id, s]));

let seats = ['INTJ', 'ENFP', 'ISFJ', 'ESTP'];

// Two players with the same strategy get numbered names.
function seatNames(ids) {
  const seen = {};
  return ids.map((id) => {
    const name = byId.get(id).name;
    if (ids.filter((x) => x === id).length === 1) return name;
    seen[id] = (seen[id] ?? 0) + 1;
    return `${name} (${seen[id]})`;
  });
}

// ---- Table setup ----------------------------------------------------------

function renderSeats() {
  const options = (selected) => groups.map((g) => `
    <optgroup label="${g.label}">
      ${g.list.map((s) => `<option value="${s.id}"${s.id === selected ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}
    </optgroup>`).join('');
  $('seats').innerHTML = seats.map((id, i) => `
    <div class="seat">
      <span class="dot" style="background:${COLORS[i]}"></span>
      <select data-seat="${i}" aria-label="Player ${i + 1}">${options(id)}</select>
      <button class="quiet" type="button" data-remove="${i}" ${seats.length <= MIN_SEATS ? 'disabled' : ''}>Remove</button>
      <p class="blurb">${esc(byId.get(id).blurb)}</p>
    </div>`).join('');
  $('add').disabled = seats.length >= MAX_SEATS;
}

$('seats').addEventListener('change', (e) => {
  const i = Number(e.target.dataset.seat);
  seats[i] = e.target.value;
  e.target.closest('.seat').querySelector('.blurb').textContent = byId.get(seats[i]).blurb;
});
$('seats').addEventListener('click', (e) => {
  if (e.target.dataset.remove === undefined) return;
  seats.splice(Number(e.target.dataset.remove), 1);
  renderSeats();
});
$('add').addEventListener('click', () => {
  const unused = MBTI_TYPES.filter((t) => !seats.includes(t));
  seats.push(unused[Math.floor(Math.random() * unused.length)]);
  renderSeats();
});
$('shuffle').addEventListener('click', () => {
  const pool = MBTI_TYPES.slice().sort(() => Math.random() - 0.5);
  seats = seats.map((_, i) => pool[i]);
  renderSeats();
});

function renderTraits() {
  $('traits').innerHTML = Object.entries(TRAITS).map(([letter, t]) => `
    <div class="trait">
      <div class="letter">${letter}</div>
      <div><b>${esc(t.short)}</b><span>${esc(t.long)}</span></div>
    </div>`).join('');
}

// ---- Watching one game ----------------------------------------------------

let game = null;
let timer = 0;

function startGame() {
  clearTimeout(timer);
  const ids = seats.slice();
  const names = seatNames(ids);
  game = { ...recordGame(ids.map(fromId), names, randomSeed()), ids, names, at: -1, playing: true, drawn: -1 };
  $('game').hidden = false;
  show(0);
  schedule();
  $('game').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function schedule() {
  clearTimeout(timer);
  const last = game.at >= game.frames.length - 1;
  if (last) game.playing = false;
  $('toggle').textContent = last ? 'Watch again' : game.playing ? 'Pause' : 'Play';
  $('step').disabled = last;
  $('skip').disabled = last;
  if (!game.playing) return;
  const pause = Number($('speed').value) * (game.frames[game.at].type === 'score' ? 2.5 : 1);
  timer = setTimeout(() => { show(game.at + 1); schedule(); }, pause);
}

function show(at) {
  game.at = at;
  const f = game.frames[at];
  const box = $('narration');
  box.textContent = f.text;
  box.className = `narration ${f.tone}`;

  const over = f.type === 'end';
  $('players').innerHTML = f.players.map((p, s) => {
    const hand = p.cards.map((c, k) => {
      const dup = p.status === 'busted' && k === p.cards.length - 1;
      const kind = dup ? 'dup' : c <= 12 ? 'num' : c === SECOND ? 'second' : 'mod';
      return `<span class="card ${kind}">${c === SECOND ? '2nd chance' : esc(cardLabel(c))}</span>`;
    }).join('');
    const won = over && s === game.winner;
    const badge = won ? 'Winner' : STATUS[p.status];
    return `
      <div class="player${s === f.seat && !over ? ' turn' : ''}${p.status === 'busted' ? ' out' : ''}" style="border-left-color:${COLORS[s]}">
        <div class="who">
          <b>${esc(game.names[s])}</b>
          <small>${esc(byId.get(game.ids[s]).blurb)}</small>
          ${badge ? `<span class="badge ${won ? 'winner' : p.status}">${badge}</span>` : ''}
        </div>
        <div class="hand">${hand}</div>
        <div class="tally"><b>${p.total}</b><small>this round ${p.hand}</small></div>
      </div>`;
  }).join('');

  if (f.done !== game.drawn) drawRace(f.done);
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
    dots: true, height: 240,
  });
}

$('deal').addEventListener('click', startGame);
$('toggle').addEventListener('click', () => {
  if (game.at >= game.frames.length - 1) { game.playing = true; show(0); }
  else game.playing = !game.playing;
  schedule();
});
$('step').addEventListener('click', () => { game.playing = false; show(game.at + 1); schedule(); });
$('skip').addEventListener('click', () => { show(game.frames.length - 1); schedule(); });
$('speed').addEventListener('change', () => { if (game) schedule(); });

// ---- Running a batch ------------------------------------------------------

let worker = null;

function runBatch() {
  worker?.terminate();
  const ids = seats.slice();
  const names = seatNames(ids);
  $('batch-out').hidden = false;
  $('batch-note').textContent = 'Starting...';
  worker = new Worker(new URL('./sim-worker.js', import.meta.url), { type: 'module' });
  worker.onerror = () => { $('batch-note').textContent = 'The simulation could not start in this browser.'; };
  worker.onmessage = ({ data }) => {
    const even = 1 / ids.length;
    barChart($('batch-bars'), names.map((name, s) => ({
      label: name, value: data.wins[s] / data.done, color: COLORS[s],
    })), { format: percent, max: Math.max(0.5, ...data.wins.map((w) => w / data.done)), ref: { value: even, label: `Even share (${percent(even)})` } });
    // Two standard errors for a share near the even one.
    const margin = 200 * Math.sqrt((even * (1 - even)) / data.done);
    $('batch-note').textContent = `${data.done.toLocaleString()} of ${data.games.toLocaleString()} games, `
      + `${(data.rounds / data.done).toFixed(1)} rounds per game on average. `
      + `Each share is accurate to about ±${margin.toFixed(1)} points, so smaller gaps are noise.`;
  };
  worker.postMessage({ ids, games: BATCH_GAMES, seed: randomSeed() });
  $('batch-out').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
$('batch').addEventListener('click', runBatch);

// ---- Views ----------------------------------------------------------------

function route() {
  const view = location.hash === '#findings' ? 'findings' : 'play';
  for (const el of document.querySelectorAll('.view')) el.hidden = el.id !== view;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.dataset.view === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (view === 'findings') renderFindings($('findings'));
  window.scrollTo(0, 0);
}

let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!$('findings').hidden) renderFindings($('findings'));
    if (game && !$('play').hidden) drawRace(game.frames[game.at].done);
  }, 150);
});
window.addEventListener('hashchange', route);

renderSeats();
renderTraits();
route();
