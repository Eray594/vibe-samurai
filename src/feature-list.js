// Which features the game is built with. One import line and one line in the list per feature, each on
// a line of its own (so that two branches adding one each merge without a conflict).
// A list entry is a function that makes the feature from the game.
import { Nemesis } from './nemesis.js';

import { Schools } from './schools.js';

export const FEATURES = [
  (game) => new Schools(game),
  (game) => new Nemesis(game),
import { Coop } from './coop.js';

export const FEATURES = [
  (game) => new Coop(game),
];
