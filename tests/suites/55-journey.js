// Rōnin-Reise (src/journey.js, src/journey-map.js): the road is the same for a seed and always leads through,
// every kind of place can be entered, won and left, wounds really stay, a run can never be stuck, the save
// survives leaving and refuses what is broken, and nothing is left behind. Nothing waits for luck: who falls
// and when is forced.
begin(); step(10);
const J = g.journey, KEY = 'vibesamurai.journey', BEST = 'vibesamurai.best.journey';
// (this suite walks the roads of fixed seals as they are without night camps and field battles; the real features
// come back in their own block further down)
const realStealth = g.stealth, realBattle = g.battle;
delete g.stealth; delete g.battle;
const { makeRoad, checkRoad, KINDS, seedText } = await import('/src/journey-map.js');
const { fit, cleanRun, JOURNEY_VERSION } = await import('/src/journey.js');
const { Injuries, ZONES } = await import('/src/injury.js');
const tick = () => new Promise((r) => setTimeout(r, 0));
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return 'kaputt'; } };
const best = () => { try { return JSON.parse(localStorage.getItem(BEST) || 'null'); } catch { return 'kaputt'; } };
const foes = () => g.npcs.filter((e) => e.team === 1 && !e.counted);
const quiet = () => { for (const e of g.npcs) if (!e.human) e.brain.update = () => {}; };
const killAll = () => { for (const e of g.npcs) if (e.team === 1 && !e.dead) e.inj.wound('torso', 9, 'cut', 0); };
/** Win the place being fought: whoever stands falls, wave after wave, then the breath runs out. */
const winNode = (max = 2400) => { for (let i = 0; i < max && (J.phase === 'fight' || J.phase === 'breath'); i += 15) { P.iframeT = 99; g.standoff.cancel(); killAll(); step(15); } };
/** Put the run in front of a place, the way a run stands there that walked to it, and enter it. */
const goto = (node) => {
  const R = J.road, t = J.trip, path = [];
  let n = node;
  for (let r = node.row - 1; r >= 0; r--) { n = R.rows[r].find((x) => x.next.includes(n.id)); path.unshift(n.id); }
  t.path = path; t.at = path.length ? path[path.length - 1] : -1; t.node = node.id; J.hold = false;
  g.resetArena(); step(3); g.standoff.cancel();
  return node;
};
const find = (kind) => J.road.nodes.find((n) => n.kind === kind);
/** A seed whose road has every one of these kinds of place. */
const seedWith = (kinds, opt = J.offers()) => { for (let s = 1; s < 6000; s++) { const R = makeRoad(s, opt); if (kinds.every((k) => R.nodes.some((n) => n.kind === k))) return s; } return 0; };
const GERMAN = /[äöüÄÖÜß]|\b(und|der|die|das|den|dem|nicht|mit|für|eine?|ist|im|zum|zur|auf|oder|wenn|dann|noch|hier|sich)\b/;
const german = (root) => {
  const out = [], it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) { const t = n.nodeValue.trim(); if (t && GERMAN.test(t)) out.push(t.slice(0, 60)); }
  return out;
};
const el = $('journey'), hud = $('journey-hud');
const optEls = () => [...el.querySelectorAll('.jr-opts button')];
play('duel'); g.standoff.cancel(); step(10);
const baseBodies = g.world.bodies.length, baseScene = g.scene.children.length, weather0 = g.weather.key;

// ---------------------------------------------------------------- the road, without the game
{
  let bad = '', same = true, rest = true;
  const kinds = new Set(), lens = new Set(), shapes = new Set();
  for (let s = 1; s <= 400; s++) {
    const opt = { shadow: s % 2 === 0, camp: s % 3 === 0, battle: s % 5 === 0, nemesis: s % 7 === 0 }, seed = Math.imul(s, 2654435761) >>> 0;
    const R = makeRoad(seed, opt), c = checkRoad(R);
    if (c && !bad) bad = `Siegel ${seed}: ${c}`;
    if (JSON.stringify(R) !== JSON.stringify(makeRoad(seed, opt))) same = false;
    for (const n of R.nodes) kinds.add(n.kind);
    lens.add(R.stages);
    shapes.add(R.nodes.map((n) => n.kind[0] + n.next.join('')).join(','));
    // every way from the start to the daimyō, walked: each passes a shrine or a smith, each ends at the daimyō
    const walk = (n, healed) => {
      healed ||= n.kind === 'shrine' || n.kind === 'smith';
      if (!n.next.length) { if (n.kind !== 'daimyo' || !healed) rest = false; return; }
      for (const id of n.next) walk(R.nodes[id], healed);
    };
    for (const n of R.rows[0]) walk(n, false);
  }
  check('Die Straße: dasselbe Siegel ergibt dieselbe Straße', same);
  check('… 400 Siegel: jede Straße hält, was sie verspricht (verbunden, höchstens drei Wege, Engstellen, Daimyō am Ende)', bad === '', bad);
  check('… jeder Weg vom Anfang bis zum Daimyō führt an einer Rast vorbei', rest);
  check('… alle elf Arten von Orten kommen vor, die Länge ist 10 bis 12 Etappen', kinds.size === 11 && [...lens].sort().join() === '10,11,12', [[...kinds], [...lens]]);
  check('… verschiedene Siegel ergeben verschiedene Straßen', shapes.size > 390, shapes.size);
  const none = makeRoad(77, {});
  check('… ohne die anderen Spielteile gibt es weder Schatten noch Lager, Schlacht oder Erzfeind', checkRoad(none) === '' && !none.nodes.some((n) => ['shadow', 'camp', 'battle', 'nemesis'].includes(n.kind)));
  check('… das Siegel wird sechsstellig gezeigt', seedText(12345) === '0009IX' && seedText(0xffffffff).length === 6, seedText(0xffffffff));
}

// ---------------------------------------------------------------- what is kept is always a fighter who can go on
{
  let seedR = 99, bad = '';
  const rnd = () => { seedR = (seedR * 1664525 + 1013904223) >>> 0; return seedR / 4294967296; };
  const inj = new Injuries(0);
  for (let i = 0; i < 400 && !bad; i++) {
    const cuts = [['uArmR'], ['fArmL'], ['uArmR', 'fArmL'], ['fArmR', 'uArmL'], [], [], []][Math.floor(rnd() * 7)];
    const s = fit({ p: ZONES.map(() => rnd() * 1.6 - 0.1), blood: rnd() * 1.2 - 0.1, cut: cuts.slice() });
    inj.reset(); inj.blood = s.blood;
    ZONES.forEach((z, k) => { inj.parts[z] = s.p[k]; });
    inj.checkDeath();
    const offR = s.cut.some((c) => c.endsWith('R')) || s.p[2] >= 1, offL = s.cut.some((c) => c.endsWith('L')) || s.p[3] >= 1;
    if (inj.cause || !inj.canStand || (offR && offL) || s.cut.length > 1 || s.p.some((v) => !(v >= 0 && v <= 1.3))) bad = JSON.stringify(s);
    if (cuts.length && !s.cut.length) bad = 'verlorener Arm vergessen: ' + JSON.stringify(s);
  }
  check('Was mitgenommen wird, kann immer stehen, lebt und hat einen Arm für die Waffe (400 zufällige Zustände)', bad === '', bad);
  const one = fit({ p: [0, 0, 0.2, 1.3, 0, 0], blood: 1, cut: ['uArmL'] });
  check('… ein verlorener Arm bleibt dabei verloren', one.cut[0] === 'uArmL' && one.p[3] === 1.3 && one.p[2] === 0.2, one);
}

// ---------------------------------------------------------------- the mode
const card = document.querySelector('#mode-cards [data-mode="journey"]');
check('Die Reise hat eine Karte im Hauptmenü, als erste', !!card && document.querySelector('#mode-cards .mode-card') === card && card.textContent.includes('Rōnin-Reise'));
g.front.refresh();
check('… die noch von keiner Reise weiß', card.querySelector('.rec').textContent === 'Noch keine Reise', card.querySelector('.rec').textContent);
check('Der Modus zählt als Lauf, mit Erzfeinden nur auf Abruf, zu zweit spielbar', g.modes.journey.run === true && g.modes.journey.nemesis === 'manual' && g.modes.journey.coop === true);
play('journey'); step(5);
J.start(12345); step(5);
check('Eine neue Reise beginnt auf der Straße: nichts im Hof, die Tafel ist offen', g.mode === 'journey' && J.phase === 'road' && J.panel === 'road' && visible(el) && foes().length === 0 && J.trip.at === -1, [J.phase, J.panel, foes().length]);
check('… mit dem Siegel, dem Akt und zwei oder drei Wegen zur Wahl', el.querySelector('.seed').textContent.includes('0009IX') && el.querySelector('.sub').textContent.includes('Akt I · Das Grenzland · Etappe 1/10') && optEls().length === J.opts.length && J.opts.length >= 2 && J.opts.length <= 3, el.querySelector('.jr-head').textContent);
check('… die Karte zeigt jeden Ort und markiert die Wege zur Wahl', el.querySelectorAll('svg .node').length === J.road.nodes.length && el.querySelectorAll('svg .node.pick').length === J.opts.length && el.querySelectorAll('svg .way.open').length === J.opts.length);
check('… im HUD steht die schmale Zeile', hud.textContent === ' · Akt I · Etappe 1/10 · 0 Mon', hud.textContent);
check('… gespeichert ist noch nichts (erst, wenn ein Ort betreten wird)', stored() === null);
{
  const z0 = P.core.position.z;
  K.add('KeyW'); step(40); K.clear();
  check('Solange die Tafel offen ist, steht der Hof still', g.timeScale < 0.1 && Math.abs(P.core.position.z - z0) < 0.05, [g.timeScale, P.core.position.z - z0]);
  const w0 = P.weapon.def.key;
  tap('Digit3', 3); tap('Digit9', 3);
  check('… Ziffern ohne Weg dahinter tun nichts (und wechseln die Waffe nicht)', P.weapon.def.key === w0 && J.panel === 'road', [P.weapon.def.key, J.panel]);
  g.input.locked = false; step(3);
  check('… in der Pause macht die Tafel der Pause Platz', !visible(el) && J.panel === 'road');
  g.input.locked = true; step(3);
}

// ---- a duel: entered, won, left
const first = J.opts.findIndex((o) => o.node.kind === 'duel');
const duelNode = J.opts[first].node, honor0 = g.progress.honor;
g.settings.set('standoff', true);
tap('Digit' + (first + 1), 4);
check('Duell: die Wahl führt in den Kampf – ein Gegner, die Tafel ist zu', J.phase === 'fight' && J.panel === null && !visible(el) && foes().length === 1 && J.cur === duelNode, [J.phase, foes().length]);
check('… der Ort ist als begonnen gespeichert', stored()?.node === duelNode.id && stored().at === -1 && stored().v === JOURNEY_VERSION, stored());
check('… die Zeit läuft wieder, das Duell beginnt mit dem Ziehen', (step(20), g.timeScale > 0.5) && g.standoff.active, [g.timeScale, g.standoff.active]);
g.standoff.cancel(); quiet();
// ---- wounds stay
P.inj.wound('armL', 0.75, 'cut', 0); P.inj.wound('legR', 0.5, 'cut', 0);
const armL = P.inj.parts.armL, legR = P.inj.parts.legR;
step(60);
P.inj.blood = 0.7;
const bloodLost = P.inj.blood;
killAll(); step(8);
check('Fällt der letzte Gegner, hört die Blutung auf (ein Atemzug vor der Straße)', J.phase === 'breath' && P.inj.bleeding === 0 && bloodLost < 1, [J.phase, P.inj.bleeding, bloodLost]);
winNode();
check('Duell: gewonnen geht es zurück auf die Straße, eine Etappe weiter', J.phase === 'road' && J.trip.at === duelNode.id && J.trip.node === -1 && J.trip.path.join() === String(duelNode.id) && J.stage === 2, [J.phase, J.trip.at, J.stage]);
check('… es gab Mon und Ehre', J.trip.mon >= 8 && g.progress.honor > honor0 + 15 && hud.textContent.includes(`${J.trip.mon} Mon`), [J.trip.mon, g.progress.honor - honor0, hud.textContent]);
check('… und der Stand ist gespeichert', stored()?.at === duelNode.id && stored().node === -1 && stored().mon === J.trip.mon && stored().kills === 1, stored());
check('Wunden bleiben: Arm und Bein sind auf der Straße noch verletzt, das Blut kommt nur ein wenig zurück', Math.abs(P.inj.parts.armL - armL) < 1e-6 && Math.abs(P.inj.parts.legR - legR) < 1e-6 && Math.abs(P.inj.blood - (bloodLost + 0.1)) < 0.01 && P.inj.bleeding === 0,
  [P.inj.parts.armL, armL, P.inj.blood, bloodLost]);
check('… die Tafel sagt, wie es um ihn steht', el.querySelector('.jr-state .bad')?.textContent.includes('Linker Arm'), el.querySelector('.jr-state').textContent);
check('… der gegangene Weg ist auf der Karte eingezeichnet', el.querySelectorAll('svg .node.here').length === 1 && el.querySelectorAll('svg .node.gone').length === J.road.rows[0].length - 1);
check('Die Besiegten und die Zeit der Reise zählen weiter', g.kills === 1 && J.trip.kills === 1 && J.trip.time > 0, [g.kills, J.trip.time]);

// ---- skirmish: waves
goto(find('skirmish'));
check('Wunden bleiben: auch im nächsten Kampf', J.phase === 'fight' && Math.abs(P.inj.parts.armL - armL) < 1e-6 && Math.abs(P.inj.parts.legR - legR) < 1e-6, [J.phase, P.inj.parts.armL]);
{
  const node = J.cur, n1 = foes().length;
  let waves = 1;
  quiet(); P.iframeT = 99;
  for (let i = 0; i < 12 && J.phase === 'fight'; i++) {
    killAll();
    for (let k = 0; k < 60 && foes().length; k++) step(1);
    step(2);
    if (J.phase !== 'fight') break;
    for (let k = 0; k < 400 && J.phase === 'fight' && !foes().length; k += 10) step(10);
    if (foes().length) { waves++; quiet(); }
  }
  check('Wegelagerer: mehrere Wellen, die nächste kommt erst, wenn die letzte liegt', n1 >= 2 && waves === (node.act ? 3 : 2), [n1, waves]);
  winNode();
  check('… danach ist der Ort gewonnen', J.phase === 'road' && J.trip.at === node.id, [J.phase, J.trip.at]);
}

// ---- ambush: surrounded
{
  const node = goto(find('ambush'));
  const pp = P.getPos(), angs = foes().map((e) => { const q = e.getPos(); return Math.atan2(q.x - pp.x, q.z - pp.z); }).sort((a, b) => a - b);
  let gap = 0;
  for (let i = 0; i < angs.length; i++) gap = Math.max(gap, i ? angs[i] - angs[i - 1] : angs[0] + Math.PI * 2 - angs[angs.length - 1]);
  check('Hinterhalt: der Spieler ist umstellt (Gegner auf allen Seiten, keiner direkt an ihm)', foes().length === 3 + node.act && gap < Math.PI * 1.25 && foes().every((e) => e.getPos().distanceTo(pp) > 3), [foes().length, gap]);
  check('… jeder steht, wo man stehen kann', foes().every((e) => { const q = e.getPos(); return g.arena.inside(q.x, q.z) && g.arena.solidAt(q.x, q.z); }) && sane() === '', sane());
  // ---- a reset in the middle begins the place again as it was entered
  const before = { kills: g.kills, armL: P.inj.parts.armL, mon: J.trip.mon, heals: ctl.heals };
  quiet(); foes()[0].inj.wound('torso', 9, 'cut', 0); P.inj.wound('torso', 0.4, 'cut', 0); ctl.heals = 0; step(30);
  check('Mitten im Kampf: das Mon der Gefallenen ist noch nicht sicher', g.kills === before.kills + 1 && J.trip.mon === before.mon && J.loot > 0 && hud.textContent.includes(`${before.mon + J.loot} Mon`), [g.kills, J.loot, hud.textContent]);
  tap('Backspace', 5); g.standoff.cancel();
  check('Reset mitten im Ort: derselbe Ort beginnt neu, wie er betreten wurde', J.phase === 'fight' && J.cur === node && foes().length === 3 + node.act && g.kills === before.kills && P.inj.parts.torso === 0 && Math.abs(P.inj.parts.armL - before.armL) < 1e-6 && ctl.heals === before.heals && J.loot === 0 && J.trip.mon === before.mon,
    [J.phase, foes().length, g.kills, P.inj.parts.torso, ctl.heals, J.loot]);
  winNode();
  check('… und lässt sich gewinnen', J.phase === 'road' && J.trip.at === node.id);
}

// ---------------------------------------------------------------- places without a fight
// ---- shrine: rest
{
  const node = goto(find('shrine'));
  check('Schrein: kein Kampf, eine Tafel mit drei Möglichkeiten, der Hof steht still', J.phase === 'visit' && J.panel === 'visit' && foes().length === 0 && optEls().length === 3 && (step(10), g.timeScale < 0.1), [J.phase, optEls().length]);
  J.trip.mon = 0; J.openVisit();
  check('… ohne Mon ist die Opfergabe nicht zu haben', optEls()[2].classList.contains('no') && !optEls()[0].classList.contains('no'));
  const a0 = P.inj.parts.armL, l0 = P.inj.parts.legR;
  ctl.heals = 1; ctl.smokes = 0;
  tap('Digit1', 4);
  check('Schrein, Rasten: die Wunden heilen zum Teil, Verbände und Rauch sind aufgefüllt', Math.abs(P.inj.parts.armL - Math.max(0, a0 - 0.45)) < 1e-6 && Math.abs(P.inj.parts.legR - Math.max(0, l0 - 0.45)) < 1e-6 && P.inj.parts.armL > 0 && ctl.heals === ctl.maxHeals && ctl.smokes === 2,
    [a0, P.inj.parts.armL, ctl.heals, ctl.smokes]);
  check('… und es geht weiter: der Schrein liegt hinter ihm, gespeichert', J.phase === 'road' && J.trip.at === node.id && stored().at === node.id && Math.abs(stored().inj.p[3] - P.inj.parts.armL) < 1e-6, [J.phase, stored()?.inj]);
  // ---- shrine: pray instead
  P.inj.parts.torso = 0.5;
  J.trip.inj.p[1] = 0.5;
  goto(node);
  tap('Digit2', 3);
  check('Schrein, Beten: die Taste, die betet, wählt nicht auch schon', g.perks.choosing && g.perks.taken.length === 0);
  check('Schrein, Beten: drei Verbesserungen stehen zur Wahl, der Hof steht weiter still', J.phase === 'perk' && g.perks.choosing && J.panel === null && (step(10), g.timeScale < 0.1), [J.phase, g.perks.choosing]);
  const name = g.perks.options[1].name;
  tap('Digit2', 4);
  check('… die gewählte gehört zur Reise, die Wunden sind geblieben', J.trip.perks.join() === name && g.perks.taken.join() === name && P.inj.parts.torso === 0.5 && J.phase === 'road' && stored().perks.join() === name, [J.trip.perks, P.inj.parts.torso, J.phase]);
  // ---- shrine: the offering buys both
  J.trip.mon = 100; P.inj.parts.torso = 0.5; J.trip.inj.p[1] = 0.5; J.trip.perks = [];
  goto(node);
  check('Schrein, Opfergabe: mit Mon zu haben', !optEls()[2].classList.contains('no') && optEls()[2].textContent.includes('Mon'));
  tap('Digit3', 3);
  check('… kostet Mon, heilt und lässt beten', J.trip.mon < 100 && Math.abs(P.inj.parts.torso - 0.05) < 1e-6 && J.phase === 'perk' && g.perks.choosing, [J.trip.mon, P.inj.parts.torso, J.phase]);
  tap('Digit1', 4);
  check('… danach geht es weiter', J.phase === 'road' && J.trip.perks.length === 1 && J.trip.at === node.id);
}

// ---- the upgrade outlives the next reset of the yard
{
  goto(find('duel'));
  check('Verbesserungen der Reise überstehen den Weg zum nächsten Ort', g.perks.taken.length === 1 && g.perks.picked.length === 1 && g.perks.taken[0] === J.trip.perks[0], g.perks.taken);
  winNode();
}

// ---- smith
{
  const node = find('smith');
  J.trip.mon = 0; J.trip.heals = 1; J.trip.smokes = 0;
  goto(node);
  check('Schmied: fünf Waren (ohne geschmiedete Klinge), ohne Mon ist keine zu haben', J.panel === 'visit' && optEls().length === 5 && optEls().every((b) => b.classList.contains('no')), optEls().map((b) => b.className));
  for (let i = 1; i <= 5; i++) tap('Digit' + i, 2);
  check('… und Tasten kaufen dann auch nichts', ctl.heals === 1 && ctl.smokes === 0 && J.trip.mon === 0 && !J.trip.sharp && !J.trip.kunai && J.panel === 'visit');
  J.trip.mon = 300; J.trip.inj.p[4] = 0.8; J.trip.inj.p[3] = 0.4;
  goto(node);
  const k0 = g.perk.kunai;
  tap('Digit1', 2);
  check('Schmied: ein Verband kostet Mon und steckt im Beutel', ctl.heals === 2 && J.trip.mon < 300 && J.trip.heals === 2 && hud.textContent.includes(`${J.trip.mon} Mon`), [ctl.heals, J.trip.mon]);
  for (let i = 0; i < 6; i++) tap('Digit1', 2);
  const afterHeals = J.trip.mon;
  check('… mehr als Platz ist, verkauft er nicht', ctl.heals === ctl.maxHeals && optEls()[0].classList.contains('no'), ctl.heals);
  tap('Digit2', 2); tap('Digit2', 2); tap('Digit2', 2);
  check('Schmied: Rauchbomben bis zwei', ctl.smokes === 2 && J.trip.mon < afterHeals);
  const worst = Math.max(...ZONES.map((z) => P.inj.parts[z]));
  tap('Digit3', 2);
  check('Schmied, Wundarzt: die schwerste Wunde wird versorgt, die anderen nicht', worst === 0.8 && Math.abs(P.inj.parts.legR - 0.2) < 1e-6 && P.inj.parts.armL === 0.4, [worst, P.inj.parts.legR, P.inj.parts.armL]);
  tap('Digit4', 2); tap('Digit5', 2);
  const dummyFoe = { isPlayer: false };
  check('Schmied, Schliff: die Klinge schneidet im nächsten Kampf tiefer', J.trip.sharp === 1 && Math.abs(J.damage(1, dummyFoe, P) - 1.2) < 1e-9 && J.damage(1, P, dummyFoe) === 1 && optEls()[3].classList.contains('no'));
  check('Schmied, Kunai-Bündel: zwei Kunai mehr pro Wurf', J.trip.kunai === 1 && g.perk.kunai === k0 + 2, [g.perk.kunai, k0]);
  const mon = J.trip.mon, heals = ctl.heals;
  tap('Backspace', 5);
  check('Schmied: ein Reset nimmt Gekauftes nicht zurück und gibt kein Mon zurück', J.panel === 'visit' && J.trip.mon === mon && ctl.heals === heals && ctl.smokes === 2 && J.trip.sharp === 1 && g.perk.kunai === k0 + 2 && Math.abs(P.inj.parts.legR - (worst - 0.6)) < 1e-6, [J.trip.mon, ctl.heals, g.perk.kunai]);
  // a forged blade can be re-tempered
  const spec0 = g.forge.spec;
  g.forge.spec = { ...g.forge.draft };
  J.openVisit();
  check('Schmied: wer eine geschmiedete Klinge hat, kann sie neu härten lassen', optEls().length === 6 && optEls()[5].textContent.includes('Neu härten'));
  tap('Digit6', 2);
  check('… das wirkt nur mit dieser Klinge in der Hand', J.trip.temper === 1 && Math.abs(J.damage(1, dummyFoe, P) - 1.2) < 1e-9 && Math.abs(J.damage(1, dummyFoe, { isPlayer: true, weapon: { def: { key: 'forged' } } }) - 1.2 * 1.15) < 1e-9);
  g.forge.spec = spec0;
  tap('Enter', 4);
  check('Schmied: Enter zieht weiter', J.phase === 'road' && J.trip.at === node.id && stored().sharp === 1 && stored().kunai === 1 && stored().mon === J.trip.mon, [J.phase, stored()]);
  goto(find('duel')); winNode();
  check('Der Schliff hält einen Kampf, das Kunai-Bündel die ganze Reise', J.trip.sharp === 0 && J.trip.kunai === 1 && g.perk.kunai === k0 + 2 && J.damage(1, dummyFoe, { isPlayer: true, weapon: { def: { key: 'forged' } } }) === 1.15, [J.trip.sharp, g.perk.kunai]);
}

// ---- dōjō
{
  let seed = seedWith(['dojo']);
  J.start(seed); step(3);
  const node = goto(find('dojo'));
  check('Dōjō: der Meister bietet eine Lehre und eine Schule an', J.panel === 'visit' && optEls().length === 2 && optEls()[1].textContent.includes('Schule: '), optEls().map((b) => b.textContent));
  tap('Digit1', 3);
  check('Dōjō, Lehre: das Angebot der Verbesserungen', J.phase === 'perk' && g.perks.choosing);
  tap('Digit3', 4);
  check('… gewählt, weiter', J.phase === 'road' && J.trip.perks.length === 1 && J.trip.at === node.id);
  goto(node);
  const school = J.lesson();
  tap('Digit2', 4);
  check('Dōjō, Schule: für den Rest der Reise kämpft er in ihr', !!school && P.school === school.key && J.trip.school === school.key && J.phase === 'road' && g.schools.active === 'itto', [school?.key, P.school]);
  goto(find('duel'));
  check('… auch am nächsten Ort', P.school === school.key && stored().school === school.key);
  play('duel'); g.standoff.cancel(); step(5);
  check('… und nach der Reise wieder in seiner eigenen', P.school === null && g.schools.active === 'itto', P.school);
  play('journey'); step(5);
  check('… bis er die Reise fortsetzt', J.panel === 'road' && J.trip.at === node.id && P.school === school.key, [J.trip.at, P.school]);
}

// ---------------------------------------------------------------- shadow, nemesis, daimyō
{
  const seed = seedWith(['shadow']);
  J.start(seed); step(3);
  const node = goto(find('shadow'));
  const e = foes()[0];
  check('Schatten: ein Schatten steht im Hof (aus dem Schatten-Duell)', J.phase === 'fight' && foes().length === 1 && !!e.shadow && g.shadow.out.includes(e), [J.phase, foes().length]);
  winNode();
  check('… besiegt geht es weiter', J.phase === 'road' && J.trip.at === node.id);
}
{
  const N = g.nemesis;
  check('Ohne Erzfeind führt keine Straße an einem vorbei', !J.offers().nemesis && !J.road.nodes.some((n) => n.kind === 'nemesis'));
  N.data.alive.push({ id: 7, name: 'Kagetora', epi: 'scar', type: 'ronin', weapon: 'katana', style: 0, level: 2, kills: 2, met: 1, born: 0, seen: 0, marks: ['head'], know: null });
  J.start(4242); step(3);
  const node = find('nemesis');
  check('Mit einem Erzfeind versperrt er genau einmal den Weg, an einer Engstelle', J.offers().nemesis && !!node && J.road.rows[node.row].length === 1 && J.road.nodes.filter((n) => n.kind === 'nemesis').length === 1 && el.querySelectorAll('svg .node.k-nemesis').length === 1);
  // one place before him: the road names him
  const prev = J.road.rows[node.row - 1][0];
  goto(prev);
  if (KINDS[prev.kind].fight) winNode(); else tap('Enter', 4);
  check('… die Straße kündigt ihn mit Namen an', J.panel === 'road' && J.opts.length === 1 && optEls()[0].textContent.includes('Erzfeind: Kagetora'), optEls().map((b) => b.textContent));
  const honor = g.progress.honor;
  tap('Digit1', 5); g.standoff.cancel();
  const e = foes()[0];
  check('Erzfeind: er steht selbst im Hof, das Banner sagt es', J.phase === 'fight' && foes().length === 1 && e.nemesis?.name === 'Kagetora' && $('nem-banner').classList.contains('show') && $('nem-banner').textContent.includes('versperrt den Weg'), $('nem-banner').textContent);
  winNode();
  check('… besiegt ist er besiegt (Liste der Besiegten, Ehre), und es geht weiter', N.list.length === 0 && N.defeated[0]?.name === 'Kagetora' && g.progress.honor > honor + 100 && J.phase === 'road' && J.trip.at === node.id, [N.list.length, g.progress.honor - honor, J.phase]);
  // he was beaten elsewhere before the run reached him: a gatekeeper stands there instead
  N.data.alive.push({ id: 8, name: 'Hanzō', epi: 'clean', type: 'samurai', weapon: 'katana', style: 0, level: 1, kills: 1, met: 0, born: 0, seen: 0, marks: [], know: null });
  J.start(4242); step(3);
  N.data.alive.length = 0;
  goto(find('nemesis'));
  check('Erzfeind: ist er inzwischen anderswo gefallen, hält ein Torwächter den Pass', J.phase === 'fight' && foes().length === 1 && !foes()[0].nemesis);
  winNode();
  check('… und der Weg geht weiter', J.phase === 'road');
  N.wipe();
}
{
  J.start(555); step(3);
  const node = goto(find('daimyo'));
  quiet();
  const boss = J.boss;
  check('Daimyō: der Herr der Provinz mit zwei Wachen, am Ende der Straße', J.phase === 'fight' && foes().length === 3 && boss?.kind.key === 'daimyo' && boss.boss === true && boss.name.startsWith('Daimyō ') && J.bossPhase === 1 && node.row === J.road.stages - 1, [foes().length, boss?.name]);
  check('… es ist Nacht im dritten Akt', g.weather.key === 'night', g.weather.key);
  step(60);
  check('… unverletzt und mit Wachen bleibt es bei der ersten Phase', J.bossPhase === 1 && foes().length === 3);
  const post = boss.postureMax;
  boss.inj.wound('armL', 0.7, 'cut', 0); step(3); quiet();
  check('Daimyō: verwundet ruft er die Garde – zweite Phase, zwei mehr, er fasst sich', J.bossPhase === 2 && foes().length === 5 && boss.postureMax > post && boss.inj.parts.armL < 0.5 && !boss.dead, [J.bossPhase, foes().length, boss.inj.parts.armL]);
  const honor = g.progress.honor;
  winNode();
  check('Daimyō gefallen: die Reise ist vollendet, die Tafel sagt es', J.trip.done && J.phase === 'end' && J.panel === 'end' && el.querySelector('.jr-head b').textContent === 'Die Provinz ist frei' && foes().length === 0, [J.phase, J.panel]);
  check('… der Spielstand der Reise ist weg, die Bestleistung steht', stored() === null && best()?.done === true && best().stage === J.road.stages && best().fast >= 0, best());
  check('… es gab die große Ehre und den Erfolg', g.progress.honor >= honor + 400 + 300 && g.ach.done.has('journey'), g.progress.honor - honor);
  g.front.refresh();
  check('… und die Karte im Hauptmenü zeigt es', card.querySelector('.rec').textContent.startsWith('Vollendet · schnellste Reise '), card.querySelector('.rec').textContent);
  const seed = J.trip.seed;
  tap('Enter', 5);
  check('Enter beginnt eine neue Reise: anderes Siegel, wieder am Anfang, unverletzt', !J.trip.done && J.trip.seed !== seed && J.trip.at === -1 && J.phase === 'road' && P.inj.parts.armL === 0 && J.trip.mon === 0, [J.trip.seed, J.phase]);
  // the guards falling calls the rest as well
  J.start(555); step(3);
  goto(find('daimyo')); quiet();
  for (const k of J.guards) k.inj.wound('torso', 9, 'cut', 0);
  step(5);
  check('Daimyō: fallen die Wachen, kommt die Garde ebenso', J.bossPhase === 2 && foes().length === 3, [J.bossPhase, foes().length]);
  // … and cut down before he could call, nobody comes
  J.start(555); step(3);
  goto(find('daimyo')); quiet();
  J.boss.inj.wound('torso', 9, 'cut', 0); step(5);
  check('Daimyō: fällt er, bevor er rufen kann, kommt niemand mehr', J.bossPhase === 3 && foes().length === 2, [J.bossPhase, foes().length]);
}

// ---------------------------------------------------------------- a lost arm
{
  J.start(12345); step(3);
  tap('Digit1', 4); g.standoff.cancel(); quiet();
  P.sever('fArmL', V(1, 0, 0).clone(), 4); P.inj.amputate('armL');
  step(30);
  winNode();
  check('Ein verlorener Arm bleibt verloren: auf der Straße fehlt er noch', J.phase === 'road' && P.severed.has('fArmL') && !P.parts.fArmL.visible && P.inj.parts.armL === 1.3 && J.trip.inj.cut.join() === 'fArmL' && stored().inj.cut.join() === 'fArmL' && !P.armless, [[...P.severed], P.inj.parts.armL, J.trip.inj.cut]);
  goto(find('shrine') || find('smith'));
  if (J.cur.kind === 'shrine') tap('Digit1', 4); else { J.trip.mon = 99; J.openVisit(); tap('Digit3', 3); tap('Enter', 3); }
  check('… kein Schrein und kein Wundarzt bringt ihn zurück', P.severed.has('fArmL') && P.inj.parts.armL === 1.3 && J.trip.inj.cut.join() === 'fArmL', [P.inj.parts.armL]);
  goto(find('ambush') || find('duel')); quiet();
  check('… und im nächsten Kampf kämpft er einarmig weiter', J.phase === 'fight' && P.severed.has('fArmL') && P.state === 'active' && P.weapon.attached && !P.armless);
  // the sword arm goes too: no arm left
  const cause0 = P.inj.cause;
  P.sever('fArmR', V(1, 0, 0).clone(), 4); P.inj.amputate('armR'); P.inj.bleeding = 0; P.iframeT = 99;
  step(60);
  check('Ohne Arme: noch läuft der Kampf', P.armless && !P.dead && !cause0 && !g.runOver && J.phase === 'fight', [P.armless, P.dead, g.runOver]);
  for (let i = 0; i < 500 && !g.runOver; i += 10) { P.iframeT = 99; P.inj.bleeding = 0; step(10); }
  check('… aber nach wenigen Sekunden ist die Reise vorbei – kein Lauf bleibt wehrlos stecken', g.runOver && P.dead && stored() === null && g.runResult.includes('Etappe'), [g.runOver, P.dead, g.runResult]);
  step(420);
  check('Danach beginnt eine neue Reise, mit beiden Armen', !g.runOver && J.phase === 'road' && J.trip.at === -1 && P.severed.size === 0 && P.parts.fArmL.visible && P.parts.fArmR.visible && P.inj.parts.armL === 0 && !P.dead, [J.phase, [...P.severed]]);
}

// ---- arms ruined but not cut off also count; a bandage in time saves the run
{
  J.start(12345); step(3);
  tap('Digit1', 4); g.standoff.cancel(); quiet();
  P.inj.parts.armR = 1.1; P.inj.parts.armL = 1.05; P.iframeT = 99;
  step(120);
  check('Beide Arme unbrauchbar: die Frist läuft', P.armless && J.armT > 1 && !g.runOver, J.armT);
  ctl.heals = 1; g.playerHeal(); step(30);
  check('… ein Verband rechtzeitig, und es geht weiter', !P.armless && J.armT === 0 && !g.runOver && J.phase === 'fight');
  // ---- legs that no longer carry him at the moment of winning: patched up, never stuck
  P.inj.parts.legR = 0.97; P.inj.parts.legL = 0.9; P.inj.blood = 0.3; P.inj.bleeding = 2;
  J.mend();
  check('Sieg auf kaputten Beinen: so weit versorgt, dass er weitergehen kann', P.inj.canStand && P.inj.bleeding === 0 && P.inj.blood >= 0.45 && P.inj.parts.legR > 0.3, [P.inj.parts.legR, P.inj.parts.legL, P.inj.blood]);
  // ---- a leg cut off ends it, as everywhere
  P.sever('shinR', V(1, 0, 0).clone(), 4); P.inj.amputate('legR');
  step(200);
  check('Ein Bein verloren: der Lauf ist vorbei (wer nicht stehen kann, ist gefallen)', g.runOver && stored() === null, [g.runOver, P.state]);
  step(420);
  check('… und die nächste Reise beginnt heil', !g.runOver && J.phase === 'road' && P.inj.canStand && !P.inj.legLost && P.parts.shinR.visible);
}

// ---------------------------------------------------------------- death ends the run
{
  localStorage.removeItem(BEST);
  J.start(12345); step(3);
  tap('Digit1', 4); g.standoff.cancel(); winNode();
  tap('Digit1', 4); g.standoff.cancel(); quiet();
  if (J.phase === 'visit') { tap('Enter', 3); tap('Digit1', 4); g.standoff.cancel(); quiet(); }
  const stage = J.stage;
  foes()[0]?.inj.wound('torso', 9, 'cut', 0); step(10);
  P.inj.wound('torso', 9, 'cut', 0); step(90);
  check('Tod beendet die Reise: die Zeile nennt Akt, Etappe, Besiegte und Zeit', g.runOver && /^Akt I · Etappe \d+\/10 · \d+ besiegt · \d+:\d\d/.test(g.runResult) && $('death-sub').textContent.includes('Etappe'), g.runResult);
  check('… der Spielstand ist weg, die weiteste Etappe gemerkt', stored() === null && best()?.done === false && best().stage === stage && stage >= 2 && best().stages === 10, [best(), stage]);
  g.front.refresh();
  check('… die Karte zeigt sie', /^Weiteste Etappe \d+\/10$/.test(card.querySelector('.rec').textContent), card.querySelector('.rec').textContent);
  step(420);
  check('… und nach dem Neustart beginnt eine neue Reise', !g.runOver && J.phase === 'road' && J.trip.at === -1 && J.trip.mon === 0 && !P.dead, [J.phase]);
}

// ---------------------------------------------------------------- leaving and coming back
{
  J.start(12345); step(3);
  tap('Digit1', 4); g.standoff.cancel(); quiet();
  P.inj.wound('armR', 0.5, 'cut', 0); step(20);
  winNode();
  const at = J.trip.at, mon = J.trip.mon, armR = P.inj.parts.armR, seed = J.trip.seed;
  check('Zwischen zwei Orten: Stand gespeichert', stored()?.at === at && stored().node === -1 && armR > 0.3);
  play('duel'); g.standoff.cancel(); step(5);
  check('Die Reise verlassen: Tafel zu, Zeile leer, der Spieler ist heil, der Stand bleibt', !visible(el) && !document.body.classList.contains('jr-open') && hud.textContent === '' && J.trip === null && J.phase === 'off' && P.inj.parts.armR === 0 && stored()?.at === at, [hud.textContent, P.inj.parts.armR]);
  g.front.refresh();
  check('… die Karte bietet an, sie fortzusetzen', card.querySelector('.rec').textContent.startsWith('Reise fortsetzen · Etappe 2/10'), card.querySelector('.rec').textContent);
  play('journey'); step(5);
  check('Reise fortsetzen: derselbe Ort auf derselben Straße, dieselben Wunden, dasselbe Mon', J.trip.seed === seed && J.trip.at === at && J.trip.mon === mon && Math.abs(P.inj.parts.armR - armR) < 1e-6 && J.panel === 'road' && J.opts.length >= 1, [J.trip.at, P.inj.parts.armR]);
  // ---- leaving in the middle of a place
  tap('Digit' + (1 + J.opts.findIndex((o) => KINDS[o.node.kind].fight)), 4); g.standoff.cancel(); quiet();
  const node = J.cur;
  P.inj.wound('legL', 0.6, 'cut', 0); foes()[0].inj.wound('torso', 9, 'cut', 0); step(20);
  check('Mitten im Ort: der Spieler ist neu verwundet', KINDS[node.kind].fight && P.inj.parts.legL > 0.5);
  play('duel'); g.standoff.cancel(); step(5);
  check('Mitten im Ort verlassen: der Stand ist der vom Betreten', stored()?.node === node.id && stored().at === at && stored().inj.p[5] === 0, stored());
  play('journey'); step(5);
  check('… fortsetzen zeigt die Straße mit genau diesem Ort zur Wahl', J.hold && J.panel === 'road' && J.opts.length === 1 && J.opts[0].node.id === node.id && el.querySelector('.jr-head b').textContent === 'Reise fortsetzen' && foes().length === 0 && P.inj.parts.legL === 0, [J.opts.length, P.inj.parts.legL]);
  tap('Enter', 4); g.standoff.cancel();
  check('… Enter (oder 1) führt hinein, mit den Wunden vom Betreten', J.phase === 'fight' && J.cur?.id === node.id && !J.hold && P.inj.parts.legL === 0 && Math.abs(P.inj.parts.armR - armR) < 1e-6, J.phase);
  // ---- weather: the acts have their own, the player's comes back
  check('Die Reise hat ihr eigenes Wetter', g.weather.key === 'dusk', g.weather.key);
  play('duel'); g.standoff.cancel(); step(5);
  check('… danach ist das Wetter wieder das des Spielers', g.weather.key === weather0, g.weather.key);
}
{
  // the weather the player had chosen before the journey
  g.weather.set('snow');
  play('journey'); step(5);
  const w = g.weather.key;
  play('duel'); g.standoff.cancel(); step(5);
  check('Wetter: Schnee vor der Reise ist Schnee nach der Reise', w === 'dusk' && g.weather.key === 'snow', [w, g.weather.key]);
  g.weather.set(weather0);
}

// ---- giving up
{
  play('journey'); step(5);
  const seed = J.trip.seed;
  tap('Digit0', 3);
  check('0 auf der Straße fragt erst nach', J.trip.seed === seed && el.querySelector('.jr-foot').textContent.includes('wirklich aufgeben') && stored() !== null);
  tap('Digit0', 5);
  check('… zweimal 0 gibt die Reise auf: eine neue beginnt, der alte Stand ist weg', J.trip.seed !== seed && J.trip.at === -1 && stored() === null && J.panel === 'road', [J.trip.seed, stored()]);
  tap('Digit0', 3);
  for (let i = 0; i < 300; i++) step(1);
  check('… wer nicht bestätigt, bleibt auf seiner Reise', J.sureT <= 0 && !el.querySelector('.jr-foot').textContent.includes('wirklich'));
}

// ---------------------------------------------------------------- broken saves
{
  play('duel'); g.standoff.cancel(); step(3);
  J.fresh(12345);
  const R = J.road, a = R.rows[0][0], b = R.nodes[a.next[0]];
  const good = () => ({ v: JOURNEY_VERSION, seed: 12345, opt: 0, at: a.id, node: b.id, path: [a.id], mon: 12, kills: 3, time: 40, heals: 2, smokes: 1, perks: ['Wucht'], weapon: 'katana', school: null, sharp: 0, kunai: 1, temper: 0, inj: { p: [0, 0.2, 0, 0.5, 0, 0], blood: 0.8, cut: [] } });
  J.trip = null; J.road = null;
  const vary = (fn) => { const s = good(); fn(s); return cleanRun(s); };
  check('Ein guter Spielstand wird gelesen', (() => { const r = cleanRun(good()); return !!r && r.at === a.id && r.node === b.id && r.mon === 12 && r.perks[0] === 'Wucht' && r.inj.p[3] === 0.5; })());
  const broken = {
    'andere Version': (s) => { s.v = JOURNEY_VERSION + 1; }, 'keine Version': (s) => { delete s.v; }, 'Siegel keine Zahl': (s) => { s.seed = 'x'; }, 'negatives Mon': (s) => { s.mon = -5; },
    'Mon keine Zahl': (s) => { s.mon = null; }, 'Ort gibt es nicht': (s) => { s.at = 999; s.path = [999]; }, 'Weg führt nicht zum Ort': (s) => { s.path = []; },
    'Weg springt': (s) => { s.path = [a.id, R.nodes.length - 1]; s.at = R.nodes.length - 1; s.node = -1; }, 'begonnener Ort nicht erreichbar': (s) => { s.node = R.nodes.length - 1; },
    'Weg beginnt mitten auf der Straße': (s) => { s.path = [b.id]; s.at = b.id; s.node = -1; }, 'Wunden fehlen': (s) => { delete s.inj; }, 'Wunde keine Zahl': (s) => { s.inj.p[2] = NaN; },
    'Wunde unmöglich': (s) => { s.inj.p[2] = 7; }, 'tot': (s) => { s.inj.p[0] = 1.2; }, 'ohne Blut': (s) => { s.inj.blood = 0; }, 'zu viele Arme ab': (s) => { s.inj.cut = ['uArmR', 'uArmL']; },
    'ein Bein ab': (s) => { s.inj.cut = ['shinR']; }, 'unbekannte Verbesserung': (s) => { s.perks = ['Gibtsnicht']; }, 'Verbesserungen keine Liste': (s) => { s.perks = 'Wucht'; },
    'zu viele Verbände': (s) => { s.heals = 99; }, 'Zeit negativ': (s) => { s.time = -1; }, 'kein Objekt': () => {},
  };
  const through = Object.keys(broken).filter((k) => (k === 'kein Objekt' ? cleanRun('x') || cleanRun(null) || cleanRun([1]) : vary(broken[k])));
  check('Kaputte, unmögliche und fremde Spielstände werden verworfen', through.length === 0, through);
  check('… eine unbekannte Waffe wird zur Katana, eine Schule ohne Namen zu keiner', vary((s) => { s.weapon = 'laser'; s.school = 5; })?.weapon === 'katana' && vary((s) => { s.school = 5; }).school === null);
  for (const [name, text] of [['kein JSON', '{kaputt'], ['alte Version', JSON.stringify({ ...good(), v: 0 })], ['unmöglich', JSON.stringify({ ...good(), at: 999 })], ['eine Zahl', '42']]) {
    localStorage.setItem(KEY, text);
    g.front.refresh();
    const rec = card.querySelector('.rec').textContent;
    play('journey'); step(5);
    check(`Gespeichert ist „${name}“: eine neue Reise beginnt sauber, der Rest ist weg`, J.trip.at === -1 && J.trip.path.length === 0 && J.phase === 'road' && !J.hold && stored() === null && !rec.includes('fortsetzen') && sane() === '', [J.trip.at, stored(), rec]);
    play('duel'); g.standoff.cancel(); step(3);
  }
  localStorage.setItem(KEY, JSON.stringify(good()));
  play('journey'); step(5);
  check('Ein guter Stand im Speicher: fortgesetzt mit Wunden, Mon, Verbesserung und Kunai-Bündel', J.hold && J.trip.mon === 12 && P.inj.parts.armL === 0.5 && Math.abs(P.inj.blood - 0.8) < 1e-9 && g.perks.taken.join() === 'Wucht' && g.perk.postureDmg === 1.25 && ctl.heals === 2 && ctl.smokes === 1 && g.kills === 3,
    [J.hold, J.trip.mon, P.inj.parts.armL, g.perks.taken, ctl.heals]);
  // ---- wiping all progress takes the journey with it
  localStorage.setItem(BEST, JSON.stringify({ stage: 5, stages: 10, kills: 9, done: false, fast: 0 }));
  g.progress.wipe(); step(5);
  check('Fortschritt löschen: Spielstand und Bestleistung der Reise sind weg, eine neue Reise steht da', stored() === null && best() === null && J.trip.at === -1 && J.trip.mon === 0 && J.trip.perks.length === 0 && J.phase === 'road' && P.inj.parts.armL === 0, [stored(), best(), J.trip.mon]);
  localStorage.setItem(BEST, '{kaputt');
  g.front.refresh();
  check('Eine kaputte Bestleistung stört nicht', card.querySelector('.rec').textContent === 'Noch keine Reise' && J.best === null);
}

// ---------------------------------------------------------------- stealth and battle: other features, if they are there
{
  check('Ohne Schleich- und Schlacht-Feature: keine Lager, keine Schlachten', !J.offers().camp && !J.offers().battle && [1, 2, 3, 4, 5, 6, 7, 8].every((s) => !makeRoad(s, J.offers()).nodes.some((n) => n.kind === 'camp' || n.kind === 'battle')));
  const calls = [];
  const stealth = g.stealth = { inside: true, begin(p) { calls.push(['camp', p]); this.end = p.onEnd; for (let i = 0; i < 2; i++) g.spawnFighter(1, 'ashigaru').brain.update = () => {}; } };
  const battle = g.battle = { inside: true, won: false, over: false, begin(p) { calls.push(['battle', p]); g.spawnFighter(1, 'ronin').brain.update = () => {}; } };
  check('Mit beiden: die Straße darf durch Lager und Schlacht führen', J.offers().camp && J.offers().battle);
  const seed = seedWith(['camp', 'battle']);
  J.start(seed); step(3);
  check('… und tut es', checkRoad(J.road) === '' && !!find('camp') && !!find('battle'), seed);
  // ---- the night camp, outcome by callback
  let node = goto(find('camp'));
  let p = calls[calls.length - 1];
  check('Nachtlager: das Schleich-Feature wird einmal gerufen, mit Wachen, Nacht und Befehlshaber', J.phase === 'ext' && calls.length === 1 && p[0] === 'camp' && p[1].guards === 4 + 2 * node.act && p[1].night === true && p[1].commander === (node.act >= 1) && typeof p[1].onEnd === 'function', p[1]);
  check('… es ist Nacht, die Tafel ist zu, die Zeit läuft', g.weather.key === 'night' && J.panel === null && (step(20), g.timeScale > 0.5), g.weather.key);
  step(200);
  check('… solange das Feature nichts meldet, läuft der Ort (auch ohne dass jemand fällt)', J.phase === 'ext' && foes().length === 2);
  const mon = J.trip.mon;
  stealth.end({ won: true, ghost: true });
  for (let i = 0; i < 600 && J.phase !== 'road'; i += 10) { P.iframeT = 99; step(10); }
  check('Nachtlager gewonnen (gemeldet per Rückruf): weiter, auch wenn noch Wachen stehen, mit Zuschlag für „ungesehen“', J.phase === 'road' && J.trip.at === node.id && J.trip.mon === mon + 8 + 4 * node.act + 15, [J.phase, J.trip.mon - mon]);
  // ---- a feature that never says anything: once its opponents are all down for a while, the place is won all the same
  goto(node);
  step(30);
  killAll(); step(600);
  check('Nachtlager: meldet das Feature nichts, läuft der Ort weiter, auch wenn alle liegen …', J.phase === 'ext' && foes().length === 0);
  for (let i = 0; i < 1200 && J.phase !== 'road'; i += 10) { P.iframeT = 99; step(10); }
  check('… aber nicht für immer: nach einer Weile ohne Gegner gilt er als gewonnen (kein Lauf bleibt hängen)', J.phase === 'road' && J.trip.at === node.id, J.phase);
  // ---- the battle, outcome by fields; stale fields from an earlier battle do not count
  battle.won = true; battle.over = true;
  node = goto(find('battle'));
  p = calls[calls.length - 1];
  check('Feldschlacht: das Schlacht-Feature wird gerufen, mit Größe, Gegnerarten und Befehlshaber', J.phase === 'ext' && p[0] === 'battle' && p[1].size === 6 + 3 * node.act && Array.isArray(p[1].enemyTypes) && p[1].enemyTypes.length > 0 && p[1].commander === (node.act >= 2), p[1]);
  step(60);
  check('… ein Ergebnis, das noch von früher dasteht, zählt nicht', J.phase === 'ext');
  battle.won = false; battle.over = false; step(5);
  battle.won = true;
  for (let i = 0; i < 600 && J.phase !== 'road'; i += 10) { P.iframeT = 99; step(10); }
  check('Feldschlacht gewonnen (gemeldet per Feld won): weiter', J.phase === 'road' && J.trip.at === node.id);
  // ---- lost but alive: passed, without pay
  battle.won = false; battle.over = false;
  goto(node);
  const m2 = J.trip.mon, h2 = g.progress.honor;
  step(10);
  battle.over = true;
  for (let i = 0; i < 600 && J.phase !== 'road'; i += 10) { P.iframeT = 99; step(10); }
  check('Feldschlacht verloren, aber am Leben: der Ort liegt hinter ihm, ohne Mon und Ehre für den Ort', J.phase === 'road' && J.trip.at === node.id && J.trip.mon === m2 && g.progress.honor === h2, [J.trip.mon - m2, g.progress.honor - h2]);
  // ---- the player falls in there: the run is over like anywhere
  battle.over = false;
  goto(node);
  P.inj.wound('torso', 9, 'cut', 0); step(60);
  check('In der Schlacht gefallen: die Reise ist vorbei', g.runOver && stored() === null);
  step(420);
  // ---- a feature that cannot: an ordinary duel instead
  J.start(seed); step(3);
  stealth.begin = () => { throw new Error('kann nicht'); };
  goto(find('camp'));
  check('Wirft das Feature beim Beginnen: der Ort wird ein gewöhnliches Duell', J.phase === 'fight' && foes().length === 1 && J.ext === null, [J.phase, foes().length]);
  winNode();
  battle.begin = () => false;
  goto(find('battle'));
  check('Lehnt es ab (false): ebenso', J.phase === 'fight' && foes().length === 1);
  winNode();
  // ---- the feature vanished after the road was drawn
  delete g.stealth; delete g.battle;
  goto(find('camp'));
  check('Fehlt das Feature inzwischen: ebenso', J.phase === 'fight' && foes().length === 1 && find('camp') && !J.offers().camp);
  winNode();
  check('… und gewonnen geht es weiter', J.phase === 'road');
  check('Bei alledem ist kein Fehler stehen geblieben', sane() === '', sane());
  if (realStealth) g.stealth = realStealth;
  if (realBattle) g.battle = realBattle;
  // ---- the real stealth feature: a night camp inside the journey
  if (realStealth) {
    check('Das echte Schleich-Feature kann ein Lager in einer Reise stellen', J.offers().camp === true);
    J.start(seedWith(['camp'])); step(3);
    const nc = goto(find('camp'));
    step(30);
    check('Nachtlager (echt): die Reise bleibt der Modus, das Lager steht, es ist Nacht', g.mode === 'journey' && J.phase === 'ext' && g.stealth.on && g.stealth.host && foes().length >= 3 && g.weather.key === 'night' && $('stealth').classList.contains('show'),
      [g.mode, J.phase, g.stealth.on, g.stealth.host, foes().length, g.weather.key]);
    check('… die Wachen haben nichts bemerkt, und die Etappenzahl der Reise ist nicht überschrieben', !g.stealth.alarm && foes().every((e) => !!e.stRec), [g.stealth.alarm, g.wave]);
    const monC = J.trip.mon;
    for (let i = 0; i < 1500 && J.phase !== 'road'; i += 10) { P.iframeT = 99; killAll(); step(10); }
    check('… alle Wachen gefallen: weiter auf der Straße, mit Lohn, und vom Lager bleibt nichts', J.phase === 'road' && J.trip.at === nc.id && J.trip.mon > monC && !g.stealth.on && !g.stealth.host && !$('stealth').classList.contains('show') && g.npcs.length === 0 && g.mode === 'journey' && !P.sneak,
      [J.phase, J.trip.mon - monC, g.stealth.on, g.stealth.host, g.npcs.length]);
    check('… und kein Fehler ist stehen geblieben', sane() === '', sane());
    // the player falls in the camp: the journey ends as anywhere, the camp is cleared with the next yard
    J.start(seedWith(['camp'])); step(3);
    goto(find('camp')); step(20);
    P.iframeT = 0; P.inj.wound('torso', 9, 'cut', 0); step(60);
    check('Im Nachtlager gefallen: die Reise ist vorbei wie überall', g.runOver === true && stored() === null, [g.runOver, J.phase]);
    step(420);
    J.start(seedWith(['camp'])); step(5);
    check('… und nach dem Neubeginn ist vom Lager nichts mehr da', !g.stealth.on && !g.stealth.host && !$('stealth').classList.contains('show') && sane() === '', [g.stealth.on, sane()]);
  }
  // ---- the real battle feature, fought inside the journey
  if (realBattle) {
    check('Die echte Schlacht kann in einer Reise geschlagen werden', J.offers().battle === true);
    J.start(seedWith(['battle'])); step(3);
    const nb = goto(find('battle'));
    step(30);
    check('Feldschlacht (echt): die Reise bleibt der Modus, zwei Linien stehen im Feld', g.mode === 'journey' && J.phase === 'ext' && g.battle.on && foes().length >= 3 && g.npcs.some((e) => e.team === 0), [g.mode, J.phase, g.battle.on, foes().length]);
    const monB = J.trip.mon;
    for (let i = 0; i < 1500 && J.phase !== 'road'; i += 10) { P.iframeT = 99; killAll(); step(10); }
    check('… gewonnen: weiter auf der Straße, mit Lohn, und vom Heer bleibt nichts im Hof', J.phase === 'road' && J.trip.at === nb.id && J.trip.mon > monB && !g.battle.on && g.npcs.length === 0, [J.phase, J.trip.mon - monB, g.battle.on, g.npcs.length]);
    check('… und kein Fehler ist stehen geblieben', sane() === '', sane());
  }
}

// ---------------------------------------------------------------- a second player
{
  J.start(12345); step(3);
  g.coop.input.sim.add('Join'); step(2); g.coop.input.sim.clear(); step(5);
  check('Zu zweit: Spieler 2 kann auf der Reise beitreten', g.coop.eligible() && g.coop.active && !!g.coop.p2);
  tap('Digit1', 5); g.standoff.cancel(); quiet();
  check('… und steht auch am nächsten Ort wieder da', g.coop.active && J.phase === 'fight' && foes().length >= 1);
  // player 1 falls, player 2 wins the place: the run goes on with a patched-up player 1
  g.coop.p2.iframeT = 999;
  P.inj.wound('torso', 9, 'cut', 0); step(30);
  check('… fällt Spieler 1, trägt Spieler 2 den Kampf weiter', P.dead && !g.runOver && J.phase === 'fight');
  for (let i = 0; i < 2400 && (J.phase === 'fight' || J.phase === 'breath'); i += 15) { g.coop.p2.iframeT = 999; killAll(); step(15); }
  check('… und gewinnt er, geht die Reise mit einem versorgten Spieler 1 weiter', J.phase === 'road' && !P.dead && P.state === 'active' && P.inj.canStand && !g.runOver && J.trip.inj.p[1] <= 1.15, [J.phase, P.dead, J.trip?.inj]);
  g.coop.leave(); step(5);
}

// ---------------------------------------------------------------- English
{
  J.start(seedWith(['dojo', 'shrine', 'smith'])); step(3);
  g.i18n.set('en'); await tick();
  const left = [];
  left.push(...german(el), ...german(hud));
  check('Englisch: Straße und HUD-Zeile sind übersetzt', el.textContent.includes('Choose the way') && el.textContent.includes('Act I · The Borderland · Stage 1/') && hud.textContent.includes('Act I · Stage 1/') && hud.textContent.includes('0 mon'), [el.querySelector('.jr-head').textContent, hud.textContent]);
  for (const kind of ['shrine', 'smith', 'dojo']) { goto(find(kind)); await tick(); left.push(...german(el)); }
  check('Englisch: Schrein, Schmied und Dōjō sind übersetzt', el.textContent.includes('Lesson') && el.textContent.includes('Move on'), el.textContent.slice(0, 200));
  goto(find('daimyo')); await tick(); left.push(...german($('labels')));
  winNode(); await tick();
  left.push(...german(el), ...german($('callouts')));
  check('Englisch: das Ende ist übersetzt', el.textContent.includes('The province is free') && el.textContent.includes('New journey'), el.textContent.slice(0, 120));
  tap('Enter', 4);
  tap('Digit1', 4); g.standoff.cancel(); P.inj.wound('torso', 9, 'cut', 0); step(90); await tick();
  left.push(...german($('death')));
  check('Englisch: die Zeile zum Tod ist übersetzt', /Act I · Stage 1\/\d+ · 0 defeated/.test($('death-sub').textContent), $('death-sub').textContent);
  g.front.refresh(); await tick();
  left.push(...german(card));
  check('Englisch: nirgends an der Reise steht noch deutscher Text', left.length === 0, [...new Set(left)].slice(0, 10));
  g.i18n.set('de'); await tick();
  step(420);
}

// ---------------------------------------------------------------- whole journeys, driven by script
for (const seed of [1, 987654321, 31337]) {
  J.start(seed); step(3);
  let n = 0, seedR = seed, stuck = '';
  const rnd = () => { seedR = (seedR * 1664525 + 1013904223) >>> 0; return seedR / 4294967296; };
  const kinds = [];
  while (!J.trip.done && n++ < 900 && !stuck) {
    if (J.panel === 'road') { const i = Math.floor(rnd() * J.opts.length); kinds.push(J.opts[i].node.kind); tap('Digit' + (i + 1), 3); }
    else if (J.panel === 'visit') { tap('Digit' + (1 + Math.floor(rnd() * 3)), 3); if (J.panel === 'visit' && rnd() < 0.5) tap('Enter', 3); }
    else if (J.phase === 'perk') tap('Digit' + (1 + Math.floor(rnd() * 3)), 3);
    else if (J.phase === 'fight' || J.phase === 'breath' || J.phase === 'ext') { P.iframeT = 99; g.standoff.cancel(); killAll(); step(20); }
    else stuck = `${J.phase}/${J.panel}`;
    if (!stuck && n % 10 === 0) stuck = sane();
  }
  check(`Eine ganze Reise (Siegel ${seed}) von Anfang bis zum gefallenen Daimyō`, J.trip.done && J.panel === 'end' && !stuck && kinds.length === J.road.stages && kinds[kinds.length - 1] === 'daimyo' && J.trip.path.length === J.road.stages && stored() === null,
    [stuck, n, kinds.join(' '), J.trip.path.length, J.road.stages]);
}

// ---------------------------------------------------------------- nothing left behind
play('duel'); g.standoff.cancel(); step(30);
check('Nach der Reise: so viele Körper in der Physik wie zuvor, die Szene ist nicht gewachsen', g.world.bodies.length === baseBodies && g.scene.children.length <= baseScene + 2, [g.world.bodies.length, baseBodies, g.scene.children.length, baseScene]);
check('… Tafel zu, Zeile leer, nichts hält die Zeit an', !visible(el) && hud.textContent === '' && !document.body.classList.contains('jr-open') && (step(30), g.timeScale > 0.9) && !g.perks.choosing, [hud.textContent, g.timeScale]);
check('… der Spieler ist heil, in seiner Schule und ohne die Verbesserungen der Reise', P.severed.size === 0 && ZONES.every((z) => P.inj.parts[z] === 0) && P.school === null && g.perks.taken.length === 0 && g.perk.kunai === 1, [g.perks.taken, g.perk.kunai]);
check('… und das Spiel ist in Ordnung', sane() === '', sane());
