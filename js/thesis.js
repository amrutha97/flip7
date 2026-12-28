// The Thesis page: one argument about how Flip 7 is won, from the arithmetic
// of the deck to the simulated games. Numbers come from theory.js and
// data/results.json, so the words cannot drift from either.
import { lineChart } from './charts.js';
import { loadResults } from './data.js';
import { curves, breakEvenTotal } from './theory.js';

const pc = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const num = (n) => n.toLocaleString('en-US');

const chapter = (n, title, body) => `
  <article class="finding">
    <div class="kicker">Chapter ${n}</div>
    <h2>${title}</h2>
    ${body}
  </article>`;

const figure = (id, title, caption) => `
  <div class="figure"><h3>${title}</h3><div id="${id}" class="chart"></div><p class="caption">${caption}</p></div>`;

export async function renderThesis(root) {
  const d = await loadResults(root);
  if (!d) return;
  const by = (rows, key) => Object.fromEntries(rows.map((r) => [r[key], r]));
  const league = by(d.league.rows, 'id');
  const habit = by(d.habits.rows, 'key');
  const caution = by(d.caution.rows, 'caution');
  const series = by(d.series.rows, 'k');
  const sweep = by(d.sweep.rows, 'limit');
  const { watcher, counter, odds } = league;
  const stay25 = league['points-25'];
  const best = d.caution.rows.reduce((a, b) => (b.rate > a.rate ? b : a));
  const change = (key) => Math.abs((habit[key].rate - 0.25) * 100).toFixed(1);
  const lines = [3, 4, 5].map(breakEvenTotal);
  const three = curves(3);

  root.innerHTML = `
    <h1>How to win at Flip 7</h1>
    <p class="lede">A thesis on when to stop, argued from the deck and tested on ${(d.meta.totalGames / 1e6).toFixed(1)} million simulated games.</p>

    <div class="abstract">
      <h4>Abstract</h4>
      <p>
        Flip 7 looks like a game about avoiding busts. I argue that it is a game about accepting
        the right number of them. The deck is built so that the risk of a bust rises in step with
        the points at stake, which puts a natural stopping line near 25 points. A player who
        stops there busts in ${pc(sweep[25].bustRate, 0)} of rounds and still wins more than
        an even share of games. The gains beyond that line come from remembering that the prize is first
        place, not points: lean slightly bold, and let the scoreboard overrule the odds in the
        final round.
      </p>
    </div>

    ${chapter(1, 'The deck sets the price of greed', `
      <p>
        The deck holds twelve 12s, eleven 11s, and so on down to one 1, plus a single 0. Once you
        hold a card of value <i>n</i>, there are <i>n</i> - 1 copies left that would bust you. Add
        that up over a hand of <i>k</i> different numbers totalling <i>H</i>, with no 0 among
        them and the rest of the deck unseen, and every value turns into a count of dangerous cards:
      </p>
      <p class="formula">chance of a bust = (<i>H</i> - <i>k</i>) / (94 - <i>k</i>)</p>
      <p>
        With a deck of nearly 100 cards, that is close to <i>H</i> percent. A hand of 8, 9 and 10
        is worth 27 points and busts ${pc((27 - 3) / (94 - 3), 0)} of the time on the next card.
        Your score is also your risk, and you can read one off the other.
      </p>
    `)}

    ${chapter(2, 'So there is a line, and it can be calculated', `
      <p>
        A bust costs the whole hand, so the average cost of another card is the risk times the
        hand. Both grow with <i>H</i>, which makes the cost grow roughly with its square. The
        average gain goes the other way: the more high cards you hold, the fewer are left that
        would help. A rising curve and a falling one cross once.
      </p>
      ${figure('t-cross', 'Average gain and cost of one more card, holding three number cards', `
        Calculated exactly, over every possible hand of three different numbers with a full deck
        behind it. Action cards count as zero.`)}
      <p>
        Hitting first costs more than it gains at ${lines[0]} points with three cards, ${lines[1]}
        with four and ${lines[2]} with five. Nothing was simulated to get those numbers. The simulated games agree: among
        players who all bank at the same total, tried in steps of five, 25 earns the most at
        ${sweep[25].pointsPerRound.toFixed(1)} points a round.
      </p>
      <p>
        At that line a player busts in ${pc(sweep[25].bustRate, 0)} of rounds. Banking at 15 cuts
        that to ${pc(sweep[15].bustRate, 0)} and earns less, ${sweep[15].pointsPerRound.toFixed(1)}
        points a round. The busts are part of the price, not evidence of bad play.
      </p>
    `)}

    ${chapter(3, 'Points are not the prize', `
      <p>
        If points were everything, the best player would be the one who weighs gain and cost
        evenly. That is not what happens. One card counter was given a caution dial and played
        against three neutral copies. It won most often at ${best.caution}, where a bust counts for
        less than an equal gain: ${pc(best.rate)} of games, against an even share of 25%. It did so
        while scoring slightly fewer points per round than the neutral setting.
      </p>
      ${figure('t-nerve', 'Share of games won, by how heavily a bust is weighed', `
        ${num(d.caution.games)} games per setting. The horizontal axis is on a ratio scale.`)}
      <p>
        The penalty is lopsided. Weighing a bust double drops the win rate to ${pc(caution[2].rate)};
        weighing it at half leaves it at ${pc(caution[0.5].rate)}. My explanation is that second
        place pays nothing, so a player with more spread in their scores finishes first more often.
        The simulations fit that account but do not prove it.
      </p>
      <p>
        The final round makes the same point more sharply. If a rival has banked a winning total,
        staying below it is a certain loss and any risk is worth taking. A card counter who knows
        this wins ${pc(watcher.rate)} at mixed tables, against ${pc(counter.rate)} for one who does
        not, on fewer points a round.
      </p>
    `)}

    ${chapter(4, 'What skill is worth', `
      <p>
        At random tables of four, where an even share is 25%, stopping at 25 wins
        ${pc(stay25.rate)}. Working out the odds each turn wins ${pc(odds.rate)}, counting cards
        ${pc(counter.rate)}, and adding the scoreboard ${pc(watcher.rate)}. Changing one habit at a
        time tells the same story: the scoreboard adds ${change('scoreboard')} points of win rate and
        counting adds ${change('counts')}, while playing too carefully costs ${change('careful')}.
      </p>
      <p>
        The other players matter too. Using Freeze and Flip Three gently, instead of against the
        leader and the riskiest hand, costs ${change('gentle')} points.
      </p>
      <p>
        None of this makes winning likely. The best of these players, seated against three who
        stop at 25, wins ${pc(series[1].chance)} of single games. After 50 games it has the most
        wins ${pc(series[50].chance, 0)} of the time.
      </p>
    `)}

    ${chapter(5, 'Where the argument is weak', `
      <ul>
        <li><b>It looks one card ahead.</b> The line comes from asking whether the next card pays,
          not the next three. A player who plans further could do better.</li>
        <li><b>The opponents are fixed rules.</b> They never adapt, bluff or gang up. Against
          people, the best amount of boldness may differ.</li>
        <li><b>Most tests use four players.</b> The case for boldness rests on beating three
          others, and may change with the size of the table.</li>
        <li><b>The habits were tested one at a time.</b> Their gains should not be added together.</li>
      </ul>
    `)}

    ${chapter(6, 'Conclusion', `
      <p>
        Flip until you hold about 25 points, then bank. Take every free card. When a decision is
        close, flip. In the final round, forget the odds and read the scoreboard. Expect to bust in
        about three rounds of ten and to lose most games even when you play well.
      </p>
      <p class="lesson">A player who never busts is stopping too soon. The aim is to
        fail at the right rate, for the right prize.</p>
    `)}`;

  const shown = three.filter((t) => t.total >= 3);
  lineChart(document.getElementById('t-cross'), [
    { name: 'Average gain', color: 'var(--good)', points: shown.map((t) => [t.total, t.gain]) },
    { name: 'Average cost', color: 'var(--bad)', points: shown.map((t) => [t.total, t.loss]) },
  ], {
    title: 'Average gain and cost of one more card by hand total',
    xLabel: 'Hand total in points', yLabel: 'Points', yMin: 0,
    marks: [{ x: lines[0], y: three.find((t) => t.total === lines[0]).loss, label: `Cost passes gain at ${lines[0]}`, dx: -12, dy: -12, anchor: 'end' }],
  });
  lineChart(document.getElementById('t-nerve'), [{
    name: 'Win rate', color: 'var(--plot)', points: d.caution.rows.map((r) => [r.caution, r.rate]),
  }], {
    title: 'Win rate by caution setting',
    xLabel: 'Weight of a bust against an equal gain (1 is even)', yLabel: 'Share of games won',
    logX: true, xTicks: [0.3, 0.5, 0.7, 1, 1.5, 2, 3], dots: true,
    yMax: 0.32, yFormat: (x) => `${Math.round(x * 100)}%`,
    refs: [{ y: 0.25, label: 'Even share (25%)' }],
    marks: [{ x: best.caution, y: best.rate, label: `Best: ${best.caution}` }],
  });
}
