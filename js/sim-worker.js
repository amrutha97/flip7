// Runs a batch of games off the main thread and reports progress as it goes.
import { playGame, makeRng } from './engine.js';
import { fromId } from './strategies.js';

const CHUNK = 250;

self.onmessage = ({ data: { ids, games, seed } }) => {
  const table = ids.map(fromId);
  const rng = makeRng(seed);
  const wins = new Array(ids.length).fill(0);
  let rounds = 0;
  let done = 0;
  while (done < games) {
    const end = Math.min(games, done + CHUNK);
    for (; done < end; done++) {
      const r = playGame(table, rng);
      if (r.winner >= 0) wins[r.winner]++;
      rounds += r.rounds;
    }
    self.postMessage({ done, games, wins, rounds });
  }
};
