# Flip 7 Lab

A study of one decision in the card game Flip 7: when to stop drawing.

Play it here: [amrutha97.github.io/flip7](https://amrutha97.github.io/flip7/)

![Four identical players, differing only in the score at which they stop, at a 3D table. The second half of the clip is the same hands on a landscape of the expected value of one more card.](docs/play.gif)

The four players in the clip follow the same rules. Each stops at a different score: 15, 20, 28 and 40. The bar in front of a hand climbs toward the flag at that player's stopping score. In the second view, each hand is a ball on a surface whose height is the expected change in score from drawing one more card. Above the waterline the draw gains points on average. Below it, the draw loses them.

## The game, as a decision problem

The deck has 94 cards. A number \(n\) from 1 to 12 appears \(n\) times, and 0 appears once. On a turn a player draws or stops. A repeated number ends that player's round at zero. Seven distinct numbers end the round and add 15. The first player to reach 200 wins, and the payoff of a game is 1 for that player and 0 for everyone else.

Two quantities can be maximised, and they are different.

- The expected score of a round.
- The probability of finishing first.

The experiments below estimate both.

## An identity for the risk

Fix a hand of \(k\) distinct positive numbers summing to \(H\), and suppose the rest of the deck is unseen. The cards that would bust the hand are the remaining copies of the numbers already held. Number \(n\) has \(n\) copies, so \(n-1\) remain, and those remainders sum to \(H-k\). With \(94-k\) cards unseen,

\[
\Pr(\text{bust on the next card}) = \frac{H-k}{94-k}.
\]

The probability is determined by the score and the number of cards. A hand of 8, 9 and 10 has \(H=27\) and \(k=3\), so the next card busts with probability \(24/91\).

## Where the expected score turns over

The expected gain of a draw falls slowly as high cards leave the deck. The expected cost is the bust probability times the current score, and both factors grow with \(H\), so the cost grows faster than the gain. Setting the two equal, over every hand of a given size against a full deck, gives a break-even total of 24 with three cards, 25 with four, and 26 with five. This calculation is in `js/theory.js` and uses no simulation.

The same file solves a smaller game exactly: a deck of number cards only. The optimal policy averages 18.565 points a round. The policy that looks only one card ahead averages 18.562. The two policies choose differently on 2.6% of hands. For the expected score, one card of lookahead is nearly the whole of the optimum.

## The experiments

`scripts/simulate.mjs` and `scripts/heuristics.mjs` play the game with a seeded generator and write `data/results.json` and `data/heuristics.json`. The pages read those files, so a figure on the site is a figure in the data.

Most of the stopping experiments seat one player who follows the rule under test against three players who stop at 25. An even share of wins is then 25%. A win rate from 400,000 games has standard error below 0.001. The rules in the final comparison were chosen from those sweeps and measured again on 1,000,000 fresh games each, so the reported rates are separate from the searches that selected the rules. The two scripts together play about 35 million games.

| Rule | Games | Win rate |
| --- | ---: | ---: |
| Stop at 26, the line with the highest mean score | 400,000 | 25.5% |
| Stop at 28 | 400,000 | 26.4% |
| Stop at 20 | 400,000 | 17.9% |
| Stop at 36 | 400,000 | 23.4% |
| Stop at 28, and play the last round from the scores | 1,000,000 | 29.7% |
| The same, and stop at 40 once a rival ahead has 175 | 1,000,000 | 30.4% |
| The same, and stop at 40 with six cards already held | 1,000,000 | 30.6% |
| Count the remaining cards and take the draw with the higher expected score | 400,000 | 29.9% |
| Count the cards, and also play the last round from the scores | 400,000 | 33.2% |

Stopping at 26 earns 19.97 points a round, the maximum in the sweep. Stopping at 28 earns 19.87 and wins more often. Moving the line from 28 down to 20 lowers the win rate by 8.5 percentage points. Moving it from 28 up to 36 lowers the win rate by 3.0.

The score is a weak reason to change the line in the middle of a game. Against the same three opponents, raising the line when 40 points behind gains at most 0.6 percentage points, and lowering it when 40 points ahead gains nothing outside the sampling error. The exception is a rival who is ahead and already has 175: raising the line to 40 then gains 1.7 percentage points.

The line that wins most often also depends on the number of players. In the sweeps, that line was 26 with two players and 29 with three, four, five or six.

## What the measurements support

The expected score and the probability of winning are maximised at different stopping scores. A player who stops at 26 collects the most points. A player who stops at 28 finishes first more often. The gap is consistent with a payoff that ignores every place except first: a larger variance helps when second place is worth nothing. The same reading predicts that the winning line rises as more players compete for first place, and the table-size sweep moves in that direction. The sweep is consistent with that explanation. It does not isolate the cause.

The error is asymmetric. Stopping eight points early costs more win rate than stopping eight points late. A bust ends the round at zero, which makes an early stop feel safe, and the safer choice is the more expensive one.

Information about the other scores matters near the end of the game. A rival who can win on the next round changes the decision. A moderate lead or deficit does not.

A short list of rules, each one a sentence, wins 30.6% of games against three players who stop at 25. A player who knows every remaining card and draws whenever the expected score rises wins 29.9%, with a higher mean score, 20.76 points a round against 19.22. The card counter maximises the expected score. The rules are aimed at the probability of winning. Doing both is stronger again: counting the cards and playing the last round from the scores wins 33.2%.

None of these rates makes a single game predictable. A player who wins 33% of games has the most wins after 50 games in 71% of such series.

## Limits

The opponents in these experiments stop at 25 and never change. Against players who stop earlier, later, or in response to the score, the winning line may move. The win-rate curve is flat near its maximum: lines from 26 to 32 lie within about one percentage point of each other, so 28 is the centre of a range. The claim that the payoff for first place is what raises the winning line is an interpretation of the table-size sweep.

## How the site is put together

The site is static. There is no build step for the pages. `js/engine.js` contains the rules and is shared by the page, the two web workers, and the batch scripts, so a game on the page and a game in a simulation are the same game.

- `js/replay.js` records one game as a sequence of frames. `js/odds-worker.js` estimates each player's chance of winning at each frame by replaying the rest of that game 600 times from the cards still unseen.
- `js/table3d.js` draws the table. `js/landscape3d.js` draws the surface of expected values. Both use Three.js, bundled into `vendor/three.bundle.js`.
- `js/theory.js` computes the break-even totals and the exact one-card comparison.
- `js/thesis.js` and `js/playbook.js` state the conclusions, with every number taken from the data files.

## Running it

```bash
npm test
npm run simulate
python3 -m http.server 8000
```

`npm run simulate` rewrites `data/results.json`. The stopping experiments are a separate run:

```bash
node scripts/heuristics.mjs
```

Both scripts accept a scale factor. `node scripts/simulate.mjs 0.05` is a short run for checking that the script still works. The figures quoted above come from the full runs.
