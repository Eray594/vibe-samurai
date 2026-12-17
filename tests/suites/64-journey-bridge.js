// @storage {"vibesamurai.settings": {"map": "bridge"}}
// @body 62-journey-map.js
// The journey on the third map: narrow, a gate at either end.
check('Die Reise läuft auf der Nebelbrücke', g.map === 'bridge' && g.arena.abyss === true, g.map);
