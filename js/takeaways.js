// The rules worth remembering, each with what it was measured to be worth.
// Shown on both the Playbook and the Thesis. d is data/results.json and h is
// data/heuristics.json.

export const points = (x) => `${x < 0 ? '-' : '+'}${Math.abs(x * 100).toFixed(1)}`;
const top = (rows, key) => rows.reduce((a, b) => (b[key] > a[key] ? b : a));

// The figures both pages quote, picked out once.
export function readings(h) {
  const line = Object.fromEntries(h.line.map((r) => [r.line, r]));
  const rung = Object.fromEntries(h.ladder.map((r) => [r.name, r]));
  const size = (n) => top(h.tableSize.filter((r) => r.players === n), 'rate');
  const base = (rows) => rows.find((r) => r.line === 25).rate;
  const gain = (rows) => { const best = top(rows, 'rate'); return { line: best.line, worth: best.rate - base(rows) }; };
  return {
    line, rung, size,
    forPoints: top(h.line, 'pointsPerRound'), forWins: top(h.line, 'rate'),
    urgent: gain(h.urgent), behind: gain(h.behind), ahead: gain(h.ahead), six: gain(h.six),
    experts: Object.fromEntries(h.experts.map((r) => [r.id, r])),
  };
}

export function takeaways(d, h) {
  const r = readings(h);
  const gentle = d.habits.rows.find((x) => x.key === 'gentle').rate - 0.25;
  const { forPoints, forWins } = r;
  const early = r.line[forWins.line - 8];
  const late = r.line[forWins.line + 8];
  const rule = (title, text, worth) => `
    <li><div><b>${title}</b><span>${text}</span></div>${worth ? `<em>${worth}</em>` : ''}</li>`;
  return `<ol class="rules worth">
    ${rule(`Bank at ${forWins.line}.`, `Stopping at ${forPoints.line} earns the most points, but ${forWins.line} wins the most games. The gain shown is over stopping at 24.`, points(forWins.rate - r.line[24].rate))}
    ${rule('If you must miss, miss late.', `Stopping 8 points too early (at ${early.line}) costs ${((forWins.rate - early.rate) * 100).toFixed(1)} points of win rate. Stopping 8 too late (at ${late.line}) costs ${((forWins.rate - late.rate) * 100).toFixed(1)}.`, points(early.rate - forWins.rate))}
    ${rule(`When a rival ahead of you reaches 175, stretch to ${r.urgent.line}.`, 'They can win next round, so a modest score no longer helps you.', points(r.urgent.worth))}
    ${rule('In the last round, play the scoreboard.', 'If a rival has banked a winning total, never stop below it. If you have already won, stop.', points(r.rung.scoreboard.rate - r.rung.line28.rate))}
    ${rule('Otherwise, ignore the scores.', `Changing your line because you are 40 behind gained at most ${(r.behind.worth * 100).toFixed(1)} points. Changing it because you are 40 ahead gained nothing that stands out from noise.`, '')}
    ${rule('Freeze the leader. Give Flip Three to the biggest hand.', 'Playing them gently instead is what costs you.', points(gentle))}
    ${rule('Always take a free card.', 'With no number cards, or with a Second Chance in hand, the next card cannot bust you.', '')}
  </ol>
  <p class="caption">The figure on the right is the change in win rate, in percentage points, from following the rule or
    from breaking it. Each was measured separately, so they do not add up exactly.</p>`;
}
