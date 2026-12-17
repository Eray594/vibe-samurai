// @storage {"vibesamurai.settings": {"map": "cliff"}}
// @body 55-battle-map.js
// The battle on the second map, where there is an edge to fall off.
check('Die Schlacht läuft auf dem Wolkengipfel', g.map === 'cliff' && g.arena.abyss === true, g.map);
