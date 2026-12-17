// @body 90-fuzz.js
// The same hammering with a school active: every mode that is started switches to the next school, so each of
// them meets random weapons, pauses, resets, deaths and mode changes — and nothing may be left behind either.
const order = ['niten', 'hozoin', 'muso', 'jigen', 'niten'];
let turn = 0;
const play0 = g.play.bind(g);
g.play = (mode) => {
  play0(mode);
  const key = order[turn++ % order.length];
  g.progress.honor = 9000;
  if (!g.schools.owns(key)) g.schools.buy(key);
  g.schools.choose(key);
};
check('Die Zufallseingaben laufen mit wechselnden Schulen', g.schools.list.length === 5);
