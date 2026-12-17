// @storage {"vibesamurai.settings": {"map": "cliff"}, "vibesamurai.stealth": {"night": 4, "ghost": 9, "mehr": "x"}}
// @body 52-stealth.js
// The same nights on the second map, where a guard who walks after a sound could walk off the rock.
check('Das Schleichen läuft auf dem Wolkengipfel', g.map === 'cliff' && g.arena.abyss === true, g.map);
