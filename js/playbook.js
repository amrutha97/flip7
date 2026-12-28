// The Playbook page: every heuristic the simulations support, written up in
// the order it would be used at the table. The numbers are read from
// data/results.json, so the words cannot drift from the data.
import { lineChart, divergingBars, esc } from './charts.js';
import { loadResults } from './data.js';
import { MOOD, CHASE_FROM, CAUTION } from './strategies.js';
import { VOCAB } from './prompt.js';
import { FLIP7_BONUS, TARGET } from './engine.js';

const pc = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const whole = (x) => `${Math.round(x * 100)}%`;
const num = (n) => n.toLocaleString('en-US');
const signed = (x, d = 1) => `${x < 0 ? '-' : '+'}${Math.abs(x).toFixed(d)}`;
const PAR = 0.25;

const HABITS = {
  scoreboard: ['Plays the scoreboard', 'in the final round'],
  counts: ['Counts cards', 'instead of assuming a full deck'],
  bold: ['Leans bold', 'a gain weighs 1.5 times a bust'],
  comeback: ['Presses when behind', `and sits on a lead of ${MOOD.gap} or more`],
  tilt: ['Goes bolder after a bust', 'for one round'],
  gunshy: ['Goes careful after a bust', 'for one round'],
  gentle: ['Gentle with action cards', 'freezes the biggest hand, keeps Flip Three'],
  chase7: ['Chases Flip 7', `never stops on ${CHASE_FROM} or more numbers`],
  careful: ['Leans careful', 'a bust weighs 1.5 times a gain'],
};

const section = (kicker, title, body) => `
  <article class="finding">
    <div class="kicker">${kicker}</div>
    <h2>${title}</h2>
    ${body}
  </article>`;

const figure = (id, title, caption) => `
  <div class="figure">
    <h3>${title}</h3>
    <div id="${id}" class="chart"></div>
    ${caption ? `<p class="caption">${caption}</p>` : ''}
  </div>`;

// Hand total at which one more card stops paying, for one row of the grid.
function breakEven(row, bucket) {
  const cell = row.cells.find((c) => c.ev < 0);
  return cell ? cell.col * bucket : null;
}

function heatmap(card) {
  const head = Array.from({ length: card.columns }, (_, col) => (
    col === card.columns - 1 ? `${col * card.bucket}+` : `${col * card.bucket}-${col * card.bucket + card.bucket - 1}`
  ));
  const rows = card.rows.map((row) => {
    const cells = new Map(row.cells.map((c) => [c.col, c]));
    const edge = row.cells.find((c) => c.ev < 0)?.col;
    const line = head.map((_, col) => {
      const c = cells.get(col);
      if (!c) return '<div class="cell none"></div>';
      const strength = c.ev >= 0 ? Math.min(1, c.ev / 8) : Math.min(1, -c.ev / 20);
      const color = c.ev >= 0 ? '61,220,151' : '255,93,93';
      return `<div class="cell${col === edge ? ' edge' : ''}" style="background:rgba(${color},${(0.14 + 0.6 * strength).toFixed(2)})"
        title="${whole(c.risk)} chance the next card busts">${signed(c.ev)}<small>${whole(c.risk)}</small></div>`;
    }).join('');
    return `<div class="rw">${row.held} ${row.held === 1 ? 'card' : 'cards'}</div>${line}`;
  }).join('');
  return `<div class="heat-wrap"><div class="heat" style="--cols:${card.columns}">
    <div class="hd"></div>${head.map((h) => `<div class="hd">${h}</div>`).join('')}${rows}</div></div>`;
}

export async function renderPlaybook(root) {
  const d = await loadResults(root);
  if (!d) return;

  const league = Object.fromEntries(d.league.rows.map((r) => [r.id, r]));
  const habit = Object.fromEntries(d.habits.rows.map((r) => [r.key, r]));
  const caution = Object.fromEntries(d.caution.rows.map((r) => [r.caution, r]));
  const series = Object.fromEntries(d.series.rows.map((r) => [r.k, r]));
  const letters = Object.fromEntries(d.mbti.letters.map((l) => [l.a + l.b, l]));
  const delta = (key) => (habit[key].rate - PAR) * 100;
  const pts = (key) => Math.abs(delta(key)).toFixed(1);
  const stay25 = league['points-25'];
  const { odds, counter, watcher } = league;
  const bestCaution = d.caution.rows.reduce((a, b) => (b.rate > a.rate ? b : a));

  // The grid, read for the rules of thumb.
  const { bucket } = d.card;
  const byHeld = Object.fromEntries(d.card.rows.map((r) => [r.held, r]));
  const lines = [3, 4, 5].map((held) => breakEven(byHeld[held], bucket));
  const line = Math.max(...lines);
  const sameLine = lines.every((x) => x === line);
  const lineSix = breakEven(byHeld[6], bucket);
  const at = (held, total) => byHeld[held].cells.find((c) => c.col === total / bucket);
  const riskAtLine = at(3, line).risk;
  const flipThreeCap = 1 - 0.5 ** (1 / 3); // per-card risk at which three cards are a coin toss
  const dupAtChase = d.duplicates.rows.find((r) => r.held === CHASE_FROM).chance;
  const ladder = [
    [stay25, `Bank at ${line}`, 'Add up your hand and stop at the line. Nothing else.'],
    [odds, 'Work out the odds', 'Weigh what a card gains on average against what a bust would cost. No memory needed.'],
    [counter, 'Count the cards', 'The same sums, with the cards already played taken out of the deck.'],
    [watcher, 'Play the scoreboard', 'In the final round, chase a rival who has banked a win, and stop once the game is won.'],
  ];

  root.innerHTML = `
    <h1>The Flip 7 <em>playbook</em></h1>
    <p class="lede">
      Every rule of thumb the simulations support, in the order you would use it at the table,
      with the chart that backs each one. The numbers come from
      ${(d.meta.totalGames / 1e6).toFixed(1)} million simulated games.
    </p>

    <h2>Seven rules, in order</h2>
    <ol class="rules">
      <li><div><b>An empty hand or a Second Chance means hit.</b>
        <span>With no number cards nothing can bust, and a Second Chance absorbs the next duplicate.
        Either way the card is free.</span></div></li>
      <li><div><b>Below ${line} points, hit. At ${line} or more, bank.</b>
        <span>One more card is worth about ${signed(at(3, 10).ev, 0)} points with a hand of around 10,
        ${signed(at(3, line - bucket).ev, 0)} just under ${line} and ${signed(at(3, line).ev, 0)} just over.</span></div></li>
      <li><div><b>Your bust risk is about your number-card total, read as a percent.</b>
        <span>A hand of ${line} to ${line + bucket - 1} in number cards busts on the next card about
        ${whole(riskAtLine)} of the time.</span></div></li>
      <li><div><b>With six number cards, keep going until ${lineSix}.</b>
        <span>The seventh different number pays ${FLIP7_BONUS} extra points, which moves the line.</span></div></li>
      <li><div><b>When in doubt, lean bold.</b>
        <span>Leaning bold gained ${pts('bold')} points of win rate. Leaning careful by the same
        amount lost ${pts('careful')}.</span></div></li>
      <li><div><b>In the final round, play the scoreboard.</b>
        <span>If a rival has banked a winning score, staying loses for certain, so keep flipping.
        If you have already won, stop.</span></div></li>
      <li><div><b>Freeze the leader. Give Flip Three to the biggest hand.</b>
        <span>Going easy with the action cards cost ${pts('gentle')} points of win rate.</span></div></li>
    </ol>

    ${section('Hit or stay', `The line sits at ${line}, however many cards it took`, `
      <p>
        Each cell is the average number of points one more card is worth, after taking off what a
        bust would cost. Green means hit and red means bank. The small figure is the chance that
        the next card busts.
      </p>
      ${figure('p-heat', 'Average points gained by one more card, by cards held and hand total', `
        Columns are the hand total in points. The white bar marks where hitting stops paying.
        Source: every hit in ${num(d.card.games)} games between players who never stop, with the
        cards already played counted. Hands with a bonus card or a Second Chance are left out, and
        so are cells with fewer than 300 hits.`)}
      <p>
        ${sameLine
    ? `Read along any row from three cards to five and the sign flips in the same place, at ${line} points.`
    : `From three cards to five, the sign flips between ${Math.min(...lines)} and ${line} points.`}
        How many cards it took to get there makes little difference. One or two number cards
        cannot add up to ${line}, so those rows are green all the way across.
      </p>
      <p>
        Two things set the line. Card 12 has twelve copies in the deck and card 3 has three, so
        the cards worth most are also the likeliest to come round again. That is why the chance
        of a duplicate tracks the hand total so closely. And a bust costs the whole hand. Both the
        risk and the stake rise with the total, so the cost of another card climbs steeply while
        the gain from it does not climb at all.
      </p>
      <p>
        Six cards is the exception. The seventh different number pays a ${FLIP7_BONUS}-point bonus,
        so hitting keeps paying until ${lineSix}.
      </p>
    `)}

    ${section('Effort', 'The first rung of the ladder is most of the climb', `
      <p>
        Fifteen plain rules played ${num(d.league.games)} games at random tables of four, where
        an even share of wins is 25%. Each of these four asks a little more of the player than
        the one before.
      </p>
      <div class="figure">
        <h3>Share of games won, and what each step adds</h3>
        <div class="ladder-steps">
          ${ladder.map(([row, title, text], i) => `
            <div class="step">
              <div><b>${title}</b><small>${text}</small></div>
              <span class="up">${i ? `${signed((row.rate - ladder[i - 1][0].rate) * 100)}` : ''}</span>
              <span class="rate">${pc(row.rate)}</span>
            </div>`).join('')}
        </div>
      </div>
      <p>
        Banking at ${line} needs no arithmetic beyond adding up a hand, and it already scores
        ${stay25.pointsPerRound.toFixed(1)} points a round against ${counter.pointsPerRound.toFixed(1)}
        for the card counter. Banking at ${line + bucket} scores less
        (${league[`points-${line + bucket}`].pointsPerRound.toFixed(1)} a round) and wins slightly
        more often (${pc(league[`points-${line + bucket}`].rate)}), which is rule 5 at work. The
        <a href="#findings">Findings</a> page has all fifteen rules.
      </p>
    `)}

    ${section('Habits', 'Which habits pay, and which cost', `
      <p>
        Take a player who simply plays the odds, change one habit, and seat them against three
        unchanged copies. An even share is 25%, so each bar is the win rate that one habit gained
        or lost, in percentage points.
      </p>
      ${figure('p-habits', 'Win rate gained or lost by one habit, in percentage points', `
        Source: ${num(d.habits.games)} games per habit. Each bar is good to about
        ±${(200 * Math.max(...d.habits.rows.map((r) => r.se))).toFixed(1)} points. An unchanged player in the same seat won
        ${pc(habit.none.rate)}.`)}
      <p>
        Watching the scoreboard (${signed(delta('scoreboard'))}) and counting cards
        (${signed(delta('counts'))}) are worth about the same. The scoreboard is far less work: it
        only comes up in the final round.
      </p>
      <p>
        Boldness paid in every form it was tried. Leaning bold gained ${pts('bold')} points. Going
        bolder for a round after a bust sounds like a mistake, and it gained ${pts('tilt')}. The
        opposite reflex, tightening up after a bust, lost ${pts('gunshy')}.
      </p>
      <p>
        The expensive habits are leaning careful (${signed(delta('careful'))}), refusing to stop
        near Flip 7 (${signed(delta('chase7'))}) and going easy with action cards
        (${signed(delta('gentle'))}). Chasing the bonus from ${CHASE_FROM} cards means taking a
        card when the next number is a duplicate ${whole(dupAtChase)} of the time.
      </p>
    `)}

    ${section('Nerve', 'Lean bold, but only a little', `
      <p>
        Give one card counter a caution dial and seat it against three copies with the dial at 1.
        Above 1 a bust weighs more than an equal gain; below 1 it weighs less. The best setting
        is ${bestCaution.caution}, which wins ${pc(bestCaution.rate)}.
      </p>
      ${figure('p-caution', 'Share of games won, by how cautious the player is', `
        Source: ${num(d.caution.games)} games per setting. The horizontal axis is on a ratio scale.`)}
      <p>
        The curve is lopsided. Weighing a bust twice as heavily as a gain drops the win rate to
        ${pc(caution[2].rate)}. Weighing a gain twice as heavily leaves it at ${pc(caution[0.5].rate)}.
        The likely reason is that only first place counts, and a bolder player has more of the big
        rounds that finishing first takes.
      </p>
    `)}

    ${section('Action cards', 'Three cards that are about the other players', `
      <p>
        <b>Freeze</b> ends a player's round on the spot and banks what they hold. Aim it at
        whoever is ahead on the board with little in hand this round, which locks the leader into
        a small round. Freezing the biggest hand does its owner a favour.
      </p>
      <p>
        <b>Flip Three</b> forces three cards in a row. Give it to the hand likeliest to bust,
        which is the one with the biggest number total. If every hand is small, take it yourself.
        A hand gets through three cards more often than not while its bust risk is under
        ${whole(flipThreeCap)} a card, which by rule 3 is a number total of about
        ${Math.round(flipThreeCap * 100)}.
      </p>
      <p>
        <b>Second Chance</b> absorbs one duplicate, so the next card is free and always worth
        taking. Nobody can hold two. A spare has to be passed on, and the player furthest behind
        is the safest place for it.
      </p>
      <p>
        Among the sixteen MBTI personalities, the eight who use these cards ruthlessly have a
        win rate ${(Math.abs(letters.TF.diff) * 100).toFixed(1)} points higher than the eight who
        are gentle with them.
      </p>
    `)}

    ${section('Endgame', 'The final round is a different game', `
      <p>
        Once somebody can reach ${TARGET}, the odds are no longer the whole story. Two situations
        settle the decision outright.
      </p>
      <ul>
        <li>A rival has banked a total of ${TARGET} or more that beats yours. Staying loses for
          certain, so every hit is free, whatever the bust risk.</li>
        <li>You are past ${TARGET}, ahead of everyone who has banked, and nobody else is still
          flipping. Another card can only lose the game, so stop.</li>
      </ul>
      <p>
        The scoreboard watcher does exactly this and is otherwise a card counter. It scores fewer
        points a round (${watcher.pointsPerRound.toFixed(1)} against ${counter.pointsPerRound.toFixed(1)})
        and wins more games (${pc(watcher.rate)} against ${pc(counter.rate)}).
      </p>
    `)}

    ${section('Luck', 'Playing well still loses most single games', `
      <p>
        Seat the scoreboard watcher against three players who bank at ${line}. It wins
        ${pc(series[1].chance)} of single games, where an even share is 25%. Over a series, the
        chance that it finishes with the most wins is ${whole(series[10].chance)} after 10 games
        and ${whole(series[50].chance)} after 50. One evening says very little about who played well.
      </p>
    `)}

    ${section('Write your own', 'What a description can change', `
      <p>
        On the <a href="#play">live table</a>, each player is a sentence or two. The words are
        matched against a list of phrases, and each match sets one of these dials. Anything
        not mentioned stays at its default: an even-handed odds player who does not count cards,
        ignores the scoreboard and is ruthless with action cards.
      </p>
      <div class="heat-wrap">
        <table class="vocab">
          <thead><tr><th>Dial</th><th>What it does</th><th>Words that set it</th></tr></thead>
          <tbody>
            ${VOCAB.map((v) => `<tr><td>${esc(v.dial)}</td><td>${esc(v.does)}</td>
              <td>${v.examples.map(([text]) => esc(text)).join('<br>')}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
      <p class="caption">
        After a bust, "bolder" multiplies caution by ${MOOD.bolder} for a round and "careful" by
        ${MOOD.careful}. A player who presses when behind multiplies it by ${MOOD.behind} when
        ${MOOD.gap} or more points behind the leader, and by ${MOOD.ahead} when that far ahead.
        The MBTI letters J and P set caution to ${CAUTION.J} and ${CAUTION.P.toFixed(2)}.
      </p>
    `)}`;

  document.getElementById('p-heat').innerHTML = heatmap(d.card);

  divergingBars(
    document.getElementById('p-habits'),
    d.habits.rows
      .filter((r) => HABITS[r.key])
      .map((r) => ({ label: HABITS[r.key][0], note: HABITS[r.key][1], value: (r.rate - PAR) * 100 }))
      .sort((a, b) => b.value - a.value),
    { format: (v) => signed(v) },
  );

  lineChart(document.getElementById('p-caution'), [{
    name: 'Win rate', color: 'var(--plot)',
    points: d.caution.rows.map((r) => [r.caution, r.rate]),
  }], {
    title: 'Win rate by caution setting',
    xLabel: 'Caution: weight of a bust against an equal gain (1 is even)', yLabel: 'Share of games won',
    logX: true, xTicks: [0.3, 0.5, 0.7, 1, 1.5, 2, 3], dots: true,
    yMax: 0.32, yFormat: whole,
    refs: [{ y: PAR, label: 'Par (25%)' }],
    marks: [{ x: bestCaution.caution, y: bestCaution.rate, label: `Best: ${bestCaution.caution}` }],
  });
}
