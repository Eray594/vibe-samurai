// @storage {"vibesamurai.journey": {"v": 1, "seed": 12345, "opt": 0, "at": 1, "node": 4, "path": [1], "mon": 23, "kills": 1, "time": 61, "heals": 1, "smokes": 0, "perks": ["Leichtfuß"], "weapon": "yari", "school": null, "sharp": 0, "kunai": 0, "temper": 0, "inj": {"p": [0, 0.3, 1.3, 0, 0.45, 0], "blood": 0.7, "cut": ["fArmR"]}}, "vibesamurai.best.journey": "kaputt"}
// A journey begun on an earlier visit is there again when the page loads: closed in the middle of a place, with a
// lost arm. (Broken and impossible saves are in 55-journey.js; they are read by the same code.)
const J = g.journey, KEY = 'vibesamurai.journey';
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return 'kaputt'; } };
const foes = () => g.npcs.filter((e) => e.team === 1 && !e.counted);
const card = document.querySelector('#mode-cards [data-mode="journey"]');
check('Beim Laden: die Karte bietet an, die Reise fortzusetzen (eine kaputte Bestleistung stört nicht)', card.querySelector('.rec').textContent === 'Reise fortsetzen · Etappe 2/10Noch keine Reise', card.querySelector('.rec').textContent);
check('… im Hauptmenü ist der Spieler noch heil, von der Reise ist nichts zu sehen', g.mode === 'duel' && J.trip === null && P.inj.parts.armR === 0 && P.severed.size === 0 && $('journey-hud').textContent === '' && !visible($('journey')));
card.click(); g.input.locked = true; g.started = true; step(5);
check('Fortsetzen: die Straße, der begonnene Ort als einziger Weg', g.mode === 'journey' && J.hold && J.panel === 'road' && J.opts.length === 1 && J.opts[0].node.id === 4 && J.opts[0].node.kind === 'ambush' && foes().length === 0 && $('journey').querySelector('.jr-head b').textContent === 'Reise fortsetzen',
  [J.hold, J.panel, J.opts.map((o) => o.node.id)]);
check('… der Schwertarm fehlt wie zuvor, die anderen Wunden sind da, das Blut ist nicht zurück', P.severed.has('fArmR') && !P.parts.fArmR.visible && P.offHanded && !P.armless && P.inj.parts.armR === 1.3 && P.inj.parts.torso === 0.3 && P.inj.parts.legR === 0.45 && Math.abs(P.inj.blood - 0.7) < 1e-9 && P.inj.canStand,
  [[...P.severed], P.inj.parts, P.inj.blood]);
check('… Waffe, Verbände, Rauch, Verbesserung, Mon, Besiegte', P.weapon.def.key === 'yari' && ctl.heals === 1 && ctl.smokes === 0 && g.perks.taken.join() === 'Leichtfuß' && J.trip.mon === 23 && g.kills === 1 && $('journey-hud').textContent === ' · Akt I · Etappe 2/10 · 23 Mon',
  [P.weapon.def.key, ctl.heals, ctl.smokes, g.perks.taken, $('journey-hud').textContent]);
check('… die Karte der Straße zeigt, wo er steht und wohin es geht', $('journey').querySelectorAll('svg .node.here').length === 1 && $('journey').querySelectorAll('svg .node.pick').length === 1);
tap('Enter', 5); g.standoff.cancel();
check('Enter führt in den begonnenen Ort: der Hinterhalt, einarmig', J.phase === 'fight' && J.cur.id === 4 && foes().length === 3 && P.severed.has('fArmR') && P.state === 'active' && P.weapon.attached, [J.phase, foes().length]);
for (let i = 0; i < 2400 && (J.phase === 'fight' || J.phase === 'breath'); i += 15) { P.iframeT = 99; for (const e of g.npcs) if (e.team === 1 && !e.dead) e.inj.wound('torso', 9, 'cut', 0); step(15); }
check('… gewonnen steht der neue Stand im Speicher, der Arm bleibt verloren', J.phase === 'road' && stored()?.at === 4 && stored().node === -1 && stored().path.join() === '1,4' && stored().inj.cut.join() === 'fArmR' && stored().mon > 23 && stored().kills === 4 && stored().weapon === 'yari', stored());
check('… und das Spiel ist in Ordnung', sane() === '', sane());
