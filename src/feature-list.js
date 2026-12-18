// Which features the game is built with. One import line and one line in the list per feature, each on
// a line of its own (so that two branches adding one each merge without a conflict).
// A list entry is a function that makes the feature from the game.
import { Schools } from './schools.js';
import { Nemesis } from './nemesis.js';
import { Coop } from './coop.js';
import { Shadow } from './shadow.js';

import { Forge } from './forge.js';
import { Stealth } from './stealth.js';
import { Journey } from './journey.js';
import { Battle } from './battle.js';

export const FEATURES = [
  (game) => new Schools(game),
  (game) => new Nemesis(game),
  (game) => new Coop(game),
  (game) => new Forge(game),
  (game) => new Shadow(game),
  (game) => new Stealth(game),
  (game) => new Journey(game),
  (game) => new Battle(game),
];
