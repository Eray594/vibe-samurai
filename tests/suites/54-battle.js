// Schlacht (src/battle.js): two lines, morale, rout, the ladder of battles, its record, the single battle for other
// modes, and what the performance work promises (draw calls, logic time, nothing piling up). Nothing waits for
// luck: who falls is decided here, and the clock is stepped.
const B = g.battle, KEY = 'vibesamurai.battle', F = g.features;
const { G, MASK } = await import('/src/physics.js');
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return 'kaputt'; } };
const card = () => document.querySelector('#mode-cards [data-mode="battle"]');
const side = (t) => g.npcs.filter((k) => k.team === t && !k.dead && !k.counted && !k.bRout && !k.disposed);
const kill = (k) => { k.inj.wound('torso', 9, 'cut', 0); };
const quiet = () => { for (const k of g.npcs) if (!k.bRout) k.brain.update = () => {}; };
/** Step until the lines are complete (men arrive a few a frame). */
const lined = () => { for (let i = 0; i < 80 && B.queue.length; i++) step(1); step(2); };
/** Step until the phase is this one (or the frames run out). */
const until = (phase, frames = 900) => { for (let i = 0; i < frames && B.phase !== phase; i++) step(1); return B.phase === phase; };
const draw = () => { g.composer.render = realRender; step(1); g.composer.render = () => {}; };
const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

check('Das Feature ist angemeldet und hat seinen Modus', g.battle === B && g.modes.battle?.owner === B && F.owner.battle === B && g.modes.battle.run === true && g.modes.battle.coop === true && g.modes.battle.nemesis === true);
check('Das Hauptmenü hat eine Karte dafür, ohne Rekord', !!card() && card().textContent.includes('Schlacht') && card().querySelector('.rec').textContent === 'Noch kein Rekord', card()?.textContent);

begin(); step(10);
g.enemyType = 'ronin';
play('duel'); g.standoff.cancel(); step(10);
const baseBodies = g.world.bodies.length, baseScene = g.scene.children.length, baseLod = g.lodDist;

// ---- the lines
play('battle'); P.iframeT = 1e9;
check('Die Schlacht beginnt mit dem Aufmarsch', g.mode === 'battle' && B.on && B.phase === 'muster' && B.number === 1 && g.wave === 1 && B.ladder, [B.phase, B.number, g.wave]);
const arrivals = []; { let last = g.npcs.length; for (let i = 0; i < 40 && B.queue.length; i++) { step(1); arrivals.push(g.npcs.length - last); last = g.npcs.length; } step(2); }
check('Die Reihen füllen sich über mehrere Bilder, nie mehr als zwei Mann in einem', arrivals.length >= 8 && Math.max(...arrivals) <= 2, arrivals);
const n = B.size[0];
check('Größe nach Grafikstufe: auf „Hoch“ zwölf gegen zwölf', g.quality.level === 3 && n === 12 && B.size[1] === 12 && B.sizeFor() === 12, [g.quality.level, B.size]);
{
  const lv = g.quality.level, sizes = [];
  for (let l = 0; l < 6; l++) { g.quality.level = l; sizes.push(B.sizeFor()); }
  g.quality.level = lv;
  check('… von acht auf der niedrigsten bis vierzehn auf der höchsten Stufe', sizes.join() === '8,8,10,12,12,14', sizes);
}
check('Beide Seiten stehen vollzählig: der Spieler ist einer der Seinen', side(0).length === n - 1 && side(1).length === n && B.strength[0] === n && B.strength[1] === n, [side(0).length, side(1).length, B.strength]);
check('… einander gegenüber, jede Seite auf ihrer Hälfte', side(0).every((k) => k.core.position.z > 3) && side(1).every((k) => k.core.position.z < -3) && P.core.position.z > 3,
  [Math.min(...side(0).map((k) => k.core.position.z)), Math.max(...side(1).map((k) => k.core.position.z))]);
check('… der Spieler in der Mitte der vordersten Reihe', Math.abs(P.core.position.x) < 0.3 && side(0).every((k) => k.core.position.z >= P.core.position.z - 0.3), [P.core.position.x, P.core.position.z]);
check('… und niemand steht dem Spieler im Rücken, wo die Kamera ist', !side(0).some((k) => Math.abs(k.core.position.x) < 1.2 && k.core.position.z > P.core.position.z + 0.5 && k.core.position.z < P.core.position.z + 4));
step(70);
check('Stille vor dem Sturm: jeder hält seinen Platz', B.phase === 'muster' && g.npcs.every((k) => Math.hypot(k.core.position.x - k.brain.post.x, k.core.position.z - k.brain.post.z) < 1) && g.npcs.every((k) => !k.brain.target),
  g.npcs.map((k) => +Math.hypot(k.core.position.x - k.brain.post.x, k.core.position.z - k.brain.post.z).toFixed(1)));
check('… den Blick zum Feind', side(0).every((k) => turn(k.yawActual, 0) < 0.7) && side(1).every((k) => turn(k.yawActual, Math.PI) < 0.7), g.npcs.map((k) => +k.yawActual.toFixed(1)));
{
  const role = (t, r) => side(t).filter((k) => k.bRole === r);
  const back = (t) => Math.max(...side(t).map((k) => Math.abs(k.core.position.z)));
  check('Aufstellung: Speerträger, Samurai, Bogenschützen und ein Taishō je Seite', [0, 1].every((t) => role(t, 'spear').length >= 4 && role(t, 'blade').length >= 2 && role(t, 'archer').length >= 1 && role(t, 'commander').length === 1),
    [0, 1].map((t) => ['spear', 'blade', 'archer', 'commander'].map((r) => role(t, r).length)));
  check('… die Speere vorn, die Bogenschützen ganz hinten', [0, 1].every((t) => role(t, 'archer').every((k) => Math.abs(k.core.position.z) > back(t) - 1.8) && role(t, 'spear').every((k) => k.weapon.def.key === 'yari')
    && Math.min(...role(t, 'spear').map((k) => Math.abs(k.core.position.z))) <= Math.min(...role(t, 'blade').map((k) => Math.abs(k.core.position.z)))));
  check('… jeder Taishō trägt ein Feldzeichen, und hinter jeder Reihe stehen zwei', [0, 1].every((t) => B.leader[t] === role(t, 'commander')[0] && !!B.leader[t].bStandard?.parent) && B.flags.length === 4 && B.flags.every((f) => f.parent === g.scene));
  check('… die Seiten tragen ihre Farben auf dem Rücken', role(0, 'spear').every((k) => k.style.sashimono === 0x20406a) && role(1, 'spear').every((k) => k.style.sashimono === 0x8a1418));
  check('Auf dieser Karte ist in der ersten Schlacht noch kein Reiter dabei', !g.npcs.some((k) => k.mountH > 0));
}
const hud = $('battle-hud');
check('Die Leiste zeigt Stärke und Moral beider Seiten', visible(hud) && hud.querySelector('.bt-n.own').textContent === String(n) && hud.querySelector('.bt-n.foe').textContent === String(n) && hud.querySelector('.bt-bar.own i').style.width === '100%' && hud.querySelector('.bt-name').textContent === 'Schlacht 1', hud.textContent);
{
  let writes = 0; const ob = new MutationObserver((l) => { writes += l.length; }); ob.observe(hud, { subtree: true, childList: true, characterData: true, attributes: true });
  step(30); await new Promise((r) => setTimeout(r, 0));
  ob.disconnect();
  check('… und wird nicht angefasst, solange sich nichts ändert', writes === 0, writes);
}

// ---- what a crowd costs: the fighters are drawn as a few skinned meshes, few name tags, the dead are cleared sooner
check('In der Schlacht gilt: alle als Skelett-Netz, sieben Namensschilder, sechs Tote', g.lodDist === 0 && g.labelMax === 7 && g.corpseCap === 6 && g.corpseRest === 2 && g.npcs.every((k) => k.lod && k.lodOn), [g.lodDist, g.labelMax, g.corpseCap]);
check('… ein Kämpfer ist so höchstens acht Zeichenaufrufe statt zwei Dutzend', g.npcs.every((k) => k.lod.meshes.length <= 8 && k.lod.meshes.every((m) => m.visible) && k.lod.own.every((m) => !m.visible) && k.lod.own.length >= 18), g.npcs.map((k) => [k.lod.meshes.length, k.lod.own.length])[0]);
check('… der Spieler selbst bleibt, wie er war', !P.lod);
{
  // the same fighter both ways: the same triangles
  const k = side(1)[0]; let a = 0, b = 0;
  for (const m of k.lod.own) a += m.geometry.attributes.position.count; for (const m of k.lod.meshes) b += m.geometry.attributes.position.count;
  check('… und es ist dieselbe Figur: kein Dreieck weniger', a === b && a > 9000, [a, b]);
}
step(4);
check('Nur die Nächsten tragen ein Namensschild', $('labels').children.length <= 12 && [...$('labels').children].filter((el) => el.style.display !== 'none').length <= 9, [$('labels').children.length, [...$('labels').children].filter((el) => el.style.display !== 'none').length]);

// ---- friendly fire is not possible, by collision groups
{
  const a = side(0)[0], b = side(0)[1], e = side(1)[0];
  const hits = (w, c) => !!(w.collisionFilterGroup & c.collisionFilterMask && c.collisionFilterGroup & w.collisionFilterMask);
  check('Die Klinge eines Verbündeten trifft weder den Spieler noch einen Verbündeten', !hits(a.weapon.body, P.core) && !hits(a.weapon.body, b.core) && !hits(P.weapon.body, a.core) && hits(a.weapon.body, e.core) && hits(e.weapon.body, a.core) && hits(e.weapon.body, P.core));
  check('… und die eines Feindes keinen Feind', !hits(e.weapon.body, side(1)[1].core));
  const arrow = g.launch('arrow', a, V(P.core.position.x, 1.2, P.core.position.z + 1.5).clone(), V(0, 0, -1).clone(), 30);
  P.iframeT = 0; const blood = P.inj.blood, parts = JSON.stringify(P.inj.parts);
  step(12);
  check('Der Pfeil eines Verbündeten verletzt den Spieler nicht', !!arrow && P.inj.blood === blood && JSON.stringify(P.inj.parts) === parts && P.state === 'active');
  P.iframeT = 1e9;
}

// ---- orders
{
  check('Befehl: anfangs Angriff', B.order === 'attack' && hud.querySelector('.bt-o').textContent === 'Befehl: Angriff', hud.querySelector('.bt-o').textContent);
  tap('KeyJ', 2);
  check('J: Stellung halten (vor dem Sturm ändert das nichts an den Plätzen)', B.order === 'hold' && hud.querySelector('.bt-o').textContent === 'Befehl: Stellung halten' && side(0).every((k) => k.brain.leash < 1));
  tap('KeyJ', 2); const f = B.order; tap('KeyJ', 2);
  check('J, J: Zu mir, dann wieder Angriff', f === 'follow' && B.order === 'attack');
}

// ---- the cry, and the lines close
check('Nach der Stille der Schlachtruf: die Reihen gehen aufeinander los', until('fight', 300) && side(1).every((k) => !k.brain.post) && side(0).every((k) => !k.brain.post) && B.start[0] === n && B.start[1] === n, [B.phase, B.start]);
{
  const gap = () => { let d = 99; for (const a of side(0)) for (const b of side(1)) d = Math.min(d, Math.hypot(a.core.position.x - b.core.position.x, a.core.position.z - b.core.position.z)); return d; };
  const d0 = gap(); let d1 = d0;
  for (const k of g.npcs) k.inj.wound = () => ({ sev: 0, ev: [] });       // (nobody falls while we watch them close)
  for (let i = 0; i < 400 && d1 > 3; i++) { step(1); d1 = gap(); }
  check('… und treffen sich', d0 > 7 && d1 <= 3, [d0, d1]);
  check('Wie viele zugleich angreifen dürfen, richtet sich nach der Stärke', g.maxTokens(0) === 4 && g.maxTokens(1) === 4, [g.maxTokens(0), g.maxTokens(1)]);
  for (const k of g.npcs) delete k.inj.wound;
  tap('KeyJ', 2);
  check('Befehl im Kampf: Stellung halten gibt jedem seinen Platz', B.order === 'hold' && side(0).every((k) => k.brain.post && k.brain.leash === 5 && !k.brain.follow));
  tap('KeyJ', 2);
  check('… Zu mir: sie bleiben beim Spieler', side(0).every((k) => k.brain.post && k.brain.follow));
  tap('KeyJ', 2);
  check('… Angriff: sie sind wieder frei', side(0).every((k) => !k.brain.post));
}

// ---- morale: losses and the commander
quiet(); step(20);
{
  const m0 = B.morale[1];
  const cmd = B.leader[1];
  kill(cmd); step(120);
  check('Fällt der feindliche Taishō, sinkt die Moral seiner Seite deutlich', B.leaderDown[1] && B.morale[1] < m0 - 0.2 && B.morale[1] > 0.45 && B.phase === 'fight', [m0, B.morale[1]]);
  check('… die Leiste zeigt es', hud.querySelector('.bt-n.foe').textContent === String(n - 1) && parseInt(hud.querySelector('.bt-bar.foe i').style.width) < 80, hud.querySelector('.bt-bar.foe i').style.width);
  const foes = side(1);
  kill(foes[0]); kill(foes[1]); step(90);
  check('Mit den Verlusten wankt sie: die Zaghaften weichen', B.wavered[1] && B.morale[1] < 0.45 && B.phase === 'fight' && !B.wavered[0], [B.morale, B.wavered]);
  kill(foes[2]); kill(foes[3]);
  const honor0 = g.progress.honor;
  check('Zu viele verloren: die Seite bricht', until('rout', 200) && B.broken === 1, [B.phase, B.morale, B.strength]);
  const run = g.npcs.filter((k) => k.bRout);
  check('… wer noch steht, flieht', run.length === n - 5 && B.strength[1] === 0 && run.every((k) => k.team === 1 && k.routTo.z < -8), [run.length, B.strength]);
  const z0 = run.map((k) => k.core.position.z);
  step(45);
  check('… zum eigenen Ende des Feldes, ohne noch zu kämpfen', run.filter((k) => !k.disposed && k.state === 'active').every((k, i) => !k.brain.attacking && !k.brain.target) && run.some((k, i) => k.disposed || k.core.position.z < z0[i] - 0.5));
  check('Sind die Fliehenden fort, ist die Schlacht gewonnen', until('won', 1200) && B.outcome === 'won' && run.every((k) => k.disposed || k.dead) && B.fled >= 1 && !g.runOver, [B.phase, B.fled, side(1).length]);
  check('… das bringt Ehre und steht in der Leiste', g.progress.honor >= honor0 + 50 && B.honor === 50 && hud.querySelector('.bt-res').textContent === 'Sieg · +50 Ehre' && visible(hud.querySelector('.bt-res')), [g.progress.honor - honor0, hud.querySelector('.bt-res').textContent]);
  check('… niemand wurde bis zum letzten Mann niedergemacht', B.fled >= 3 && g.kills <= 6, [B.fled, g.kills]);
}

// ---- the ladder: the next battle, the fallen replaced
{
  const allies = side(0); kill(allies[0]); kill(allies[1]); allies[2].inj.blood = 0.45;       // two fall, one is badly hurt
  const hurt = allies[2];
  step(30);
  const heals = ctl.heals = 1;
  check('Die nächste Schlacht folgt von selbst', until('muster', 500) && B.number === 2 && g.wave === 2 && B.outcome === null, [B.phase, B.number]);
  lined();
  check('… die Gefallenen sind ersetzt, der Schwerverwundete geht vom Feld', side(0).length === n - 1 && side(1).length === B.size[1] && (hurt.bRout || hurt.disposed || hurt.counted) && ctl.heals === heals + 1, [side(0).length, side(1).length, hurt.bRout]);
  check('… die neue feindliche Reihe ist zäher als die erste', side(1).filter((k) => k.bRole === 'blade').length >= 3 && side(1).every((k) => k.brain.aggr >= k.kind.aggr[0] * 1.04 - 1e-6));
  check('… und wieder halten alle ihren Platz, bis der Ruf kommt', B.phase === 'muster' && side(1).every((k) => k.brain.post && k.brain.leash < 1));
  B.number = 5; B.opts = { ladder: true }; B.size[1] = 14;
  const r3 = B.roster(1).map((r) => r[0]);
  check('Spätere Schlachten: ein Reiter, ein Oni, ein Teppō-Schütze, und immer ein Taishō', r3.length === 14 && r3.includes('rider') && r3.includes('oni') && r3.filter((r) => r === 'commander').length === 1 && B.roster(1).some((r) => r[1].ranged === 'gun'), r3);
  B.number = 2; B.size[1] = side(1).length;
}

// ---- losing: the player's line breaks
{
  until('fight', 400); quiet();
  for (const k of side(0).slice(0, 8)) kill(k);
  check('Verliert die eigene Seite zu viele, bricht sie', until('lost', 300) && B.broken === 0 && B.outcome === 'lost', [B.phase, B.morale, B.strength]);
  check('… der Lauf ist zu Ende, mit seinem Ergebnis', g.runOver && /^Schlacht 2 · \d+ besiegt · \d+:\d\d {2}— {2}neuer Rekord!$/.test(g.runResult) && hud.querySelector('.bt-res').textContent === 'Niederlage', g.runResult);
  check('… der Rekord ist gespeichert', stored()?.wave === 2 && Number.isInteger(stored().kills) && Number.isInteger(stored().time), stored());
  check('… und steht auf der Karte im Hauptmenü', card().querySelector('.rec').textContent.startsWith('Rekord: Schlacht 2 · '), card().querySelector('.rec').textContent);
  const mine = g.npcs.filter((k) => k.bRout && k.team === 0);
  check('… die Verbündeten fliehen zu ihrem Ende', mine.length >= 2 && mine.every((k) => k.routTo.z > 8), mine.length);
  for (let i = 0; i < 700 && B.number !== 1; i++) step(1);
  check('Nach einer Weile beginnt ein neuer Lauf mit der ersten Schlacht', B.number === 1 && B.phase === 'muster' && !g.runOver && g.kills === 0 && g.wave === 1, [B.number, B.phase, g.runOver]);
}

// ---- the player falls: the run ends as in any scored mode
{
  lined(); until('fight', 400); quiet();
  P.iframeT = 0; P.inj.wound('torso', 9, 'cut', 0); step(90);
  check('Fällt der Spieler, endet der Lauf: schlechter als der Rekord wird es dazugesagt', g.runOver && /^Schlacht 1 · \d+ besiegt · \d+:\d\d {2}— {2}Rekord: Schlacht 2 · /.test(g.runResult) && stored().wave === 2, g.runResult);
  check('… der Todesbildschirm zeigt es', $('death').classList.contains('show') && $('death-sub').textContent.includes('Schlacht 1'), $('death-sub').textContent);
  for (let i = 0; i < 500 && !(B.number === 1 && !g.runOver); i++) step(1);
  check('… und es geht von vorn los', !g.runOver && P.state === 'active' && B.phase === 'muster');
  P.iframeT = 1e9;
}

// ---- a broken save, and deleting progress
{
  for (const bad of ['{kaputt', '"text"', '[1,2]', '{"wave":"x","kills":3}', '{"wave":-4,"kills":1,"time":2}', '{"wave":3}', 'null', '{"wave":1e999,"kills":2}']) {
    localStorage.setItem(KEY, bad);
    let ok = false, line = '';
    try { ok = B.record() === 'Noch kein Rekord'; line = B.endRun({ wave: 1, kills: 0, time: 3 }); } catch (err) { line = String(err); }
    check(`Kaputter Spielstand (${bad.slice(0, 22)}): wie keiner, und der nächste Lauf wird ein Rekord`, ok && line.endsWith('neuer Rekord!') && stored()?.wave === 1, [ok, line]);
  }
  localStorage.setItem(KEY, JSON.stringify({ wave: 7.9, kills: 12, time: 80, more: 'x' }));
  check('Ein gültiger Rekord wird gelesen', B.record() === 'Rekord: Schlacht 7 · 12 besiegt · 1:20', B.record());
  check('… ein schlechterer Lauf überschreibt ihn nicht', B.endRun({ wave: 3, kills: 40, time: 5 }).includes('Rekord: Schlacht 7') && stored().wave === 7.9);
  g.progress.wipe();
  check('Fortschritt löschen löscht auch den Rekord der Schlacht', localStorage.getItem(KEY) === null && B.record() === 'Noch kein Rekord');
}

// ---- leaving in the middle of a battle
play('battle'); P.iframeT = 1e9; lined(); until('fight', 400); step(120);
play('duel'); g.standoff.cancel(); step(30);
check('Mitten in der Schlacht gehen: nichts bleibt zurück', !B.on && B.phase === null && B.flags.length === 0 && g.world.bodies.length === baseBodies && g.scene.children.length <= baseScene + 2 && !visible(hud), [g.world.bodies.length, baseBodies, g.scene.children.length, baseScene]);
check('… und das Spiel hat seine Einstellungen wieder', g.lodDist === baseLod && g.labelMax === undefined && g.corpseCap === undefined && g.corpseRest === undefined && B.kept === null, [g.lodDist, g.labelMax]);
tap('KeyJ', 2);
check('J tut außerhalb einer Schlacht nichts', B.order === 'attack' || !B.on);
check('Danach ist alles in Ordnung', sane() === '', sane());

// ---- one battle for another mode: begin({ size, enemyTypes, commander })
{
  play('skirmish'); step(5); for (const e of [...g.npcs]) g.removeNpc(e);
  fresh(0, 6); P.iframeT = 1e9;
  const wave0 = g.wave; let ended = [];
  const ret = B.begin({ size: { own: 4, foe: 5 }, enemyTypes: ['ronin', 'archer'], commander: 'daimyo', onEnd: (o, info) => ended.push([o, info.number]) });
  lined();
  check('Eine einzelne Schlacht in einem anderen Modus: mit den verlangten Leuten', ret === B && B.on && !B.ladder && g.mode === 'skirmish' && side(0).length === 3 && side(1).length === 5 && side(1).filter((k) => k.kind.key === 'ronin').length === 2
    && side(1).filter((k) => k.kind.key === 'archer').length === 2 && B.leader[1]?.kind.key === 'daimyo' && g.wave === wave0, [side(0).length, side(1).map((k) => k.kind.key)]);
  check('… der Spieler wird dafür nicht versetzt', Math.abs(P.core.position.z - 6) < 0.5);
  until('fight', 400); quiet();
  for (const k of side(1)) kill(k);
  until('won', 400);
  check('… ihr Ausgang ist abzulesen und wird einmal gemeldet', B.outcome === 'won' && ended.length === 1 && ended[0][0] === 'won' && ended[0][1] === 1, [B.outcome, ended]);
  step(400);
  check('… und es folgt keine weitere: keine Leiter', B.phase === 'won' && B.number === 1 && side(1).length === 0 && ended.length === 1 && !g.runOver, [B.phase, B.number]);
  ended = [];
  B.begin({ size: 3, commander: false, onEnd: (o) => ended.push(o) }); lined();
  check('Ohne Taishō, mit einer Zahl als Größe', side(1).length === 3 && !B.leader[1] && side(0).length >= 2, [side(0).length, side(1).length]);
  until('fight', 400); quiet();
  for (const k of side(0)) kill(k);
  P.iframeT = 0; P.inj.wound('torso', 9, 'cut', 0); step(260);
  check('… verloren wird sie auch ohne Leiter gemeldet', B.outcome === 'lost' && ended.join() === 'lost', [B.outcome, ended]);
  g.resetArena(); step(5);
  check('Ein Reset räumt sie ab', !B.on && B.flags.length === 0 && g.lodDist === baseLod);
  P.iframeT = 1e9;
}

// ---- budgets, so that the performance does not rot
{
  // an empty duel, measured in the same run: what the battle is compared with
  play('duel'); g.standoff.cancel(); step(30); for (const e of [...g.npcs]) g.removeNpc(e); fresh(0, 6);
  const view = (fn) => { const cam = g.updateCamera; g.updateCamera = () => { g.camera.position.set(0, 9, 17); g.camera.lookAt(0, 1, 0); }; const r = fn(); g.updateCamera = cam; return r; };
  const calls = () => { const info = g.renderer.info; info.autoReset = false; draw(); info.reset(); draw(); const c = info.render.calls; info.autoReset = true; return c; };
  const empty = view(calls);
  const time = (frames) => { const t = performance.now(); step(frames); return (performance.now() - t) / frames; };
  time(120); const duel = Math.min(time(300), time(300));
  const programs0 = g.renderer.info.programs.length;
  const cycle = (safe) => { play('battle'); P.iframeT = 1e9; lined(); B.judge = () => {}; if (safe) for (const k of g.npcs) k.inj.wound = () => ({ sev: 0, ev: [] }); until('fight', 400); step(200); };
  cycle(true);
  const alive = g.fighters.filter((k) => !k.dead).length;
  const full = view(calls), per = (full - empty) / (alive - 1);
  check('Zeichenaufrufe: 24 Kämpfer im Bild kosten höchstens 22 Aufrufe je Mann über dem leeren Hof, und unter 900 im Ganzen', alive === 24 && per <= 22 && full <= 900, [empty, full, +per.toFixed(1)]);
  const battle = Math.min(time(300), time(300));
  check('Rechenzeit: ein Bild mit voller Schlacht braucht höchstens zehnmal so lang wie eines im leeren Duell', battle <= duel * 10 && battle < 12, [+duel.toFixed(3), +battle.toFixed(3), +(battle / duel).toFixed(1)]);
  draw();
  check('In der Schlacht wird kein Shader mehr gebaut', g.renderer.info.programs.length === programs0, [programs0, g.renderer.info.programs.length]);
  // three battles one after the other: nothing piles up
  const mem = () => ({ bodies: g.world.bodies.length, scene: g.scene.children.length, geo: g.renderer.info.memory.geometries, tex: g.renderer.info.memory.textures, dom: document.querySelectorAll('body *:not(#callouts *):not(#labels *)').length, heap: performance.memory?.usedJSHeapSize || 0 });
  const round = () => { cycle(); for (const k of side(1).slice(0, 4)) kill(k); for (const k of side(0).slice(0, 3)) kill(k); step(240); draw(); play('duel'); g.standoff.cancel(); step(20); draw(); return mem(); };
  const a = round(); round(); const c = round();
  check('Drei Schlachten: Physik, Szene und Seite sind so groß wie nach der ersten', c.bodies === a.bodies && c.scene <= a.scene + 2 && c.dom <= a.dom, [a, c]);
  check('… nichts bleibt in der Grafikkarte', c.geo <= a.geo + 30 && c.tex <= a.tex + 12, [a.geo, c.geo, a.tex, c.tex]);
  check('… und der Speicher wächst nicht mit', !a.heap || c.heap - a.heap < 48e6, [a.heap, c.heap]);
}
delete B.judge;
check('Am Ende ist alles an seinem Platz', sane() === '' && g.world.bodies.length === baseBodies, [sane(), g.world.bodies.length, baseBodies]);
