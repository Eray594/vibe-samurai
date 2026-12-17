// @storage {"vibesamurai.forge": {"spec": {"len": 1, "weight": 1, "sori": -1, "grip": -1, "tsuba": 2, "ito": 4, "name": "Hammerfall"}}}
// @body 90-fuzz.js
// The random hammering of every mode once more, this time with a forged blade in the yard: a long, heavy,
// one-handed one (the far corner of the sliders), on its stand, in the bar, and in the player's hand most of the time.
// (begin() deletes all progress, and the blade with it: here it stays; and the first three digit keys take it too.)
g.forge.wipe = () => {};
{
  const pick = g.setPlayerWeapon.bind(g);
  g.setPlayerWeapon = (key) => pick(key === 'katana' || key === 'wakizashi' || key === 'nodachi' ? 'forged' : key);
}
check('Die gespeicherte Klinge ist für das Hämmern da', g.forge.def?.name === 'Hammerfall' && g.forge.def.twoHanded === false && g.arena.rack.slots.length === 7);
g.setPlayerWeapon('katana'); step(2);
check('… und in der Hand des Spielers', g.player.weapon.def.key === 'forged', g.player.weapon.def.key);
