// @storage {"vibesamurai.settings": {"map": "bridge"}}
// @body 90-fuzz.js
// The same hammering on the third map: narrow, an edge on either side, and a wind that pushes.
check('Die Zufallseingaben laufen auf der Nebelbrücke', g.map === 'bridge' && g.arena.abyss === true, g.map);
