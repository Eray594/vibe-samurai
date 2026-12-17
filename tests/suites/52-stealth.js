// @storage {"vibesamurai.stealth": {"night": 4, "ghost": 9, "mehr": "x"}}
// Schleich-Modus (src/stealth.js): a camp at night, guards who see and hear, the silent kill from behind, the
// ladder of nights, what is stored, and that nothing of it is left when the mode is left. Nothing waits for
// luck: camps are laid out by hand through game.stealth.begin, sight, noise and deaths are forced.
const S = g.stealth, KEY = 'vibesamurai.stealth', F = g.features;
const card = document.querySelector('#mode-cards [data-mode="stealth"]');
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return 'kaputt'; } };
const GERMAN = /[äöüÄÖÜß]|\b(und|der|die|das|den|dem|nicht|mit|für|eine?|ist|im|zum|zur|auf|oder|wenn|dann|noch|hier|sich|Nacht|Wachen)\b/;
const german = (root) => {
  const out = [], it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) { const t = n.nodeValue.trim(); if (t && GERMAN.test(t)) out.push(t.slice(0, 60)); }
  return out;
};
const said = [];
{ const co = g.callout.bind(g); g.callout = (t, ...r) => { said.push(t); return co(t, ...r); }; }
const mark = (r) => r.k.labelEl?.querySelector('.st-aw b')?.textContent ?? null;
const pos = (r) => r.k.core.position;
const hud = () => $('stealth').textContent;

// ---- what was stored comes back, cleaned
check('Hauptmenü: der Schleich-Modus hat eine Karte und ist ein gewerteter Lauf ohne zweiten Spieler', !!card && card.textContent.includes('Schleichen') && g.modes.stealth?.run === true && g.modes.stealth.coop === false && g.modes.stealth.owner === S, card?.textContent);
check('Ein gespeicherter Rekord steht auf der Karte, bereinigt gelesen', S.best.night === 4 && S.best.ghost === 4 && card.querySelector('.rec').textContent === 'Rekord: Nacht 4 · ungesehen: Nacht 4', [S.best, card?.querySelector('.rec').textContent]);
{
  const { Stealth } = await import('/src/stealth.js');
  let ok = true;
  for (const bad of ['{kaputt', '"text"', '[1,2]', '{"night":"viele","ghost":-3}', 'null', '{"night":null,"ghost":7}']) {
    localStorage.setItem(KEY, bad);
    const t = new Stealth(g);
    if (t.best.night !== 0 || t.best.ghost !== 0) ok = false;
    t.cones.geometry.dispose(); t.coneMat.dispose(); t.cones.dispose();
  }
  check('Ein kaputter Spielstand ist einfach kein Rekord', ok);
}
begin(); step(10);
check('Fortschritt löschen nimmt den Rekord mit', S.best.night === 0 && S.best.ghost === 0 && stored() === null && S.record() === 'Noch kein Rekord', [S.best, stored()]);
g.enemyType = 'ronin';
play('duel'); g.standoff.cancel(); step(10);
const baseBodies = g.world.bodies.length, baseScene = g.scene.children.length;
check('Außerhalb des Modus: kein Kegel in der Szene, keine Anzeige, niemand wird für die Wachen gehalten', S.cones.parent !== g.scene && !visible($('stealth')) && S.on === false && g.findFinisherTarget(P) === null && S.mind(g.npcs[0].brain, 0.016) === false);

// ---- the four hooks this mode added to the seam, each by itself (with a feature that is not this one)
{
  const e = g.livingEnemies[0];
  fresh(0, 4); P.iframeT = 99;
  const probe = { mind: (b) => b.k === e, finisher: (k) => (k.isPlayer ? e : undefined), hush: (k) => k === e, unshaken: (k) => k === e };
  F.add(probe);
  e.brain.target = null; e.intent.move.set(0, 0, 0);
  step(45);                                 // (whatever step he was in the middle of runs out first)
  const x0 = e.core.position.x, z0 = e.core.position.z;
  step(90);
  check('Hook „mind“: ein Feature denkt für einen Gegner, sein Kopf tut dann nichts', e.brain.target === null && !e.brain.attacking && Math.hypot(e.core.position.x - x0, e.core.position.z - z0) < 0.4, [e.core.position.x - x0, e.core.position.z - z0]);
  check('Hook „finisher“: ein Feature reicht dem Todesstoß ein Ziel', g.findFinisherTarget(P) === e && e.brokenT <= 0);
  const cry = g.audio.cry; let cries = 0; g.audio.cry = () => { cries++; return true; };
  g.settings.voices = true; e.cryAt = -9;
  const quiet = g.cryOut(e, 'scream', 1);
  check('Hook „hush“: ein Feature hält eine Stimme zurück', quiet === false && cries === 0, [quiet, cries]);
  check('Hook „unshaken“: wen ein Feature ausnimmt, den schreckt nichts', g.spreadFear(e.getPos().clone(), 30, 99) === 0 && e.brain.fearT === 0, e.brain.fearT);
  F.list.splice(F.list.indexOf(probe), 1); F.cache = Object.create(null);
  e.cryAt = -9;
  check('Ohne das Feature ist alles wie zuvor: er schreit, erschrickt, kämpft und ist kein Ziel für den Todesstoß', g.cryOut(e, 'scream', 1) === true && cries === 1 && g.spreadFear(e.getPos().clone(), 30, 99) === 1 && g.findFinisherTarget(P) === null
    && (step(30), e.brain.target === P), [cries, e.brain.fearT]);
  g.audio.cry = cry;
  play('duel'); g.standoff.cancel(); step(10);
}

// ---- the first night of the ladder
g.weather.set('rain');
play('stealth'); step(5);
{
  const recs = S.recs.slice(0, S.n), pp = P.getPos().clone(), b = S.boss;
  check('Der Modus startet: Nacht 1, es ist Nacht', g.mode === 'stealth' && g.isRun && S.on && S.night === 1 && g.wave === 1 && g.weather.key === 'night' && $('weather-label').textContent === g.weather.name, [g.mode, g.wave, g.weather.key]);
  check('Im Lager stehen fünf Wachen und ein Hauptmann', S.left >= 4 && S.left <= 5 && !!b && S.of(b).boss && b.name === 'Hauptmann' && g.livingEnemies.length === S.n, [S.left, S.n]);
  check('… der Hauptmann auf der anderen Seite', b.core.position.x * pp.x + b.core.position.z * pp.z < 0 && Math.hypot(b.core.position.x - pp.x, b.core.position.z - pp.z) > 15, [b.core.position.x, b.core.position.z]);
  check('… jeder steht auf freiem, festem Boden', recs.every((r) => S.free(r.postX, r.postZ) && g.arena.solidAt(r.postX, r.postZ)), recs.map((r) => [r.postX.toFixed(1), r.postZ.toFixed(1)]));
  check('… einer geht eine Runde, deren Wege frei sind', recs.filter((r) => r.nWp >= 2).length === 1 && recs.every((r) => { for (let i = 0; i < r.nWp; i++) if (!S.free(r.route[i * 2], r.route[i * 2 + 1])) return false; return true; }), recs.map((r) => r.nWp));
  check('Der Spieler beginnt am Rand, weit weg von allen', Math.hypot(pp.x, pp.z) > 9 && recs.every((r) => Math.hypot(r.postX - pp.x, r.postZ - pp.z) > 8), [pp.x, pp.z]);
  step(12);
  check('… mit dem Schwert in der Scheide', ctl.sheathed === true && P.relaxed === true);
  check('Niemand hat etwas bemerkt, niemand greift an', recs.every((r) => r.state === 0 && r.meter === 0 && !r.k.brain.attacking && r.k.brain.target === null) && S.alarm === false && g.attackTokens(1) === 0, recs.map((r) => [r.state, r.meter]));
  check('Die Anzeige: verborgen, Nacht, Wachen, kein Alarm', visible($('stealth')) && $('stealth').dataset.st === '0' && hud().includes('Verborgen') && hud().includes(`Nacht 1 · Wachen: ${S.left} · Alarm: nein`), hud());
  check('… und der Auftrag steht kurz darunter', $('stealth').querySelector('.msg').classList.contains('show') && hud().includes('Töte den Hauptmann'), hud());
  check('Jede Wache hat ihren Sichtkegel am Boden, alle in einem Netz', S.cones.parent === g.scene && S.cones.count === S.n && S.cones.isInstancedMesh, S.cones.count);
  check('Der Hauptmann ist am Namensschild zu erkennen', b.labelEl?.classList.contains('st-boss') && b.labelEl.textContent.includes('Hauptmann'), b.labelEl?.className);
  const walker = recs.find((r) => r.nWp >= 2), x0 = pos(walker).x, z0 = pos(walker).z;
  let bad = '';
  for (let i = 0; i < 420 && !bad; i++) { step(1); if (i % 30 === 0) bad = sane(); if (S.alarm || recs.some((r) => r.state !== 0)) bad = `am Eingang bemerkt (Bild ${i})`; }
  check('Die Runde wird gegangen, die Posten bleiben stehen', Math.hypot(pos(walker).x - x0, pos(walker).z - z0) > 1 || walker.wp !== 1, [pos(walker).x - x0, pos(walker).z - z0]);
  check('… und dabei verlässt keiner den Hof', bad === '' && recs.every((r) => g.arena.solidAt(pos(r).x, pos(r).z)), bad);
  check('Der Auftrag ist wieder weg', !$('stealth').querySelector('.msg').classList.contains('show'));
}

// ---- camps laid out by hand
const camp = (guards, o = {}) => {
  S.begin({ night: 1, commander: { type: 'samurai', x: 0, z: -9.5, yaw: 0 }, ...o, guards });
  g.input.locked = true; g.started = true;
  for (const r of S.recs.slice(0, S.n)) r.sweep = 0;          // (posts look straight ahead here: what is in front and what behind is then certain)
  step(3);
  return S.recs.slice(S.boss ? 1 : 0, S.n);
};
const still = (x, z, yaw = 0) => { fresh(x, z, yaw); P.iframeT = 99; };

// unaware: does nothing but stand there
{
  const [a] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }]);
  check('Ein geplantes Lager steht, wie es bestellt wurde', S.n === 2 && a.k.kind.key === 'ronin' && Math.hypot(pos(a).x, pos(a).z) < 0.5 && S.plan !== null && S.night === 1, [S.n, pos(a).x, pos(a).z]);
  still(0, 3.2); step(240);
  check('Hinter einer ahnungslosen Wache zu stehen bleibt unbemerkt', a.state === 0 && a.meter === 0 && S.alarms === 0, [a.state, a.meter]);
  check('… sie kämpft nicht, sucht kein Ziel und bleibt auf ihrem Posten', !a.k.brain.attacking && a.k.brain.target === null && a.k.attackPhase === null && Math.hypot(pos(a).x, pos(a).z) < 0.8 && a.k.relaxed === true, [pos(a).x, pos(a).z]);
  check('… und gilt als überrascht, wie jeder, der nichts sieht', a.k.brain.wasLost === true);
}

// seen from the front: suspicious first, then alarmed
{
  const [a] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }]);
  still(0, -4);
  let s1 = -1, s2 = -1, q = '';
  for (let i = 0; i < 400 && s2 < 0; i++) { step(1); P.iframeT = 99; if (s1 < 0 && a.state === 1) { s1 = i; q = mark(a); } if (a.state === 2) s2 = i; }
  check('Im Kegel einer Wache füllt sich ihr Verdacht: erst misstrauisch („?“), dann alarmiert', s1 >= 0 && s2 > s1 && q === '?', [s1, s2, q]);
  step(2);
  check('Alarmiert: „!“ am Schild, sie hat den Spieler zum Ziel, der Lauf ist nicht mehr ungesehen', mark(a) === '!' && a.k.brain.target === P && S.alarms >= 1 && S.ghost === false && S.alarm === true && a.k.relaxed === false, [mark(a), S.alarms]);
  check('Die Anzeige: gejagt, Alarm', $('stealth').dataset.st === '2' && hud().includes('Gejagt') && hud().includes('Alarm: ja'), hud());
  check('Der Kegel der Alarmierten ist weg', S.cones.count === S.n - 1, S.cones.count);
  // lost from sight long enough, she goes back to looking
  g.smokes.push({ x: 0, z: -4, r: 30, t: 1, life: 999, emit: -1e9, by: P });
  still(6, -8); a.lostT = 8.5; step(60);
  check('Aus den Augen verloren sucht sie wieder, statt zu kämpfen', a.state === 1 && S.alarm === false && $('stealth').dataset.st === '1' && hud().includes('Alarm: nein') && hud().includes('Bemerkt'), [a.state, hud()]);
  g.smokes.length = 0;
}

// the shout carries: who hears it comes, who is too far does not
{
  const [a, b, c] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }, { type: 'ashigaru', x: 5, z: 2, yaw: Math.PI }, { type: 'ashigaru', x: -2, z: 9, yaw: Math.PI }]);
  still(0, -4);
  said.length = 0;
  for (let i = 0; i < 400 && a.state !== 2; i++) { step(1); P.iframeT = 99; }
  const before = [b.state, c.state];
  for (let i = 0; i < 45; i++) { step(1); P.iframeT = 99; }
  check('Die Alarmierte ruft, und wer in Hörweite steht, ist auch alarmiert', before[0] !== 2 && b.state === 2 && said.includes('ALARM!'), [before, b.state, said]);
  check('… wer zu weit weg steht, nicht', c.state !== 2 && Math.hypot(pos(c).x - pos(a).x, pos(c).z - pos(a).z) > S.ear, [c.state, S.ear]);
}

// creeping, smoke and what stands in the way
{
  const [a] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }]);
  still(0, -5); P.sneak = 1; step(200);
  check('Geduckt reicht der Blick der Wache nur halb so weit', a.state === 0 && a.meter === 0 && P.sneak === 1, [a.state, a.meter]);
  P.sneak = 0; step(40);
  check('… aufrecht an derselben Stelle wird man gesehen', a.meter > 0.1, a.meter);
  const [b] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }]);
  still(0, -4);
  g.smokes.push({ x: 0, z: -4, r: 3.6, t: 1, life: 999, emit: -1e9, by: P });
  step(150);
  check('Im Rauch sieht sie den Spieler nicht', b.state !== 2 && b.meter < 0.4, [b.state, b.meter]);
  g.smokes.length = 0; step(50);
  check('… ohne Rauch schon', b.meter > 0.4 || b.state > 0, b.meter);
  const o = [...g.arena.obstacles].sort((p, q) => q[2] - p[2])[0];
  check('Ein Hindernis unterbricht die Sichtlinie, freies Feld nicht', S.blocked(o[0] - o[2] - 2, o[1], o[0] + o[2] + 2, o[1]) === true && S.blocked(0, 0, 2, 0) === false && S.blocked(o[0], o[1], o[0] + o[2] + 2, o[1]) === false, o);
  if (g.map === 'yard') {
    const [d] = camp([{ type: 'ronin', x: -8.1, z: -1.3, yaw: Math.PI }]);
    still(-8.1, 4.6); step(200);
    check('Hinter dem Podest sieht die Wache den Spieler nicht, obwohl er in ihrem Kegel steht', d.state === 0 && d.meter === 0 && Math.hypot(pos(d).x - P.core.position.x, pos(d).z - P.core.position.z) < S.range, [d.state, d.meter]);
  }
}

// hearing: a run, a kunai, and suspicion that fades
{
  const [a] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }]);
  still(0, 7); K.add('KeyW'); K.add('ShiftLeft');
  let heard = -1;
  for (let i = 0; i < 60 && heard < 0; i++) { step(1); if (a.meter > 0) heard = P.core.position.z; }
  K.clear();
  check('Wer von hinten heranrennt, wird gehört', heard > 2.3 && P.core.position.z < 7, [heard, a.meter]);
  const [b] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }]);
  still(0, 7); tap('KeyX', 2);
  check('X duckt den Spieler: tief in den Knien, die Anzeige zeigt es', P.sneak === 1 && $('stealth').querySelector('.sn').classList.contains('on'));
  K.add('KeyW');
  let top = 0;
  for (let i = 0; i < 400 && P.core.position.z > 1.9; i++) { step(1); top = Math.max(top, Math.hypot(P.core.velocity.x, P.core.velocity.z)); }
  K.clear(); step(3);
  check('Geduckt geht es halb so schnell, und er sitzt tiefer', top > 1.5 && top < 3.2 && P.crouch > 0.2, [top, P.crouch]);
  check('… und so kommt man ungehört bis in den Rücken der Wache', b.state === 0 && b.meter === 0 && P.core.position.z <= 2 && g.findFinisherTarget(P) === b.k, [b.state, b.meter, P.core.position.z]);
  K.add('KeyW'); K.add('KeyS'); K.add('ShiftLeft'); K.delete('KeyW'); step(12); K.clear();
  check('Rennen beendet das Ducken', !P.sneak && !$('stealth').querySelector('.sn').classList.contains('on'), P.sneak);
}
{
  const [a] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }]);
  step(5);
  const w = g.launch('kunai', P, V(-3, 1, 1).clone(), V(0, -0.9, -0.1).normalize().clone(), 20);
  step(40);
  check('Ein Kunai, der irgendwo aufschlägt, macht die Wache misstrauisch', w.stHeard === true && S.fly.length === 0 && a.state === 1 && a.go === true && Math.hypot(a.poiX + 3, a.poiZ - 1) < 1.5 && mark(a) === '?', [a.state, a.poiX, a.poiZ]);
  let near = 99;
  for (let i = 0; i < 420; i++) { step(1); near = Math.min(near, Math.hypot(pos(a).x - a.poiX, pos(a).z - a.poiZ)); }
  check('… sie geht hin und sieht nach', near < 1.5, near);
  step(520);
  check('… findet nichts, und geht auf ihren Posten zurück', a.state === 0 && Math.hypot(pos(a).x, pos(a).z) < 1.3 && S.alarms === 0 && S.ghost === true, [a.state, pos(a).x, pos(a).z, a.meter]);
  a.meter = 0.3; step(420);
  check('Verdacht klingt ab, wenn nichts mehr kommt', a.meter < 0.05, a.meter);
}
if (g.arena.abyss) {
  const [a] = camp([{ type: 'ronin', x: 0, z: 5, yaw: Math.PI }]);
  still(-6, -6);
  S.noise(0, 16.5, 14, 0.9, null);
  const heard = a.state;
  let bad = '';
  for (let i = 0; i < 360 && !bad; i++) { step(1); if (!g.arena.solidAt(pos(a).x, pos(a).z) || a.k.fell) bad = `über die Kante bei Bild ${i}`; }
  check('Wolkengipfel: einem Geräusch jenseits der Kante geht keine Wache nach', heard === 1 && a.go === false && bad === '' && Math.hypot(pos(a).x, pos(a).z - 5) < 1.5, [heard, a.go, bad, pos(a).x, pos(a).z]);
}

// the silent kill
{
  let [a, b, c] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }, { type: 'ashigaru', x: 1.6, z: -1.2, yaw: 0 }, { type: 'ashigaru', x: 7, z: -3, yaw: 0 }]);
  still(0, -1.6);
  check('Von vorn gibt es keinen lautlosen Todesstoß', g.findFinisherTarget(P) === null && a.state === 0);
  [a, b, c] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }, { type: 'ashigaru', x: 1.6, z: -1.2, yaw: 0 }, { type: 'ashigaru', x: 7, z: -3, yaw: 0 }]);
  still(-1.7, 0, -Math.PI / 2);
  check('Von der Seite auch nicht', g.findFinisherTarget(P) === null && a.state === 0, a.state);
  still(0, 3.4);
  check('Zu weit weg auch nicht', g.findFinisherTarget(P) === null);
  still(0, 1.6); step(2);
  check('Im Rücken einer ahnungslosen Wache wird der Todesstoß angeboten', g.findFinisherTarget(P) === a.k && $('prompt').textContent.includes('Todesstoß') && visible($('prompt')), $('prompt').textContent);
  S.suspect(a, 4, -4, false);
  check('… bei einer misstrauischen nicht', g.findFinisherTarget(P) === null);
  S.relax(a); a.meter = 0; a.away = false; step(2);
  const kills = g.kills, heard = [];
  const cry = g.audio.cry; g.audio.cry = (kind, o) => { heard.push(kind); return true; };
  g.settings.voices = true;
  said.length = 0;
  g.input.lmbPressed = true; step(3);
  check('LMB beginnt ihn: mit dem Todesstoß des Spiels', ctl.finisher?.victim === a.k && a.silent === true && S.hush(a.k, 'death') === true, [!!ctl.finisher, a.silent]);
  for (let i = 0; i < 90 && !a.gone; i++) step(1);
  step(20);
  g.audio.cry = cry;
  check('Die Wache ist tot', a.k.dead && a.gone && (said.includes('TODESSTOSS!') || said.includes('ENTHAUPTET!')), [a.k.dead, a.gone, said]);
  check('… und wer nichts bemerkt hat, erschrickt auch nicht', b.k.brain.fearT === 0 && c.k.brain.fearT === 0 && !said.some((t) => t.includes('ZURÜCK')), [b.k.brain.fearT, c.k.brain.fearT, said]);
  check('… lautlos: kein Schrei, kein Alarm, weiter ungesehen', !heard.includes('death') && !heard.includes('scream') && S.alarms === 0 && S.ghost === true && S.alarm === false, [heard, S.alarms]);
  check('… wer weiter weg steht, hat nichts gehört', c.state === 0 && c.meter === 0, [c.state, c.meter]);
  check('… wer gleich daneben steht, horcht auf (ohne Alarm)', b.meter > 0 && b.state !== 2, [b.state, b.meter]);
  check('Die Anzeige zählt eine Wache weniger', S.left === 2 && hud().includes('Wachen: 2'), hud());
  for (let i = 0; i < 200; i++) step(1);
  check('Der Tote zählt als besiegt, sein Schild ist weg', g.kills === kills + 1 && !a.k.labelEl && S.nBodies === 1, [g.kills, S.nBodies]);
}

// a body is found
{
  const [a, c] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }, { type: 'ashigaru', x: 5, z: 0, yaw: -Math.PI / 2 }]);
  step(5); said.length = 0;
  a.k.inj.wound('torso', 9, 'cut', 0);
  let found = -1;
  for (let i = 0; i < 400 && found < 0; i++) { step(1); P.iframeT = 99; if (c.wary) found = i; }
  check('Ein Sterbender, der schreit, wird gehört: die Wache in der Nähe sieht nach', found >= 0 && c.state >= 1, [found, c.state, c.meter]);
  check('… und findet die Leiche: sie ist gewarnt und sieht von nun an weiter', c.wary === true && S.bodies[2] === 1 && said.includes('EINE LEICHE!'), [S.bodies[2], said]);
  const n = said.filter((t) => t === 'EINE LEICHE!').length;
  for (let i = 0; i < 200; i++) { step(1); P.iframeT = 99; }
  check('… dieselbe Leiche wird nur einmal entdeckt', said.filter((t) => t === 'EINE LEICHE!').length === n && n === 1, n);
}

// a blow that is not the silent one: a fight
{
  const [a] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }]);
  F.call('hit', a.k, P, 0.2, 'torso', 'cut', []);
  check('Ein Treffer auf eine ahnungslose Wache alarmiert sie', a.state === 2 && a.shoutT > 0 && S.ghost === false, a.state);
  const [b] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }]);
  b.k.postureMax = 50; b.k.inj.wound = () => ({ sev: 0.2, ev: ['hurt'] });
  still(1.5, 0, Math.PI / 2); said.length = 0;
  g.input.lmbPressed = true;
  for (let i = 0; i < 90 && b.state !== 2; i++) { step(1); P.iframeT = 99; }
  check('Ein Hieb von der Seite ist ein gewöhnlicher Hieb: er trifft sie überrascht, die Deckung bricht, sie ist alarmiert', b.state === 2 && said.includes('ÜBERRASCHT!') && !said.includes('TODESSTOSS!'), [b.state, said]);
  const [c] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }]);
  c.k.staggerT = 0.5; step(4);
  check('Wer gestoßen oder getreten wird, ist auch alarmiert', c.state === 2);
}

// ---- the ladder: victory, the next night, what is stored
play('stealth'); step(5);
{
  check('Aus dem Hauptmenü gewählt beginnt wieder die Leiter', S.plan === null && S.night === 1 && g.wave === 1);
  const honor = g.progress.honor;
  S.boss.inj.wound('torso', 9, 'cut', 0);
  for (let i = 0; i < 60 && S.phase !== 'won'; i++) step(1);
  check('Der Hauptmann fällt: die Nacht ist gewonnen', S.phase === 'won' && S.won && S.over && said.includes('HAUPTMANN GEFALLEN'), S.phase);
  check('… ungesehen: mit Bonus an Ehre', S.ghost === true && S.result?.ghost === true && g.progress.honor - honor >= 140, [S.ghost, g.progress.honor - honor]);
  check('… das steht in der Anzeige', hud().includes('Nacht 1 geschafft') && hud().includes('ungesehen') && hud().includes('Ehre'), hud());
  check('… und ist gespeichert', stored()?.night === 1 && stored()?.ghost === 1 && S.record() === 'Rekord: Nacht 1 · ungesehen: Nacht 1', stored());
  const kills = g.kills;
  for (let i = 0; i < 400 && S.night === 1; i++) step(1);
  step(5);
  check('Danach beginnt die zweite Nacht: mehr Wachen, weiterer Blick, eine zweite Runde', S.night === 2 && g.wave === 2 && S.phase === 'play' && S.left >= 5 && S.left <= 6 && S.range === 8 && S.recs.slice(0, S.n).filter((r) => r.nWp >= 2).length >= 1, [S.night, S.left, S.range]);
  check('… Besiegte und Zeit laufen weiter, der Spieler steht wieder am Rand', g.kills === kills && g.kills >= 1 && g.runT > 3 && !g.runOver && Math.hypot(P.core.position.x, P.core.position.z) > 9 && S.alarms === 0, [g.kills, g.runT]);
  check('… niemand von gestern liegt mehr herum', g.corpses.length === 0 && S.nBodies === 0 && g.livingEnemies.length === S.n, [g.corpses.length, S.n]);
  P.iframeT = 99;
  S.raise(S.recs[1], true); step(3);
  S.boss.inj.wound('torso', 9, 'cut', 0);
  for (let i = 0; i < 60 && S.phase !== 'won'; i++) { step(1); P.iframeT = 99; }
  check('Mit Alarm gewonnen: die Nacht zählt, aber nicht als ungesehen', S.phase === 'won' && S.ghost === false && stored()?.night === 2 && stored()?.ghost === 1 && hud().includes('× Alarm'), [stored(), hud()]);
  g.front.refresh();
  check('Der Rekord steht auf der Karte', card.querySelector('.rec').textContent === 'Rekord: Nacht 2 · ungesehen: Nacht 1', card.querySelector('.rec').textContent);
  for (let i = 0; i < 400 && S.night === 2; i++) { step(1); P.iframeT = 99; }
  step(5);
  // the player dies in the third night
  P.iframeT = 0;
  P.inj.wound('torso', 9, 'cut', 0); step(40);
  check('Der Spieler fällt: der Lauf ist vorbei, die Zeile nennt die Nacht und den Rekord', g.runOver && g.runResult.startsWith('Gefallen in Nacht 3 · ') && g.runResult.includes('getötet') && g.runResult.includes('neuer Rekord!') && S.over && S.won === false, g.runResult);
  step(90);
  check('… und steht auf dem Todesbildschirm', $('death').classList.contains('show') && $('death-sub').textContent.includes('Gefallen in Nacht 3'), $('death-sub').textContent);
  step(420);
  check('Danach beginnt die Leiter von vorn', S.night === 1 && g.wave === 1 && !g.runOver && S.cleared === 0 && S.phase === 'play' && g.kills === 0, [S.night, g.runOver]);
  P.inj.wound('torso', 9, 'cut', 0); step(40);
  check('Ohne neuen Rekord nennt die Zeile den alten', g.runResult.startsWith('Gefallen in Nacht 1 · ') && g.runResult.includes('Rekord: Nacht 2') && !g.runResult.includes('neuer Rekord'), g.runResult);
  step(480);
}

// ---- alarm in the middle, then a reset
{
  step(5);
  S.raise(S.recs[1], true); tap('KeyX', 2); step(40); P.iframeT = 99;
  const was = [S.alarm, P.sneak];
  press('Backspace'); step(5);
  check('Reset mitten im Alarm: alles wieder ahnungslos, der Spieler steht aufrecht, es ist wieder Nacht 1', was[0] === true && was[1] === 1 && S.alarm === false && !P.sneak && S.night === 1 && S.alarms === 0 && S.ghost === true
    && S.recs.slice(0, S.n).every((r) => r.state === 0 && !r.gone) && $('stealth').dataset.st === '0', [was, S.alarm, P.sneak]);
  press('KeyU'); step(3);
  check('Das Wetter bleibt Nacht, was auch gedrückt wird', g.weather.key === 'night' && $('weather-label').textContent === g.weather.name, g.weather.key);
  check('R und T rufen hier niemanden', (() => { const n = g.npcs.length; press('KeyR'); press('KeyT'); step(3); return g.npcs.length === n; })());
}

// ---- the display does not write when nothing changes; the guards cost next to nothing
{
  const [a] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }, { type: 'ashigaru', x: 4, z: -4, yaw: 0 }, { type: 'ashigaru', x: -4, z: -4, yaw: 0, route: [[-4, -4], [-4, 0]] }]);
  step(330);
  let n = 0;
  const mo = new MutationObserver((l) => { n += l.length; });
  mo.observe($('stealth'), { subtree: true, childList: true, characterData: true, attributes: true });
  for (const el of document.querySelectorAll('.st-aw')) mo.observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
  step(180); await wait(20);
  mo.disconnect();
  check('Drei ruhige Sekunden: keine einzige Änderung an der Anzeige oder den Marken', n === 0 && document.querySelectorAll('.st-aw').length === S.n && a.state === 0, n);
  for (const t of ['ronin', 'ashigaru', 'ashigaru', 'ronin']) S.add(t, rand0(), rand0() - 3, 0, false, null);
  let cost = 0;
  const up = S.update.bind(S), mind = S.mind.bind(S);
  S.update = (a1, a2, a3) => { const t = performance.now(); up(a1, a2, a3); cost += performance.now() - t; };
  S.mind = (a1, a2) => { const t = performance.now(); const r = mind(a1, a2); cost += performance.now() - t; return r; };
  F.cache = Object.create(null);
  step(300);
  delete S.update; delete S.mind; F.cache = Object.create(null);
  check('Acht Wachen sehen, hören und gehen für weniger als ein Zehntel Millisekunde je Bild', S.n === 8 && cost / 300 < 0.1, [S.n, (cost / 300).toFixed(4)]);
}
function rand0() { return (Math.random() - 0.5) * 8; }

// ---- one infiltration for another feature: no ladder, the outcome is handed back
{
  const results = [];
  const best = JSON.stringify(S.best);
  S.begin({ night: 3, guards: 2, commander: false, done: (r) => results.push(r) });
  g.input.locked = true; g.started = true; step(5);
  check('Ein bestellter Einsatz: die Nacht, die Zahl der Wachen, kein Hauptmann', S.night === 3 && g.wave === 3 && S.boss === null && S.left >= 1 && S.left <= 2 && S.range === 8.5 && hud().includes('Keine Wache darf'), [S.night, S.left, S.range, hud()]);
  for (const r of S.recs.slice(0, S.n)) r.k.inj.wound('torso', 9, 'cut', 0);
  for (let i = 0; i < 80 && S.phase === 'play'; i++) step(1);
  check('… ohne Hauptmann ist er gewonnen, wenn keine Wache mehr steht, und das Ergebnis wird gemeldet', S.won && S.over && results.length === 1 && results[0].won === true && results[0].night === 3 && typeof results[0].ghost === 'boolean' && said.includes('LAGER GEFALLEN'), results);
  step(400);
  check('… danach kommt keine weitere Nacht, und der Rekord der Leiter bleibt, wie er war', S.phase === 'done' && S.night === 3 && S.n >= 1 && JSON.stringify(S.best) === best && g.livingEnemies.length === 0, [S.phase, S.night]);
  S.begin({ night: 2, guards: 1, commander: 'daimyo', done: (r) => results.push(r) });
  g.input.locked = true; g.started = true; step(5);
  check('Der Hauptmann kann bestellt werden', S.boss?.kind.key === 'daimyo' && S.boss.name === 'Hauptmann' && S.n === 2, S.boss?.kind.key);
  P.inj.wound('torso', 9, 'cut', 0); step(40);
  check('Der Spieler fällt im Einsatz: auch das wird gemeldet, genau einmal', results.length === 2 && results[1].won === false && results[1].ghost === false && g.runOver && g.runResult.startsWith('Gefallen in Nacht 2'), results);
  step(520);
  check('… und derselbe Einsatz beginnt von vorn', S.plan !== null && S.night === 2 && S.boss?.kind.key === 'daimyo' && !g.runOver && results.length === 2, [S.night, results.length]);
  play('duel'); g.standoff.cancel(); step(3);
  S.begin({ guards: 0 });
  g.input.locked = true; g.started = true; step(3);
  check('Ein Einsatz lässt sich aus jedem Modus heraus beginnen', g.mode === 'stealth' && S.on && S.n === 1 && !!S.boss && g.weather.key === 'night', [g.mode, S.n]);
  play('stealth'); step(3);
  check('Aus dem Hauptmenü gewählt ist der Einsatz vergessen', S.plan === null && S.night === 1 && S.left >= 4);
}

// ---- a nemesis as the commander
{
  const N = g.nemesis;
  check('Wer den Spieler hier fällt, wird gemerkt, kommt aber nicht von selbst zurück', N.records('stealth') === true && N.returnsIn('stealth') === false);
  const entry = { id: 1, name: 'Kagetora', epi: 'scar', type: 'ronin', weapon: 'katana', style: 0, level: 2, kills: 1, met: 1, born: 0, seen: 0, marks: ['head'], know: null };
  N.wipe(); N.data.alive.push(entry);
  S.begin({ night: 3, guards: 0, commander: 'nemesis' });
  g.input.locked = true; g.started = true; step(5);
  const b = S.boss;
  check('Ein Erzfeind kann der Hauptmann sein: mit seinem Namen und seinem Zeichen', b?.nemesis === entry && S.of(b).boss && b.labelEl?.classList.contains('nemesis') && b.labelEl.classList.contains('st-boss') && b.labelEl.textContent.includes('Kagetora') && S.of(b).state === 0,
    [b?.name, b?.labelEl?.className]);
  b.inj.wound('torso', 9, 'cut', 0);
  for (let i = 0; i < 80 && S.phase === 'play'; i++) step(1);
  step(30);
  check('… fällt er, ist die Nacht gewonnen und die Rechnung beglichen', S.won && !N.list.includes(entry) && N.list.length === 0 && N.defeated[0]?.name === 'Kagetora', [S.won, N.list.length]);
  N.wipe();
  play('stealth'); step(3);
}

// ---- English
{
  g.i18n.set('en'); step(3);
  const [a] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }]);
  step(3); await wait();
  check('Englisch: in der Anzeige steht kein Deutsch', german($('stealth')).length === 0 && hud().includes('Hidden') && hud().includes('Night 1 · Guards: 1 · Alarm: no'), [german($('stealth')), hud()]);
  check('Englisch: Karte, Schild des Hauptmanns und Hilfe auch nicht', german(card).length === 0 && card.textContent.includes('Stealth') && german(S.boss.labelEl).length === 0 && german($('help').lastElementChild).length === 0, [german(card), german(S.boss.labelEl), german($('help').lastElementChild)]);
  S.boss.inj.wound('torso', 9, 'cut', 0);
  for (let i = 0; i < 60 && S.phase !== 'won'; i++) step(1);
  await wait();
  check('Englisch: das Ergebnis der Nacht auch nicht', german($('stealth')).length === 0 && hud().includes('Night 1 done') && hud().includes('unseen'), [german($('stealth')), hud()]);
  play('stealth'); step(3);
  P.inj.wound('torso', 9, 'cut', 0); step(120); await wait();
  check('Englisch: die Zeile zum Ende des Laufs auch nicht', german($('death')).length === 0 && $('death-sub').textContent.includes('Fell in night 1'), [german($('death')), $('death-sub').textContent]);
  g.front.refresh(); await wait();
  check('Englisch: der Rekord auf der Karte auch nicht', german(card).length === 0 && card.querySelector('.rec').textContent.includes('Record: night'), card.querySelector('.rec').textContent);
  g.i18n.set('de'); step(3); await wait();
  check('Zurück auf Deutsch steht alles wieder da', hud().includes('Verborgen') && card.textContent.includes('Schleichen'), hud());
  step(480);
}

// ---- leaving in the middle of it leaves nothing behind
{
  const [a, b] = camp([{ type: 'ronin', x: 0, z: 0, yaw: 0 }, { type: 'ashigaru', x: 4, z: -3, yaw: 0 }]);
  a.k.inj.wound('torso', 9, 'cut', 0); step(30);
  S.raise(b, true); tap('KeyX', 2); step(30); P.iframeT = 99;
  check('Mitten im Alarm, geduckt, mit einem Toten im Lager …', S.alarm && P.sneak === 1 && S.nBodies === 1 && document.querySelectorAll('.st-aw').length >= 1);
  play('duel'); g.standoff.cancel(); step(20);
  check('… den Modus verlassen: das Wetter von vorher ist zurück', g.weather.key === 'rain' && $('weather-label').textContent === g.weather.name, g.weather.key);
  check('… keine Kegel, keine Anzeige, keine Marken, kein Ducken', S.on === false && S.cones.parent !== g.scene && S.cones.count === 0 && !visible($('stealth')) && !document.querySelector('.st-aw') && !document.querySelector('.st-boss') && !P.sneak && S.n === 0 && S.plan === null,
    [S.on, S.cones.count, P.sneak, S.n]);
  check('… Physik und Szene sind so groß wie vor dem Modus', g.world.bodies.length === baseBodies && g.scene.children.length <= baseScene, [g.world.bodies.length, baseBodies, g.scene.children.length, baseScene]);
  const e = g.livingEnemies[0];
  still(0, 2); P.iframeT = 0; step(60);
  check('… und der Gegner im Duell kämpft wie immer', !e.stRec && e.brain.target === P && !e.relaxed && g.findFinisherTarget(P) === null, [e.brain.target === P]);
  step(10); P.iframeT = 99;
  const top = (() => { fresh(0, 8); for (const x of [...g.npcs]) g.removeNpc(x); K.add('KeyW'); let t = 0; for (let i = 0; i < 60; i++) { step(1); t = Math.max(t, Math.hypot(P.core.velocity.x, P.core.velocity.z)); } K.clear(); return t; })();
  check('… der Spieler geht wieder so schnell wie sonst', top > 4, top);
  tap('KeyX', 3);
  check('… und X duckt außerhalb des Modus niemanden', !P.sneak);
}

// ---- drawn for real: nothing is built in the middle of play, nothing piles up in the graphics card
{
  const draw = () => { g.composer.render = realRender; step(1); g.composer.render = () => {}; };
  const night = () => { play('stealth'); step(5); draw(); S.raise(S.recs[1], true); P.iframeT = 99; step(30); draw(); play('duel'); g.standoff.cancel(); step(3); draw(); };
  play('duel'); g.standoff.cancel(); step(3); draw();
  const programs = g.renderer.info.programs.length;
  night();
  const geo = g.renderer.info.memory.geometries;
  check('Kein Shader wird erst im Schleichen übersetzt', g.renderer.info.programs.length === programs, [programs, g.renderer.info.programs.length, g.renderer.info.programs.slice(programs).map((p) => (p.name || p.cacheKey.slice(0, 30))).join(' | ').slice(0, 300)]);
  night(); night(); night();
  check('Viermal hinein und hinaus: keine Geometrien bleiben in der Grafikkarte zurück', g.renderer.info.memory.geometries <= geo + 30 && g.world.bodies.length === baseBodies, [geo, g.renderer.info.memory.geometries]);
}

// ---- the daily run keeps its own weather
{
  play('stealth'); step(3);
  play('daily'); step(3);
  check('Aus dem Schleichen in die Tagesaufgabe: sie hat ihr eigenes Wetter', g.weather.key === g.daily.weather, [g.weather.key, g.daily.weather]);
  play('stealth'); step(3);
  check('Aus der Tagesaufgabe ins Schleichen: Nacht', g.weather.key === 'night');
  play('daily'); step(3);
  check('… und zurück: wieder das Wetter der Tagesaufgabe', g.weather.key === g.daily.weather, [g.weather.key, g.daily.weather]);
}

// ---- wiping
play('stealth'); step(3);
S.boss.inj.wound('torso', 9, 'cut', 0); step(60);
g.progress.wipe();
check('Fortschritt löschen: der Rekord ist weg, auch aus dem Speicher', S.best.night === 0 && S.best.ghost === 0 && stored() === null);
play('duel'); g.standoff.cancel(); step(20);
check('Am Ende ist alles in Ordnung', sane() === '' && g.world.bodies.length === baseBodies, [sane(), g.world.bodies.length, baseBodies]);
