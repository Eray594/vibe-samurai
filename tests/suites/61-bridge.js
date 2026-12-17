// @storage {"vibesamurai.settings": {"map": "bridge"}}
// The third map: a long narrow bridge with gaps in its rails, a gate at either end, and gusts of wind.
const programs0 = g.renderer.info.programs.length;       // every shader there is after loading
begin(); play('duel'); g.standoff?.cancel(); step(20);
const A = g.arena, W = A.gust;
const { MAPS } = await import('/src/maps.js');
const calm = () => { W.phase = 'calm'; W.t = 999; W.k = 0; };      // no gust while something else is being looked at
const xOf = (k) => (k.state === 'active' ? k.core.position : k.ragBodies.pelvis.position).x;
const EAST = -Math.PI / 2, WEST = Math.PI / 2;            // the way to face to walk that way
calm();

check('Die gespeicherte Karte wird geladen', g.map === 'bridge' && A.abyss === true && A.key === 'bridge', g.map);
check('Boden gibt es auf den Planken und unter den Toren, daneben nicht', A.solidAt(0, 0) && A.solidAt(3.9, 10) && !A.solidAt(4.3, 10) && A.solidAt(0, 23.5) && !A.solidAt(0, 26)
  && g.groundAt(0, 0, 0) === 0 && g.groundAt(5, 0, 0) < -10);
{
  let both = 0;
  for (let z = -23; z <= 23; z += 0.25) if (A.openAt(-3.9, z) && A.openAt(3.9, z)) both++;
  check('Sechs Lücken im Geländer, nie auf beiden Seiten zugleich, keine an den Toren', A.openAt(-3.9, 0) && A.openAt(3.9, 6) && !A.openAt(3.9, 0) && !A.openAt(-3.9, 6) && !A.openAt(3.9, 21) && !A.openAt(-3.9, -21)
    && both === 0 && A.rail.length === 28, [both, A.rail.length]);
}
check('Das Licht ist das dieser Karte und steht so in der Leiste', g.weather.name === 'Nebel in der Schlucht' && $('weather-label').textContent === 'Nebel in der Schlucht' && g.scene.fog.density < 0.012, [g.weather.name, $('weather-label').textContent]);

// ---- what the rest of the game asks a map
{
  const o = { x: 9, z: 9 }, p = { x: 9, z: -40 };
  A.keepIn(p, 0);
  const in1 = A.inside(0, 0) && A.inside(3.7, 22.9) && !A.inside(3.8, 0) && !A.inside(0, 23.2) && A.inside(4.5, 0, -1) && !A.inside(3.5, 0, 2);
  const push = A.pushIn(0, 0, 2.3, o) === false && o.x === 0 && o.z === 0 && A.pushIn(3.6, -22.5, 2.3, o) === true && o.x < 0 && o.z > 0;
  const wall = A.wallAt(3.4, 0, 0.9, o) === o && o.x === -1 && o.z === 0 && A.wallAt(-3.4, 0, 0.9, o) === null && A.wallAt(0, -22.6, 0.9, o) === o && o.z === 1 && A.wallAt(0, 0, 0.9, o) === null;
  const inw = A.inward(3, 0, o).x === -1 && A.inward(0, 22, o).z === -1;
  const cam = A.keepCamera({ x: 30, z: 30 }, 0);
  check('Die Karte beantwortet die Fragen nach ihrer Form', in1 && push && wall && inw && p.x === 3.72 && p.z === -23 && cam.x === 9 && cam.z < 23, [in1, push, wall, inw, p, cam]);
}

// ---- the rail holds, the gap does not
{
  solo(null);            // (the duel's opponent would have his say otherwise)
  fresh(1.5, 0, EAST);
  K.add('KeyW'); step(200); K.delete('KeyW');
  check('Gegen das Geländer gelaufen: es hält', P.state === 'active' && xOf(P) < 3.75 && xOf(P) > 2.8 && Math.abs(P.core.position.y - 0.98) < 0.2 && !P.fell, [xOf(P), P.core.position.y, P.state, P.fell, W.phase]);
  check('Am Geländer gibt es eine Wand zum Abstoßen, an der Lücke nicht', !!g.wallNear(P) && (fresh(-3.5, 0), g.wallNear(P) === null));
  fresh(-1.5, 0, WEST);
  K.add('KeyW'); let fell = -1;
  for (let f = 0; f < 400 && fell < 0; f++) { step(1); if (P.fell) fell = f; }
  K.delete('KeyW');
  check('Durch die Lücke gelaufen: der Spieler stürzt ab', fell > 0 && P.dead && P.inj.cause === 'In den Abgrund gestürzt' && sane() === '', [fell, xOf(P), P.inj.cause, sane()]);
  step(60 * 7);
  check('… und steht im freien Spiel nach ein paar Sekunden wieder auf der Brücke', P.state === 'active' && !P.dead && !P.fell && P.weapon.attached && Math.abs(xOf(P)) < 3 && Math.abs(P.core.position.y - 0.98) < 0.25 && sane() === '', [P.state, xOf(P), P.core.position.y]);
}

// ---- an opponent knocked over the edge is gone, and counts
{
  fresh(0, 4); const e = dummy('ronin', V(-3.2, 0, 0)); step(10); calm();
  const kills = g.kills, said = [];
  const co = g.callout.bind(g); g.callout = (t, ...r) => { said.push(t); return co(t, ...r); };
  e.goRagdoll(V(-7, 2, 0).clone(), 'torso', false);
  let fell = -1;
  for (let f = 0; f < 300 && fell < 0; f++) { step(1); if (e.fell) fell = f; }
  step(30);
  g.callout = co;
  check('Ein Gegner, der über die Kante geht, stürzt ab und zählt als besiegt', fell > 0 && e.dead && g.kills === kills + 1 && said.includes('IN DEN ABGRUND!') && sane() === '', [fell, e.dead, g.kills, said]);
  step(60 * 9);
  const y = e.ragBodies?.pelvis?.position.y ?? 0;
  check('… und bleibt unten liegen, statt endlos zu fallen', y >= -40.01 && y < -20 && sane() === '', y);
  const e2 = dummy('ronin', V(3.0, 0, 0)); step(10);
  e2.goRagdoll(V(5, 0.6, 0).clone(), 'torso', false); step(240);
  check('Derselbe Stoß gegen das Geländer: er bleibt oben', !e2.fell && Math.abs(xOf(e2)) < 4 && sane() === '', [xOf(e2), e2.fell]);
  solo(null);
}

// ---- nobody but the player walks over an open edge on his own
{
  fresh(-3.9, 0); const e = solo('ronin', V(1, 0, 4)); calm(); let far = 0, hurt = false;
  for (let f = 0; f < 720; f++) { P.iframeT = 1; if (P.state !== 'active') { hurt = true; break; } step(1); if (e.state === 'active') far = Math.max(far, -xOf(e)); }
  check('Gegner folgen nicht über die offene Kante', !e.fell && far < 3.35 && far > 1.5 && sane() === '', [far, e.fell, hurt]);
  solo(null);
}
check('Die Karte weiß, wo eine offene Kante nah ist', A.nearEdge(-3.2, 0) && !A.nearEdge(0, 0) && !A.nearEdge(3.2, 0) && !A.nearEdge(-3.2, 6));
{
  const said = []; const co = g.callout.bind(g); g.callout = (t, ...r) => { said.push(t); return co(t, ...r); };
  g.edgeSayT = 0; fresh(0, 4); step(30); const none = !said.includes('VORSICHT, KANTE!');
  fresh(-3.3, 0); step(20);
  g.callout = co;
  check('Nah an der offenen Kante kommt eine Warnung', none && said.includes('VORSICHT, KANTE!'), said);
  fresh(0, 4);
}

// ---- loose things go over the edge too, and blood does not hang in the air
{
  fresh(0, 4);
  const it = A.breakables.items.find((i) => i.kind === 'pot' && !i.broken);
  it.body.position.set(5.2, 0.5, 0); it.body.velocity.set(0, 0, 0); step(90);
  check('Was lose neben der Brücke liegt, fällt', it.body.position.y < -3, it.body.position.y);
  const n = g.effects.decalNext; g.effects.stain(5.5, 0, 0.3);
  const n2 = g.effects.decalNext; g.effects.stain(1, 3, 0.3);
  check('Blutflecken gibt es nur auf den Planken', n2 === n && g.effects.decalNext !== n2 || g.effects.noBlood, [n, n2, g.effects.decalNext]);
  g.resetArena(); step(10); calm();
}

// ---- opponents come out of the gates, at both ends; friends appear beside the player
{
  const o = V(0, 0, 0).clone(); let north = 0, south = 0, bad = 0;
  for (let i = 0; i < 60; i++) { const c = A.spawnSpot(1, P.getPos(), o); if (!c || Math.abs(c.z) < 16 || Math.abs(c.z) > 22.4 || Math.abs(c.x) > 2.7 || (Math.abs(c.z) > 19.75 && Math.abs(c.x) > 1.4)) bad++; else if (c.z < 0) north++; else south++; }
  check('Gegner erscheinen an den Toren, an beiden Enden', bad === 0 && north > 8 && south > 8, [bad, north, south]);
  fresh(0, 0); solo(null); const list = []; for (let i = 0; i < 6; i++) list.push(g.spawnFighter(1, 'ashigaru'));
  const ally = g.spawnFighter(0); const ap = ally.core.position;
  check('… auch wirklich: sechs Gegner stehen an den Toren, ein Verbündeter beim Spieler', list.every((e) => Math.abs(e.core.position.z) > 16 && A.inside(e.core.position.x, e.core.position.z)) && Math.abs(ap.z) < 4 && Math.abs(ap.x) < 2.7,
    list.map((e) => e.core.position.z.toFixed(1)));
  // and from there they reach the player in the middle
  g.removeNpc(ally);
  for (const e of list) e.brain.aggr = 1.3;
  let near = 0; calm();
  for (let f = 0; f < 60 * 14; f++) { P.iframeT = 1; step(1); }
  for (const e of list) if (!e.dead && Math.hypot(xOf(e) - xOf(P), (e.state === 'active' ? e.core.position.z : 99) - P.core.position.z) < 5) near++;
  check('… und kommen von beiden Seiten bis zum Spieler', near >= 4 && list.every((e) => !e.fell) && sane() === '', [near, sane()]);
  solo(null);
  const r = g.spawnFighter(1, 'rider');
  check('Für Reiter ist kein Platz: an ihrer Stelle kommt ein Samurai', r.kind.key === 'samurai' && g.horses.length === 0 && !(r.mountH > 0), [r.kind.key, g.horses.length]);
  solo(null);
}

// ---- the wind
{
  g.resetArena(); g.standoff?.cancel(); step(5);
  check('Nach einem Neustart ist es erst einmal still', W.phase === 'calm' && W.t >= 13 && W.t <= 20 && A.breeze === 0, [W.phase, W.t]);
  fresh(0, 4); const e = dummy('ronin', V(0, 0, -3)); const edge = g.spawnFighter(1, 'ronin', V(2.9, 0, 6)); edge.brain.update = () => {}; step(20);
  const said = []; const co = g.callout.bind(g); g.callout = (t, ...r) => { said.push(t); return co(t, ...r); };
  W.t = 0.02; step(5);
  check('Der Wind kommt von selbst und wird angekündigt', W.phase === 'warn' && said.includes('WINDSTOSS!') && Math.abs(W.dir) === 1, [W.phase, said]);
  g.callout = co;
  A.startGust(1);
  const x0 = xOf(e), p0 = xOf(P);
  step(Math.round(2.2 * 60) - 6);
  const still = Math.abs(xOf(e) - x0) < 0.05 && W.phase === 'warn' && A.breeze > 0;
  step(12);
  const blowing = W.phase === 'blow';
  step(Math.round(1.7 * 60) + 20);
  const de = xOf(e) - x0, dp = xOf(P) - p0;
  check('Erst sieht man ihn kommen, dann schiebt er alle zur Seite, dann ist es wieder still', still && blowing && W.phase === 'calm' && W.t > 20 && W.t < 39 && de > 0.3 && de < 3.2 && dp > 0.3 && dp < 3.2 && A.breeze === 0, [still, blowing, W.phase, de, dp]);
  check('… wer an einer offenen Kante steht und nicht taumelt, wird nicht hinuntergeweht', !edge.fell && edge.state === 'active' && xOf(edge) < 3.4 && sane() === '', [xOf(edge), edge.fell]);
  // in the air there is nothing to hold on to
  solo(null); fresh(0, 4); step(5); A.startGust(-1); step(Math.round(2.2 * 60) + 14);
  const a0 = xOf(P); tap('Space'); step(40); const air = a0 - xOf(P);
  fresh(0, 4); calm(); A.startGust(-1); step(Math.round(2.2 * 60) + 14);
  const b0 = xOf(P); step(40); const ground = b0 - xOf(P);
  check('… im Sprung trägt er weiter als im Stand', air > ground + 0.15 && ground > 0.05, [air, ground]);
  calm();
  play('tutorial'); step(5); W.t = 0.02; step(30);
  check('In der Einführung weht kein Wind', W.phase === 'calm' && A.breeze === 0, W.phase);
  play('duel'); g.standoff?.cancel(); step(5); calm();
}

// ---- the galleries in the gatehouses are there to climb
{
  const top = g.platforms[0], cx = (top.x0 + top.x1) / 2, cz = (top.z0 + top.z1) / 2;
  check('Die Galerien in den Torhäusern tragen', g.platforms.length === 4 && top.top === 2.6 && g.groundAt(cx, cz, 3) === 2.6 && g.platforms[1].top === 0.95 && cx > 0 && cz < 0 && g.platforms[2].x1 < 0 && g.platforms[2].z0 > 0, g.platforms);
  fresh(0, 4); P.core.position.set(cx, 2.6 + 0.98, cz); P.core.velocity.set(0, 0, 0); step(90);
  check('… oben stehen geht', P.state === 'active' && Math.abs(P.core.position.y - (2.6 + 0.98)) < 0.2 && P.groundY === 2.6, [P.core.position.y, P.groundY]);
  fresh(0, 4);
}
check('Waffenständer, Laternen, Matten und Kisten stehen auf den Planken', A.inside(A.rack.origin.x, A.rack.origin.z) && A.rack.slots.every((s) => A.inside(s.world.x, s.world.z, 0.5))
  && A.breakables.items.length === 25 && A.breakables.items.every((i) => A.solidAt(i.body.position.x, i.body.position.z)) && A.mats.length === 9 && A.mats.every((m) => A.inside(m.x, m.z)), A.breakables.items.length);

// ---- every mode runs here, except what the map declares it cannot host
check('Die Karte sagt, was auf ihr nicht geht', MAPS.bridge.without.includes('defense') && MAPS.bridge.swap.rider === 'samurai' && !MAPS.yard.without && !MAPS.cliff.without);
{
  play('duel'); step(3); g.play('defense'); step(3);
  check('Die Verteidigung lässt sich hier nicht starten', g.mode === 'duel' && !g.defense.active, g.mode);
}
for (const mode of ['survival', 'chaos', 'versus', 'training', 'daily', 'tutorial', 'skirmish']) {
  let bad = '';
  try { play(mode); g.standoff?.cancel(); W.t = Math.min(W.t, 1); for (let f = 0; f < 300 && !bad; f++) { P.iframeT = 1; step(1); if (f % 30 === 0) bad = sane(); } } catch (err) { bad = String(err.stack || err); }
  check(`Der Modus „${mode}“ läuft auf dieser Karte`, bad === '' && g.mode === mode, bad);
}
play('duel'); step(10);
for (const w of ['night', 'rain', 'snow', 'dusk']) { g.weather.set(w); step(20); }
check('Jedes Wetter lässt sich einstellen', g.weather.key === 'dusk' && sane() === '');

// ---- the way here and back: the main menu
{
  g.openMainMenu(); step(2);
  const btn = (k) => document.querySelector(`#map-row [data-map="${k}"]`);
  const card = document.querySelector('#mode-cards [data-mode="defense"]'), other = document.querySelector('#mode-cards [data-mode="survival"]');
  let reloads = 0; g.reload = () => { reloads++; };
  check('Hauptmenü: alle drei Karten stehen zur Wahl, die geladene ist markiert', document.querySelectorAll('#map-row [data-map]').length === 3 && visible($('map-row')) && btn('bridge').classList.contains('active') && !btn('yard').classList.contains('active')
    && btn('bridge').textContent === 'Nebelbrücke' && $('map-note').textContent.length > 10, $('map-note').textContent);
  check('… die Verteidigung ist hier ausgegraut und sagt warum, die anderen Modi nicht', card.disabled && card.classList.contains('soon') && card.querySelector('.rec').textContent === 'Auf dieser Karte nicht spielbar' && !other.disabled && !other.classList.contains('soon'), card.querySelector('.rec').textContent);
  card.click(); step(2);
  check('… ein Klick darauf startet nichts', g.mainMenu && g.mode === 'duel', g.mode);
  btn('bridge').click();
  check('… ein Klick auf die geladene Karte tut nichts', reloads === 0);
  btn('cliff').click();
  const saved = JSON.parse(localStorage.getItem('vibesamurai.settings') || '{}');
  check('… ein Klick auf eine andere speichert die Wahl und lädt neu', reloads === 1 && saved.map === 'cliff' && g.settings.map === 'cliff', [reloads, saved.map]);
  g.settings.set('map', 'bridge');
}

// ---- what it costs to draw, and that nothing is built in the middle of play
{
  g.composer.render = realRender; play('duel'); g.standoff?.cancel(); step(3);
  for (const e of [...g.npcs]) g.removeNpc(e);
  const cam = g.updateCamera; g.updateCamera = () => { g.camera.position.set(0, 9, 17); g.camera.lookAt(0, 1, -2); };
  g.renderer.info.autoReset = false; step(2); g.renderer.info.reset(); step(1);
  const calls = g.renderer.info.render.calls, tris = g.renderer.info.render.triangles;
  g.renderer.info.autoReset = true; g.updateCamera = cam;
  // (the yard, drawn the same way: 296 calls and 304 000 triangles)
  check('Die leere Brücke kostet nicht mehr zu zeichnen als der Hof', calls <= 296 && tris <= 304000, [calls, tris]);
  A.startGust(1); g.spawnFighter(1, 'archer'); g.spawnFighter(1, 'oni'); g.weather.set('rain'); step(4); g.weather.set('night'); step(4); g.weather.set('dusk'); step(150);
  check('Im Spiel wird kein Shader mehr gebaut', g.renderer.info.programs.length === programs0, [programs0, g.renderer.info.programs.length]);
  calm(); play('duel'); step(3);
  check('Am Ende wird noch gezeichnet', sane() === '');
}
