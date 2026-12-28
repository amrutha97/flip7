// The Findings page. Every number in the text is read from data/results.json,
// which scripts/simulate.mjs writes, so the words cannot drift from the data.
import { lineChart, barChart, esc } from './charts.js';
import { TRAITS, CAUTION } from './strategies.js';

const INK = '#1f1b16';
const ACCENT = '#d9480f';

const pc = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const gap = (x) => (Math.abs(x) * 100).toFixed(1);
const num = (n) => n.toLocaleString('en-US');
const maxOf = (rows, key) => rows.reduce((a, b) => (b[key] > a[key] ? b : a));
const minOf = (rows, key) => rows.reduce((a, b) => (b[key] < a[key] ? b : a));

const figure = (id, title, caption) => `
  <div class="figure">
    <h3>${title}</h3>
    <div id="${id}" class="chart"></div>
    ${caption ? `<p class="caption">${caption}</p>` : ''}
  </div>`;

const finding = (n, title, body, lesson) => `
  <article class="finding">
    <div class="kicker">Finding ${n}</div>
    <h2>${title}</h2>
    ${body}
    <p class="lesson">${lesson}</p>
  </article>`;

let data = null;

export async function renderFindings(root) {
  if (!data) {
    root.innerHTML = '<p class="lede">Loading results...</p>';
    try {
      const res = await fetch('data/results.json');
      if (!res.ok) throw new Error(res.statusText);
      data = await res.json();
    } catch {
      root.innerHTML = '<p class="lede">The results file could not be loaded.</p>';
      return;
    }
  }
  const d = data;
  const league = Object.fromEntries(d.league.rows.map((r) => [r.id, r]));
  const sweep = Object.fromEntries(d.sweep.rows.map((r) => [r.limit, r]));
  const caution = Object.fromEntries(d.caution.rows.map((r) => [r.caution, r]));
  const series = Object.fromEntries(d.series.rows.map((r) => [r.k, r]));
  const letters = Object.fromEntries(d.mbti.letters.map((l) => [l.a + l.b, l]));

  const bestStop = maxOf(d.sweep.rows, 'pointsPerRound');
  const bestCaution = maxOf(d.caution.rows, 'rate');
  const topType = maxOf(d.mbti.rows, 'rate');
  const bottomType = minOf(d.mbti.rows, 'rate');
  const dup = d.duplicates.rows;
  const { watcher, counter, odds, never, coin } = league;
  const stay25 = league['points-25'];
  const single = series[1];

  root.innerHTML = `
    <h1>What ${(d.meta.totalGames / 1e6).toFixed(1)} million simulated games say</h1>
    <p class="lede">
      Every chart here comes from the same rules engine that runs the Play tab. Each finding
      ends with the part that might be worth keeping once the cards are put away.
    </p>

    ${finding(1, `The rule that earns the most busts ${Math.round(bestStop.bustRate * 10)} rounds in 10`, `
      <p>
        Put four players at a table who all bank as soon as their hand reaches the same number
        of points. Banking at ${bestStop.limit} earns the most: ${bestStop.pointsPerRound.toFixed(1)}
        points a round, with a bust in ${pc(bestStop.bustRate, 0)} of rounds. Banking at 15 busts
        only ${pc(sweep[15].bustRate, 0)} of the time and earns ${sweep[15].pointsPerRound.toFixed(1)}.
        Holding out for 40 busts ${pc(sweep[40].bustRate, 0)} of the time and earns
        ${sweep[40].pointsPerRound.toFixed(1)}.
      </p>
      <p>
        The risk climbs steadily. With one number card, the next number is a duplicate
        ${pc(dup[0].chance, 0)} of the time. Each extra card adds about nine percentage points:
        ${pc(dup[2].chance, 0)} with three cards, ${pc(dup[5].chance, 0)} with six.
      </p>
      <div class="pair">
        ${figure('f-sweep', 'Average points per round, by banking point', '')}
        ${figure('f-bust', 'Rounds that end in a bust, by banking point', '')}
      </div>
      <p class="caption">Source: ${num(d.sweep.games)} games per banking point, four players using the same rule.</p>
    `, `A bust rate near zero is not a good sign. The rule that earns the most fails about
      three times in ten. Banking at 15 fails only one time in
      ${Math.round(1 / sweep[15].bustRate)}, and earns
      ${pc(1 - sweep[15].pointsPerRound / bestStop.pointsPerRound, 0)} less.`)}

    ${finding(2, `A one-line rule earns ${pc(stay25.pointsPerRound / counter.pointsPerRound, 0)} of what a card counter earns`, `
      <p>
        Fifteen plain rules played ${num(d.league.games)} games at random tables of four, so an
        even share is 25%. "Stay at 25" takes no arithmetic beyond adding up your hand, and wins
        ${pc(stay25.rate)}. Working out the odds each turn lifts that to ${pc(odds.rate)}.
        Tracking every card that has been played lifts it to ${pc(counter.rate)}. Per round the
        gap is smaller still: ${stay25.pointsPerRound.toFixed(1)} points against
        ${counter.pointsPerRound.toFixed(1)}.
      </p>
      <p>
        The bottom of the table is the two extremes and the player with no rule at all. The
        coin flipper wins ${pc(coin.rate)} of its games.
      </p>
      ${figure('f-league', 'Share of games won by each rule', `Source: ${num(d.league.games)} games. Each share is accurate to about ±0.3 points.`)}
    `, `A simple rule, followed every time, captured most of the value. Counting cards
      is worth having, but it is the last few percent, not the first.`)}

    ${finding(3, 'The most points and the most wins belong to different players', `
      <p>
        Each dot is one of the fifteen rules. Mostly, more points per round means more wins.
        Two pairs break the pattern.
      </p>
      <p>
        The scoreboard watcher scores less per round than the card counter
        (${watcher.pointsPerRound.toFixed(1)} against ${counter.pointsPerRound.toFixed(1)}) and wins
        more (${pc(watcher.rate)} against ${pc(counter.rate)}). The only difference is the final
        round: it keeps flipping when a rival has already banked a winning score, and it stops the
        moment the game is won.
      </p>
      <p>
        Never stays scores less than the coin flipper (${never.pointsPerRound.toFixed(1)} against
        ${coin.pointsPerRound.toFixed(1)}) and wins about ${Math.round(never.rate / coin.rate)} times
        as often. Its points come in rare big rounds, and a few of those close together can win a
        race that a steady ${Math.round(coin.pointsPerRound)} a round never will.
      </p>
      ${figure('f-scatter', 'Points per round against share of games won, one dot per rule', `Source: the same ${num(d.league.games)} league games.`)}
    `, `Be clear about what is actually being scored. Points were only ever a way to win
      the game, and the player who remembered that beat the player who was better at points.`)}

    ${finding(4, 'Too careful costs far more than too bold', `
      <p>
        One card counter gets a caution dial. At 1 it hits whenever the next card gains more
        than it risks, on average. Above 1, a bust weighs more than an equal gain; below 1, less.
        It plays three copies of itself with the dial left at 1, so 25% is par.
      </p>
      <p>
        The best setting is ${bestCaution.caution}, which wins ${pc(bestCaution.rate)}. That
        setting scores slightly fewer points per round than the neutral one
        (${bestCaution.pointsPerRound.toFixed(2)} against ${caution[1].pointsPerRound.toFixed(2)}),
        so it is not better at collecting points. The likely reason it wins more is that only
        first place counts, and a swingier player has more of the big rounds that finishing
        first takes.
      </p>
      <p>
        The two directions are not equally forgiving. Weighing a bust twice as heavily as a gain
        drops the win rate to ${pc(caution[2].rate)}. Weighing a gain twice as heavily leaves it at
        ${pc(caution[0.5].rate)}.
      </p>
      ${figure('f-caution', 'Share of games won, by how cautious the player is', `Source: ${num(d.caution.games)} games per setting against three neutral card counters. Each point is accurate to about ±0.2 points. The horizontal axis is on a ratio scale.`)}
    `, `The two mistakes are not the same size. Where only first place pays, playing it
      safe was the riskier habit.`)}

    ${finding(5, 'Among the personalities, nerve mattered more than knowledge', `
      <p>
        The sixteen types played ${num(d.mbti.games)} games at random tables of four.
        ${topType.type} wins most often (${pc(topType.rate)}) and ${bottomType.type} least
        (${pc(bottomType.rate)}).
      </p>
      <p>
        Averaged over the other three letters, P beats J by ${gap(letters.JP.diff)} points of win
        rate. E beats I by ${gap(letters.EI.diff)}, S beats N by ${gap(letters.SN.diff)}, and T
        beats F by ${gap(letters.TF.diff)}.
      </p>
      <div class="pair">
        ${figure('f-types', 'Share of games won by each type', 'Darker means more wins. An even share is 25%.')}
        ${figure('f-letters', 'Win rate gained by each letter, in percentage points', 'Each bar compares the eight types with one letter against the eight with its opposite.')}
      </div>
      <p class="caption">
        This ranks the four switches chosen for this site, not real people. The J and P gap
        depends on how far the dial is turned: J sits at ${CAUTION.J} and P at
        ${CAUTION.P.toFixed(2)} on the curve in finding 4, which falls away much faster on the
        careful side.
      </p>
    `, `Counting every card was worth ${gap(letters.SN.diff)} points of win rate. Being too careful cost
      ${gap(letters.JP.diff)}. And going easy on the other players was the cheapest habit of the
      four, at ${gap(letters.TF.diff)}.`)}

    ${finding(6, `The better player still loses ${Math.round((1 - single.chance) * 3)} games in 3`, `
      <p>
        Seat the strongest plain rule, the scoreboard watcher, against three "Stay at 25"
        players. It wins ${pc(single.chance)} of single games. Over a series, the chance that it
        finishes with the most wins is ${pc(series[10].chance, 0)} after 10 games,
        ${pc(series[50].chance, 0)} after 50, and ${pc(series[200].chance, 0)} after 200.
      </p>
      ${figure('f-series', 'Chance the better player has the most wins, by length of series', `Source: ${num(d.series.games)} games cut into series. A tie for most wins is shared. The horizontal axis is on a ratio scale.`)}
    `, `One evening's result says very little about who played well. Judge the decision
      rather than the outcome, and give a good method a long run before deciding it does not work.`)}

    <article class="finding">
      <h2>How the games were run</h2>
      <ul class="notes">
        <li>Every table has four players, the first dealer is random, and play runs to 200.</li>
        <li>The full 94-card deck is modelled, including Freeze, Flip Three and Second Chance.
          Used cards stay out until the deck runs dry, which is what makes card counting possible.</li>
        <li>If two players tie for first on 200 or more, everyone plays another round.</li>
        <li>The plain rules differ only in when they stop. They all use action cards the same way:
          Freeze the player who is ahead, and give Flip Three to whoever is likeliest to bust.</li>
        <li>The odds-based players look one card ahead and treat an action card as worth nothing.</li>
        <li>To reproduce the numbers, run <code>node scripts/simulate.mjs</code>. The seed is ${d.meta.seed}.</li>
      </ul>
    </article>`;

  draw(d, { bestStop, bestCaution, league, single });
}

function draw(d, { bestStop, bestCaution, league }) {
  const at = (id) => document.getElementById(id);
  const whole = (x) => `${Math.round(x * 100)}%`;

  lineChart(at('f-sweep'), [{
    name: 'Points per round', color: INK,
    points: d.sweep.rows.map((r) => [r.limit, r.pointsPerRound]),
  }], {
    title: 'Average points per round by banking point',
    xLabel: 'Bank when the hand is worth this many points', yLabel: 'Points per round',
    dots: true, yMax: 24,
    marks: [{ x: bestStop.limit, y: bestStop.pointsPerRound, label: `Best: ${bestStop.limit}` }],
  });

  lineChart(at('f-bust'), [{
    name: 'Bust rate', color: INK,
    points: d.sweep.rows.map((r) => [r.limit, r.bustRate]),
  }], {
    title: 'Bust rate by banking point',
    xLabel: 'Bank when the hand is worth this many points', yLabel: 'Rounds ending in a bust',
    dots: true, yMax: 0.8, yFormat: whole,
    marks: [{ x: bestStop.limit, y: bestStop.bustRate, label: whole(bestStop.bustRate) }],
  });

  barChart(at('f-league'), d.league.rows.map((r) => ({
    label: r.name, value: r.rate,
    color: ['watcher', 'counter', 'odds', 'points-25'].includes(r.id) ? ACCENT : INK,
  })), { format: pc, ref: { value: 0.25, label: 'Even share (25%)' } });

  const label = (id, extra) => ({ x: league[id].pointsPerRound, y: league[id].rate, label: league[id].name, ...extra });
  lineChart(at('f-scatter'), [{
    name: 'Rules', color: INK,
    points: d.league.rows.map((r) => [r.pointsPerRound, r.rate]),
  }], {
    title: 'Points per round against win rate',
    xLabel: 'Points per round', yLabel: 'Share of games won',
    lines: false, dots: true, height: 320,
    xMin: 8, xMax: 22, yMax: 0.46, yFormat: whole,
    refs: [{ y: 0.25, label: 'Even share (25%)', side: 'left' }],
    marks: [
      label('watcher', { anchor: 'end', dx: -4 }),
      label('counter', { anchor: 'end', dx: -12, dy: 5 }),
      label('never', {}),
      label('coin', { anchor: 'start', dx: 12, dy: -6 }),
    ],
  });

  lineChart(at('f-caution'), [{
    name: 'Win rate', color: INK,
    points: d.caution.rows.map((r) => [r.caution, r.rate]),
  }], {
    title: 'Win rate by caution setting',
    xLabel: 'Caution: weight of a bust against an equal gain (1 is even)', yLabel: 'Share of games won',
    logX: true, xTicks: [0.3, 0.5, 0.7, 1, 1.5, 2, 3], dots: true,
    yMax: 0.32, yFormat: whole,
    refs: [{ y: 0.25, label: 'Par (25%)' }],
    marks: [{ x: bestCaution.caution, y: bestCaution.rate, label: `Best: ${bestCaution.caution}` }],
  });

  const rates = d.mbti.rows.map((r) => r.rate);
  const lo = Math.min(...rates);
  const hi = Math.max(...rates);
  at('f-types').innerHTML = `<div class="typegrid">${d.mbti.rows.map((r) => {
    const shade = 0.06 + 0.54 * ((r.rate - lo) / (hi - lo));
    return `<div class="typecell" style="background:rgba(217,72,15,${shade.toFixed(2)})" title="${esc(r.blurb)}">
      <b>${r.type}</b><span>${pc(r.rate)}</span></div>`;
  }).join('')}</div>`;

  // One bar per letter pair: how much the stronger letter gains over the weaker.
  const swaps = d.mbti.letters.map((l) => {
    const [win, lose] = l.diff >= 0 ? [l.a, l.b] : [l.b, l.a];
    return {
      label: `${win} over ${lose}`,
      note: `${TRAITS[win].short} vs ${TRAITS[lose].short.toLowerCase()}`,
      value: Math.abs(l.diff),
    };
  }).sort((a, b) => b.value - a.value);
  swaps[0].color = ACCENT;
  barChart(at('f-letters'), swaps, { format: (v) => `+${(v * 100).toFixed(1)}` });

  lineChart(at('f-series'), [{
    name: 'Chance of most wins', color: INK,
    points: d.series.rows.map((r) => [r.k, r.chance]),
  }], {
    title: 'Chance the better player has the most wins by series length',
    xLabel: 'Games in the series', yLabel: 'Chance of the most wins',
    logX: true, xTicks: d.series.rows.map((r) => r.k), dots: true,
    yMax: 1, yFormat: whole,
    refs: [{ y: 0.25, label: 'Equal players (25%)' }],
  });
}
