// The Thesis page: one argument about how Flip 7 is won, from the arithmetic
// of the deck to the simulated games. Numbers come from theory.js and the two
// data files, so the words cannot drift from them.
import { lineChart } from './charts.js';
import { loadResults, loadHeuristics } from './data.js';
import { curves, breakEvenTotal, lookAhead } from './theory.js';
import { takeaways, readings, points } from './takeaways.js';

const pc = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const whole = (x) => `${Math.round(x * 100)}%`;
const num = (n) => n.toLocaleString('en-US');

const chapter = (n, title, body) => `
  <article class="finding">
    <div class="kicker">Chapter ${n}</div>
    <h2>${title}</h2>
    ${body}
  </article>`;

const figure = (id, title, caption) => `
  <div class="figure"><h3>${title}</h3><div id="${id}" class="chart"></div><p class="caption">${caption}</p></div>`;

const STEPS = {
  line25: ['Bank at 25', 'The line that is best for points, near enough.'],
  line28: ['Bank at 28', 'The line that is best for wins.'],
  scoreboard: ['Play the last round by the scoreboard', 'Never stop below a banked winning score; stop once you have won.'],
  urgent: ['Stretch to 40 when a rival is close', 'Only when they are ahead of you with 175 or more.'],
  six: ['Stretch to 40 with six number cards', 'The seventh pays a 15-point bonus.'],
};

export async function renderThesis(root) {
  const d = await loadResults(root);
  const h = await loadHeuristics(root);
  if (!d || !h) return;
  const r = readings(h);
  const { forPoints, forWins, rung, experts } = r;
  const lines = [3, 4, 5].map(breakEvenTotal);
  const three = curves(3);
  const ahead = lookAhead();
  const final = rung.six;
  const { counter, watcher } = experts;
  const busts = Object.fromEntries(d.sweep.rows.map((x) => [x.limit, x.bustRate]));
  const k50 = d.series.rows.find((x) => x.k === 50);
  const total = d.meta.totalGames + h.meta.totalGames;

  root.innerHTML = `
    <h1>How to win at Flip 7</h1>
    <p class="lede">A thesis on when to stop, argued from the deck and tested on ${Math.round(total / 1e6)} million simulated games.</p>

    <div class="abstract">
      <h4>Abstract</h4>
      <p>
        Flip 7 is a game about one decision: when to stop. The deck ties the risk of a bust to the
        points at stake, which puts the best stopping line for points at about ${forPoints.line}.
        But points are not the prize. Only first place counts, and that moves the best line up to
        about ${forWins.line}, and further still when a rival is about to win. A player with a few
        rules they can remember wins ${pc(final.rate)} of games against three who bank at 25.
        That beats a card counter who weighs the exact odds on every turn, at ${pc(counter.rate)}.
      </p>
    </div>

    <h2>What to take away</h2>
    ${takeaways(d, h)}

    ${chapter(1, 'Your score is your risk', `
      <p>
        The deck holds twelve 12s, eleven 11s, and so on down to one 1, plus a single 0. Once you
        hold a card of value <i>n</i>, <i>n</i> - 1 copies are left that would bust you. Take a hand
        of <i>k</i> different numbers totalling <i>H</i>, with no 0 among them and the rest of the
        deck unseen, and the dangerous cards add up to:
      </p>
      <p class="formula">chance of a bust = (<i>H</i> - <i>k</i>) / (94 - <i>k</i>)</p>
      <p>
        That is close to <i>H</i> percent. A hand of 8, 9 and 10 is worth 27 points and busts
        ${pc((27 - 3) / (94 - 3), 0)} of the time on the next card.
      </p>
    `)}

    ${chapter(2, 'So there is a best line for points', `
      <p>
        A bust costs the whole hand, so the average cost of a card is the risk times the hand. Both
        grow with <i>H</i>, so the cost climbs roughly with its square. The average gain slowly
        falls, because the high cards you hold are no longer there to draw.
      </p>
      ${figure('t-cross', 'Average gain and cost of one more card, holding three number cards', `
        Calculated exactly, over every possible hand of three different numbers with a full deck
        behind it. Action cards count as zero.`)}
      <p>
        The curves cross at ${lines[0]} points with three cards, ${lines[1]} with four and
        ${lines[2]} with five. The simulations land in the same place: against three players who
        bank at 25, a line of ${forPoints.line} earns the most, ${forPoints.pointsPerRound.toFixed(1)}
        points a round.
      </p>
      <p>
        This only looks one card ahead, so I checked whether planning further would help. For a deck
        of number cards alone the best possible play can be solved exactly. It averages
        ${ahead.best.toFixed(3)} points a round, against ${ahead.simple.toFixed(3)} for the one-card
        rule. Thinking further ahead is worth almost nothing.
      </p>
    `)}

    ${chapter(3, 'But the line that wins is higher', `
      <p>
        The same sweep, scored by games won instead of points, peaks later. Banking at
        ${forWins.line} wins ${pc(forWins.rate)}, more than at ${forPoints.line}
        (${pc(forPoints.rate)}), on fewer points a round.
      </p>
      ${figure('t-line', 'Share of games won, by stopping line', `
        One player using each line against three who bank at 25. ${num(h.line[0].games)} games per
        line, each good to about ±0.1 points.`)}
      <p>
        The curve is lopsided. Eight points too early costs
        ${((forWins.rate - r.line[forWins.line - 8].rate) * 100).toFixed(1)} points of win rate; eight
        too late costs ${((forWins.rate - r.line[forWins.line + 8].rate) * 100).toFixed(1)}. Caution
        feels safe and is the more expensive mistake.
      </p>
      <p>
        My explanation is that second place pays nothing, so a player with bigger swings finishes
        first more often. If that is right, the best line should rise as more rivals compete for
        first place. It does: of the lines tested, the best was ${r.size(2).line} with two players,
        and ${r.size(4).line} with four and ${r.size(6).line} with six.
      </p>
      ${figure('t-size', 'Win rate compared with an even share, by table size', `
        1.0 is an even share of wins for that many players. ${num(h.tableSize[0].games)} games per point.`)}
    `)}

    ${chapter(4, 'When the scores should change your mind', `
      <p>
        Most people press when they are behind and protect a lead. I tested both, along with the
        case where a rival is about to win. Each line below shows a player who banks at 25 except in
        that one situation.
      </p>
      ${figure('t-when', 'Win rate, by the line used in each situation', `
        ${num(h.urgent[0].games)} games per point, each good to about ±0.1 points.`)}
      <p>
        Being 40 points behind is a weak reason to change: the best adjustment gained
        ${(r.behind.worth * 100).toFixed(1)} points. Protecting a 40-point lead gained nothing
        measurable. What matters is a rival ahead of you with 175 or more. Stretching to
        ${r.urgent.line} then is worth ${(r.urgent.worth * 100).toFixed(1)} points, because there may
        not be another round.
      </p>
    `)}

    ${chapter(5, 'How far simple rules can go', `
      <p>
        I stacked the rules one at a time and measured each version again on fresh shuffles, so the
        result is not flattered by having picked the best of many tries.
      </p>
      <div class="figure">
        <h3>Share of games won against three players who bank at 25</h3>
        <div class="ladder-steps">
          ${h.ladder.map((row, i) => `
            <div class="step">
              <div><b>${STEPS[row.name][0]}</b><small>${STEPS[row.name][1]}</small></div>
              <span class="up">${i ? points(row.rate - h.ladder[i - 1].rate) : ''}</span>
              <span class="rate">${pc(row.rate)}</span>
            </div>`).join('')}
        </div>
        <p class="caption">${num(h.ladder[0].games)} games per row, each good to about ±0.1 points.</p>
      </div>
      <p>
        At the same table a card counter, who knows every card left and plays the exact odds, wins
        ${pc(counter.rate)}. The counter scores more points a round
        (${counter.pointsPerRound.toFixed(1)} against ${final.pointsPerRound.toFixed(1)}) and still
        wins less, because they play for points and the rules play for the win. Doing both is
        better again: a player who weighs the odds and also plays the scoreboard wins ${pc(watcher.rate)}.
      </p>
      <p>
        None of this makes winning likely in any one game. In a separate test, a player who won
        ${pc(d.series.rows[0].chance)} of single games had the most wins after 50 games only
        ${whole(k50.chance)} of the time.
      </p>
    `)}

    ${chapter(6, 'Where the argument is weak', `
      <ul>
        <li><b>The rivals never adapt.</b> They all bank at 25. Against bolder or smarter players the
          best line may shift.</li>
        <li><b>The top of the curve is flat.</b> Lines from 26 to 32 are within about a point of each
          other, so treat ${forWins.line} as "the high twenties", not a magic number.</li>
        <li><b>The cause is inferred.</b> The table-size result fits the idea that only first place
          matters, but does not prove it.</li>
      </ul>
    `)}

    ${chapter(7, 'Conclusion', `
      <p>
        Bank in the high twenties. Expect to bust in roughly ${whole(busts[25])} to
        ${whole(busts[30])} of rounds, and do not read that as bad play. Ignore the scores until
        somebody is about to win, then stop playing for points and play for the win.
      </p>
      <p class="lesson">Maximising your average is not the same as winning. When only first place
        counts, be a little bolder than the average says, and bolder still when time is running out.</p>
    `)}`;

  const at = (id) => document.getElementById(id);
  const shown = three.filter((t) => t.total >= 3);
  lineChart(at('t-cross'), [
    { name: 'Average gain', color: 'var(--good)', points: shown.map((t) => [t.total, t.gain]) },
    { name: 'Average cost', color: 'var(--bad)', points: shown.map((t) => [t.total, t.loss]) },
  ], {
    title: 'Average gain and cost of one more card by hand total',
    xLabel: 'Hand total in points', yLabel: 'Points', yMin: 0,
    marks: [{ x: lines[0], y: three.find((t) => t.total === lines[0]).loss, label: `Cost passes gain at ${lines[0]}`, dx: -12, dy: -12, anchor: 'end' }],
  });
  lineChart(at('t-line'), [{
    name: 'Win rate', color: 'var(--plot)', points: h.line.map((x) => [x.line, x.rate]),
  }], {
    title: 'Win rate by stopping line',
    xLabel: 'Bank when the hand reaches this many points', yLabel: 'Share of games won',
    dots: true, yMax: 0.32, yFormat: whole,
    refs: [{ y: 0.25, label: 'Even share (25%)', side: 'left' }],
    marks: [{ x: forWins.line, y: forWins.rate, label: `Most wins: ${forWins.line}` }],
  });
  const shades = ['#93c5fd', '#60a5fa', '#2563eb', '#1e40af', '#172554'];
  lineChart(at('t-size'), [2, 3, 4, 5, 6].map((n, i) => ({
    name: `${n} players`, color: shades[i],
    points: h.tableSize.filter((x) => x.players === n).map((x) => [x.line, x.rate * n]),
  })), {
    title: 'Win rate relative to an even share by stopping line and table size',
    xLabel: 'Bank when the hand reaches this many points', yLabel: 'Wins against an even share',
    dots: true, yMin: 0.6, yMax: 1.2, yFormat: (x) => x.toFixed(1), xTicks: h.tableSize.filter((x) => x.players === 2).map((x) => x.line),
    refs: [{ y: 1, label: 'Even share' }],
  });
  const series = (rows) => rows.map((x) => [x.line, x.rate]);
  lineChart(at('t-when'), [
    { name: 'A rival ahead has 175 or more', color: '#dc2626', points: series(h.urgent) },
    { name: '40 or more behind the leader', color: '#2563eb', points: series(h.behind) },
    { name: '40 or more ahead', color: '#a1a1aa', points: series(h.ahead) },
  ], {
    title: 'Win rate by the line used in each situation',
    xLabel: 'Line used in that situation', yLabel: 'Share of games won',
    dots: true, yMin: 0.23, yMax: 0.275, yFormat: whole,
    refs: [{ y: 0.25, label: 'No change' }],
  });
}
