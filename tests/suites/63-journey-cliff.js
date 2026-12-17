// @storage {"vibesamurai.settings": {"map": "cliff"}}
// @body 62-journey-map.js
// The journey on the second map, where there is an edge to fall off.
check('Die Reise läuft auf dem Wolkengipfel', g.map === 'cliff' && g.arena.abyss === true, g.map);
