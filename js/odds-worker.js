// Works out each player's chance of winning at every moment of one game, off
// the main thread. The page asks for a whole game at once and gets the frames
// back in order, a few at a time.
import { recordGame, winChances } from './replay.js';
import { fromProfile } from './strategies.js';

const CHUNK = 4;

self.onmessage = ({ data: { id, profiles, names, seed, forks } }) => {
  const record = recordGame(profiles.map((p) => fromProfile(p)), names, seed);
  let batch = [];
  record.frames.forEach((frame, at) => {
    batch.push(winChances(record, frame, forks));
    if (batch.length === CHUNK || at === record.frames.length - 1) {
      self.postMessage({ id, from: at - batch.length + 1, chances: batch });
      batch = [];
    }
  });
};
