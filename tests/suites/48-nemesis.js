// Nemeses (src/nemesis.js): whoever fells the player in a scored run is remembered, comes back stronger in a
// later one, has learned the player's cuts, and ends on the list of the defeated when he is beaten. Nothing here
// waits for luck: who strikes the last blow, when he returns and what the dice say are all forced.
begin(); step(10);
const N = g.nemesis, KEY = 'vibesamurai.nemesis', F = g.features;
const { TYPES } = await import('/src/roster.js');
const tick = () => new Promise((r) => setTimeout(r, 0));
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return 'kaputt'; } };
const quiet = (e) => { e.brain.update = () => {}; return e; };
/** The player wounds `e` there. */
const hurt = (e, zone, v) => { F.call('hit', e, P, v, zone, 'cut', []); e.inj.parts[zone] = Math.max(e.inj.parts[zone], v); };
/** The player is cut down by `e` (or, without one, just dies). */
const fall = (e) => { if (e) F.call('hit', P, e, 0.5, 'torso', 'cut', []); P.inj.wound('torso', 9, 'cut', 0); step(30); };
/** A fresh run with opponents who stand still. */
const run = (mode = 'survival') => { play(mode); step(5); for (const e of g.npcs) quiet(e); return g.livingEnemies; };
const banner = () => $('nem-banner');
const GERMAN = /[äöüÄÖÜß]|\b(und|der|die|das|den|dem|nicht|mit|für|eine?|ist|im|zum|zur|auf|oder|wenn|dann|noch|hier|sich)\b/;
const german = (root) => {
  const out = [], it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) { const t = n.nodeValue.trim(); if (t && GERMAN.test(t)) out.push(t.slice(0, 60)); }
  return out;
};
g.enemyType = 'ronin';
play('duel'); g.standoff.cancel(); step(10);
const baseBodies = g.world.bodies.length, baseScene = g.scene.children.length;

// ---- nothing yet
check('Am Anfang gibt es keinen Erzfeind und nichts ist gespeichert', N.list.length === 0 && N.defeated.length === 0 && stored() === null && N.take() === null);
check('Das Dōjō hat einen Abschnitt „Erzfeinde“, der das sagt', $('nemesis')?.parentNode === g.menu.el.querySelector('.card') && $('nem-list').textContent.includes('Noch hat dich niemand'), $('nem-list')?.textContent);
check('… er steht vor den Knöpfen am Ende', !!($('nemesis').compareDocumentPosition($('menu-wipe')) & Node.DOCUMENT_POSITION_FOLLOWING));
check('Zwei Erfolge sind dazugekommen', ['nemesis', 'nemesis3'].every((k) => $('goals').textContent.includes({ nemesis: 'Abgerechnet', nemesis3: 'Keine offenen Rechnungen' }[k])));

// ---- a death in a mode that is not scored, and in the daily run: nothing is remembered
{
  const [a] = run('duel'); g.standoff.cancel(); fall(a);
  check('Ein Tod im Duell macht niemanden zum Erzfeind', N.list.length === 0 && stored() === null, N.list);
  const [b] = run('daily'); fall(b);
  check('Ein Tod in der Tagesaufgabe auch nicht', N.list.length === 0 && stored() === null, N.list);
  run('duel'); g.standoff.cancel(); fresh(0, 4); g.input.lmbPressed = true; step(70);
  check('Hiebe im Duell werden nicht mitgezählt', N.data.habits.total === 0, N.data.habits);
}

// ---- born: the one who struck last, named after what the player did to him
let e1;
{
  const [a, b] = run();
  check('Überleben: ohne Erzfeind ist keiner angesagt', !N.armed && N.out.length === 0);
  hurt(a, 'head', 0.4);
  fall(a);
  e1 = N.list[0];
  check('Wer den Spieler in einem gewerteten Lauf fällt, wird zum Erzfeind', N.list.length === 1 && e1?.kills === 1 && e1.level === 1 && e1.type === 'ronin' && e1.weapon === a.weapon.def.key, N.list);
  check('… mit Namen, und er heißt nach der Wunde, die er davontrug', e1.name.length > 2 && e1.epi === 'scar' && e1.marks.join() === 'head' && TYPES.ronin.styles[e1.style] === a.style, e1);
  check('… er ist gespeichert', stored()?.alive?.[0]?.name === e1.name && stored().runs === 1, stored());
  check('… wird ausgerufen', banner().classList.contains('show') && banner().textContent.includes(e1.name) && banner().textContent.includes('Ein Erzfeind ist geboren'), banner().textContent);
  check('… sein Namensschild zeigt es', a.labelEl?.classList.contains('nemesis') && a.labelEl.textContent.includes('der Narbige'), a.labelEl?.textContent);
  check('… wer nur dabeistand und unverletzt blieb, wird nicht gemerkt', !b.nemesis && N.list.length === 1);
  check('… das Dōjō führt ihn', $('nem-list').querySelectorAll('.nem').length === 1 && $('nem-list').textContent.includes(e1.name) && $('nem-list').textContent.includes('1 Sieg über dich') && $('nem-count').textContent.includes('1 am Leben'), $('nem-list').textContent);
  step(420);
  check('Der Lauf beginnt neu: Banner weg, niemand mehr markiert', g.wave === 1 && !banner().classList.contains('show') && N.out.length === 0 && !document.querySelector('.tag.nemesis'), g.wave);
}

// ---- he comes back: not in the first wave, announced, the same man, stronger
let k1;
{
  for (const e of g.npcs) quiet(e);
  N.dueWave = 2; N.delay = 0.3;
  step(200);
  check('In der ersten Welle kommt er nicht', N.armed && !N.came && N.out.length === 0 && g.wave === 1);
  for (const e of g.livingEnemies) e.inj.wound('torso', 9, 'cut', 0);
  step(200);
  check('… auch nicht zwischen zwei Wellen', g.perks.choosing && N.out.length === 0);
  g.perks.pick(0);
  for (let i = 0; i < 600 && g.wave < 2; i++) step(1);
  const n0 = g.livingEnemies.length;
  check('… und nicht im selben Augenblick wie der Ruf der Welle', g.wave === 2 && N.out.length === 0);
  for (const e of g.npcs) quiet(e);
  P.iframeT = 1e6;
  for (let i = 0; i < 120 && !N.out.length; i++) step(1);
  k1 = N.out[0];
  check('In Welle 2 kehrt er zurück, zusätzlich zur Welle', !!k1 && k1.nemesis === e1 && N.came && g.livingEnemies.length === n0 + 1, [N.out.length, g.livingEnemies.length, n0]);
  quiet(k1); step(3);
  check('… als derselbe: Art, Waffe, Gewand', k1.kind.key === 'ronin' && k1.weapon.def.key === e1.weapon && k1.style === TYPES.ronin.styles[e1.style] && k1.name === e1.name);
  check('… angekündigt mit Namen, Stand und einem Satz zur Vorgeschichte', banner().classList.contains('show') && ['Ein Erzfeind kehrt zurück', e1.name, 'der Narbige', 'Stufe 1', '1 Sieg über dich', 'Diese Narbe trage ich von dir.'].every((t) => banner().textContent.includes(t)), banner().textContent);
  check('… mit eigenem Namensschild', k1.labelEl?.classList.contains('nemesis') && k1.labelEl.querySelector('.nm').textContent.includes(e1.name) && k1.labelEl.querySelector('.nm span').textContent === 'der Narbige', k1.labelEl?.innerHTML);
  check('… die alte Wunde ist ihm anzusehen (ein Verband am Kopf)', k1.parts.head.children.some((c) => c.material === N.mat.wrap));
  const want = TYPES.ronin.posture * (1 + 0.05 * 2) * 1.1;
  check('… etwas standfester als ein gewöhnlicher Rōnin', Math.abs(k1.postureMax - want) < 1e-6, [k1.postureMax, want]);
  check('… er kommt nur einmal pro Lauf', (() => { step(200); return N.out.length === 1; })());
  const r = banner().getBoundingClientRect(), bar = $('topbar').getBoundingClientRect();
  N.show('Ein Erzfeind kehrt zurück', e1, N.standing(e1), N.taunt(e1));
  const r2 = banner().getBoundingClientRect();
  check('Das Banner liegt im Bild und unter der Leiste', r2.width > 100 && r2.left >= 0 && r2.right <= innerWidth && r2.top >= bar.bottom && r2.bottom < innerHeight * 0.5, [r2.left, r2.top, r2.right, r2.bottom, bar.bottom, r.width]);
  step(330);
  check('… und geht nach fünf Sekunden von selbst', !banner().classList.contains('show'));
}

// ---- he has learned: better against what the player does most, worse against what he rarely does
{
  const other = g.npcs.find((e) => e !== k1 && !e.dead);
  for (const e of [...g.npcs]) if (e !== k1 && e !== other) g.removeNpc(e);
  e1.know = { n: 40, cuts: { kesaR: 0.6, kesaL: 0.15 }, thrust: 0.02, sweep: 0.3, heavy: 0.5 };
  const p = (atk, who = k1) => { P.atk = atk; const v = N.block(0.4, who, P); P.atk = null; return v; };
  check('Den Lieblingshieb des Spielers deckt er besser', p({ name: 'kesaR' }) > 0.55 && p({ name: 'kesaR' }) <= 0.92, p({ name: 'kesaR' }));
  check('… was der Spieler selten tut, schlechter (hier: Stöße)', Math.abs(p({ name: 'tsuki', thrust: true }) - 0.22) < 1e-9 && Math.abs(p({ name: 'shomen' }) - 0.22) < 1e-9, p({ name: 'tsuki', thrust: true }));
  check('… Feger kennt er als Art, auch wenn der einzelne Hieb selten war', p({ name: 'ashi', low: true }) > 0.55);
  check('… was dazwischen liegt, wie jeder andere', p({ name: 'kesaL' }) === 0.4);
  check('… ohne Hieb im Anflug (nur eine schnelle Klinge) ändert sich nichts', p(null) === 0.4);
  check('… ein gewöhnlicher Gegner hat nichts gelernt', p({ name: 'kesaR' }, other) === 0.4);
  e1.level = 5;
  check('… auch auf der höchsten Stufe bleibt die Deckung unter 0,92', p({ name: 'kesaR' }) < 0.92 && N.block(0.9, k1, Object.assign(P, { atk: { name: 'kesaR' } })) <= 0.92);
  e1.level = 1; P.atk = null;
  e1.know.n = 5;
  check('… nach zu wenigen gesehenen Hieben liest er noch nichts heraus', p({ name: 'kesaR' }) === 0.4 && N.learned(e1) === 'Hat dich noch nicht durchschaut');
  e1.know.n = 40;
  check('Das Dōjō sagt in einer Zeile, was er gelernt hat', N.learned(e1) === 'Kennt: Kesagiri · Feger · schwere Hiebe · Rechnet nicht mit: Stöße', N.learned(e1));
  // through the Brain itself: the same dice, a known cut is guarded, an unknown one is not
  g.removeNpc(other);
  let asked = 0;
  const real = N.block; N.block = function (v, who, t) { asked++; return real.call(this, v, who, t); };
  const meets = (know) => {
    e1.know = know;
    delete k1.brain.update;
    fresh(0, 4); P.iframeT = 1e6;
    k1.core.position.set(0, k1.core.position.y, 2.3); k1.core.velocity.set(0, 0, 0);
    Object.assign(k1.brain, { blockT: 0, threatSeen: false, recoilT: 0, fooledT: 0, cooldown: 9, kickCd: 9, blockSkill: 0.45, fearT: 0, flee: false, target: P });
    k1.staggerT = 0; k1.posture = 0;
    k1.iframeT = 1e6;                 // (the cut itself must not settle anything: only his answer to it is looked at)
    const rnd = Math.random; Math.random = () => 0.5;
    let got = false;
    g.input.lmbPressed = true;
    for (let i = 0; i < 14 && !got; i++) { step(1); got = k1.brain.blockT > 0; }
    Math.random = rnd;
    quiet(k1); step(80);
    return got;
  };
  const all = {}; for (const n of ['kesaR', 'kesaL', 'yokoR', 'yokoL', 'shomen', 'age', 'spin', 'nuki', 'iai', 'tsuki', 'tsukiLow', 'ashi']) all[n] = 0.5;
  const a0 = asked, g1 = meets({ n: 40, cuts: all, thrust: 0.5, sweep: 0.5, heavy: 0 });
  check('Im Kampf: bei gleichem Würfel hebt er gegen den bekannten Hieb die Deckung', g1 && asked > a0, [g1, asked - a0]);
  const a1 = asked, g2 = meets({ n: 40, cuts: {}, thrust: 0, sweep: 0, heavy: 0 });
  check('… gegen den unbekannten nicht', !g2 && asked > a1, [g2, asked - a1]);
  N.block = real;
  k1.iframeT = 0;
  // heavy blows on his guard
  e1.know = { n: 40, cuts: {}, thrust: 0, sweep: 0, heavy: 0.5 };
  k1.posture = 0.5 * k1.postureMax; P.swingHeavy = true; N.guard(k1, P, 'block');
  const braced = k1.posture / k1.postureMax;
  e1.know.heavy = 0; k1.posture = 0.5 * k1.postureMax; N.guard(k1, P, 'block');
  const open = k1.posture / k1.postureMax;
  k1.posture = 0.5 * k1.postureMax; P.swingHeavy = false; N.guard(k1, P, 'block');
  check('Schwere Hiebe: wer sie erwartet, fängt sie besser ab, wen sie überraschen, schlechter', braced < 0.45 && open > 0.55 && k1.posture === 0.5 * k1.postureMax, [braced, open]);
  k1.posture = 0;
}

// ---- the player's cuts are counted in a scored run
{
  const h = N.data.habits, h0 = h.total, was = { ...h.names };
  fresh(0, 8); P.iframeT = 1e6; g.input.lmbPressed = true;
  let name = null;
  for (let i = 0; i < 80; i++) { step(1); name ||= ctl.runner.a?.name; }
  check('Im gewerteten Lauf wird mitgezählt, welchen Hieb der Spieler führt', !!name && h.total === h0 + 1 && h.names[name] === (was[name] || 0) + 1, [name, h0, h]);
  check('… gespeichert wird das erst bei einem Ereignis, nicht pro Bild', (stored().habits?.total ?? 0) === 0 && N.dirty);
}

// ---- beaten: a trophy, honour, an achievement
{
  const honor = g.progress.honor;
  k1.inj.wound('torso', 9, 'cut', 0); step(40);
  const t = N.defeated[0];
  check('Wird er besiegt, wandert er zu den Besiegten', N.list.length === 0 && N.defeated.length === 1 && t.name === e1.name && !!t.how && k1.nemesis === null, [N.list.length, t]);
  check('… das gibt Ehre und einen Erfolg', g.progress.honor >= honor + 120 + 80 && g.ach.done.has('nemesis') && g.ach.stats.nemesis === 1, [honor, g.progress.honor]);
  check('… und wird ausgerufen', [...$('callouts').children].some((c) => c.textContent === 'ERZFEIND BESIEGT!') && banner().textContent.includes('Erzfeind besiegt') && banner().textContent.includes('+120 Ehre'), banner().textContent);
  check('… gespeichert', stored().alive.length === 0 && stored().dead[0].name === e1.name && stored().habits.total >= 1, stored());
  check('… das Dōjō führt ihn als besiegt', $('nem-list').querySelectorAll('.nem.dead').length === 1 && $('nem-list').textContent.includes('besiegt') && $('nem-count').textContent.includes('0 am Leben · 1 besiegt'), $('nem-count').textContent);
  check('… kein Zweiter kommt in diesem Lauf nach', (() => { step(120); return N.out.length <= 1 && N.came; })());
}

// ---- he kills again: a level each time, up to the cap; and room for five only
let boss;
{
  const [a] = run(); fall(a);
  boss = N.list[0];
  const names = new Set([e1.name, boss.name]);
  for (let i = 0; i < 6; i++) {
    run();
    const k = quiet(N.spawn(N.take(), V(0, 0, -2).clone()));
    if (i === 0) check('spawn() stellt den, den take() nennt, an die genannte Stelle', k.nemesis === boss && Math.hypot(k.core.position.x, k.core.position.z + 2) < 0.01);
    fall(k);
    if (i === 0) check('Fällt er den Spieler wieder, steigt er eine Stufe', boss.level === 2 && boss.kills === 2 && banner().textContent.includes('Dein Erzfeind wird stärker') && banner().textContent.includes('Stufe 2 · 2 Siege über dich'), [boss, banner().textContent]);
  }
  check('… höchstens bis Stufe 5', boss.level === 5 && boss.kills === 7 && N.list.length === 1, boss);
  run();
  const k = quiet(N.spawn(boss, V(0, 0, -2).clone())); step(3);
  check('… sein Spott zählt die Siege', N.taunt(boss) === '7 Mal bist du durch meine Klinge gefallen.' && Math.abs(k.postureMax - TYPES.ronin.posture * 1.05 * 1.5) < 1e-6 && k.brain.blockSkill <= 0.88, [N.taunt(boss), k.postureMax]);
  for (let i = 0; i < 7; i++) { const [x] = run(); fall(x); names.add(N.list[N.list.length - 1].name); }
  check('Es bleiben höchstens fünf: die Schwächsten gehen, der Stärkste bleibt', N.list.length === 5 && N.list.includes(boss) && stored().alive.length === 5, N.list.map((e) => [e.name, e.kills, e.level]));
  check('… jeder trägt einen anderen Namen', new Set(N.list.map((e) => e.name)).size === 5 && !N.list.some((e) => e.name === e1.name));
  check('take() nennt den mit den meisten Siegen', N.take() === boss);
}

// ---- progress wiped: all gone
g.progress.wipe();
check('Fortschritt löschen nimmt auch die Erzfeinde', N.list.length === 0 && N.defeated.length === 0 && N.data.habits.total === 0 && stored() === null && $('nem-list').textContent.includes('Noch hat dich niemand') && $('nem-count').textContent === '', [N.list.length, stored()]);

// ---- nobody did it: one who saw it is remembered; a returned one who survives remembers the meeting
{
  const [a, b] = run();
  hurt(b, 'torso', 0.4);
  fall(null);
  const w = N.list[0];
  check('Stirbt der Spieler ohne Gegnerhand, merkt sich einer, der dabei war (der Verwundete zuerst)', N.list.length === 1 && w.kills === 0 && w.epi === 'tough' && w.marks.join() === 'torso' && !$('nem-banner').classList.contains('show'), N.list);
  check('… sein Satz bezieht sich darauf', N.taunt(w) === 'Ich habe dich fallen sehen. Heute bringe ich es zu Ende.' && N.standing(w) === 'Stufe 1 · noch kein Sieg über dich');
  N.data.habits = { names: { tsuki: 30 }, thrust: 30, sweep: 0, heavy: 0, total: 30 };
  const [c] = run();
  const k = quiet(N.spawn(w, V(3, 0, -3).clone()));
  fall(c);
  check('Überlebt ein Zurückgekehrter den Lauf, behält er, was er gesehen hat', N.list.length === 2 && w.kills === 0 && w.level === 1 && w.met === 2 && w.know?.thrust === 1 && N.learned(w).startsWith('Kennt: Stöße'), [w, N.learned(w)]);
  check('… und der Neue ist der, der zuschlug', N.list[1].kills === 1 && c.nemesis === N.list[1] && k.nemesis === w);
  // a bleeding death long after the last cut still belongs to the one who cut
  g.progress.wipe();
  const [d] = run();
  F.call('hit', P, d, 0.3, 'torso', 'cut', []);
  g.time += 120; P.inj.blood = 0.1; step(40);
  check('Verblutet der Spieler später, zählt, wer ihn zuletzt verwundet hat', N.list.length === 1 && N.list[0].kills === 1 && N.list[0].epi === 'patient' && d.nemesis === N.list[0], [P.inj.cause, N.list]);
  // a dead man is nobody's nemesis
  g.progress.wipe();
  const [x, y] = run();
  F.call('hit', P, x, 0.3, 'torso', 'cut', []); x.inj.wound('torso', 9, 'cut', 0); step(30);
  P.inj.wound('torso', 9, 'cut', 0); step(30);
  check('Ein Toter wird kein Erzfeind', !N.list.some((e) => e.kills > 0) && !x.nemesis, N.list);
}

// ---- an arm the player took stays off; taking the other one ends him
{
  g.progress.wipe();
  const [a] = run();
  hurt(a, 'armL', 0.6); a.sever('fArmL', V(1, 0, 0).clone(), 4); step(5);
  fall(a);
  const e = N.list[0];
  check('Ein abgetrennter Arm gibt ihm den Namen', e?.epi === 'arm' && e.marks.join() === 'fArmL' && e.kills === 1, e);
  run();
  const k = N.spawn(e, V(0, 0, -5).clone()); P.iframeT = 1e6; step(90);
  check('Er kehrt einarmig zurück und kämpft', k.severed.has('fArmL') && !k.parts.fArmL.visible && k.parts.fArmR.visible && !k.armless && !k.counted && k.state === 'active' && k.weapon.attached && k.parts.uArmL.children.some((c) => c.material === N.mat.wrap), [...k.severed]);
  check('… und sagt es', N.taunt(e) === 'Meinen Arm hast du. Heute hole ich mir deinen Kopf.');
  quiet(k);
  k.sever('uArmR', V(1, 0, 0).clone(), 4); step(20);
  check('Ohne beide Arme ist er besiegt', N.list.length === 0 && N.defeated[0]?.name === e.name, [N.list.length, k.counted]);
  // down but not dead: decided when he gets up, dies, or the yard is cleared
  g.progress.wipe();
  const [b] = run(); fall(b);
  const e2 = N.list[0];
  run();
  const k2 = quiet(N.spawn(e2, V(0, 0, -5).clone())); step(3);
  N.kill(k2);
  check('Liegt er nur am Boden, ist er noch nicht besiegt', N.list.length === 1 && k2.nemDown === true);
  step(3);
  check('… steht er wieder auf, geht es weiter', N.list.length === 1 && k2.nemDown === false && k2.nemesis === e2);
  N.kill(k2); k2.counted = true;
  g.resetArena(); step(3);
  check('… wird der Hof geräumt, während er kampfunfähig liegt, zählt es als Sieg', N.list.length === 0 && N.defeated[0]?.name === e2.name && N.defeated[0].how === 'Kampfunfähig', N.defeated);
}

// ---- where he returns: chaos by the clock, defense by its waves, a feature's mode that asks for it; never in the daily run
{
  g.progress.wipe();
  const [a] = run(); fall(a);
  const e = N.list[0];
  run('daily'); N.dueWave = 1; N.dueT = 0; N.delay = 0; P.iframeT = 1e6; step(200);
  check('In die Tagesaufgabe kommt kein Erzfeind', !N.armed && N.out.length === 0 && g.livingEnemies.every((k) => !k.nemesis));
  check('In die übrigen Modi auch nicht', ['duel', 'skirmish', 'training', 'versus', 'tutorial'].every((m) => { run(m); g.standoff.cancel(); return !N.armed; }));
  run('chaos'); P.iframeT = 1e6;
  check('Chaos: er ist angesagt', N.armed && N.dueT >= 25);
  step(120);
  check('… aber nicht gleich zu Beginn', N.out.length === 0);
  N.dueT = g.runT + 0.5; N.delay = 0.2; step(90);
  check('… sondern nach einer Weile', N.out.length === 1 && N.out[0].nemesis === e && sane() === '', [N.out.length, sane()]);
  run('defense'); P.iframeT = 1e6; N.dueWave = 2; N.delay = 0;
  step(60);
  check('Verteidigung: in der Baupause kommt er nicht', N.armed && N.out.length === 0 && g.wave === 0);
  g.defense.startWave(); step(120);
  check('… in der ersten Welle auch nicht', g.wave === 1 && N.out.length === 0);
  g.defense.queue = []; for (const k of g.livingEnemies) k.inj.wound('torso', 9, 'cut', 0); step(200);
  check('… zwischen den Wellen auch nicht', g.defense.phase === 'build' && N.out.length === 0, g.defense.phase);
  g.defense.startWave(); step(10);
  check('… mit der zweiten Welle ist er da', g.wave === 2 && N.out.length === 1 && N.out[0].nemesis === e && sane() === '', [g.wave, N.out.length, sane()]);
  const br = banner().getBoundingClientRect(), hr = $('def-hud').getBoundingClientRect();
  check('… sein Banner liegt unter der Anzeige des Schreins', br.top >= hr.bottom - 1, [br.top, hr.bottom]);
  // leaving in the middle: he is still out there
  play('duel'); g.standoff.cancel(); step(5);
  check('Den Modus mittendrin zu verlassen lässt ihn am Leben und nichts zurück', N.list.length === 1 && N.out.length === 0 && !banner().classList.contains('show') && !document.querySelector('.tag.nemesis') && g.world.bodies.length === baseBodies && g.scene.children.length <= baseScene + 2, [g.world.bodies.length, baseBodies, g.scene.children.length, baseScene]);
  // a feature's own mode
  const probe = { key: 'nprobe', modes: { nprobe: { name: 'Probe', call: 'PROBE', run: true, nemesis: true }, nmanual: { name: 'Probe 2', call: 'PROBE', run: true, nemesis: 'manual' } }, spawn() { g.spawnFighter(1, 'ronin', V(0, 0, -3).clone()); } };
  F.add(probe);
  check('Ein Modus eines Features kann Erzfeinde verlangen', N.records('nprobe') && N.returnsIn('nprobe') && N.records('nmanual') && !N.returnsIn('nmanual') && !N.records('daily') && !N.records('duel'));
  run('nprobe'); N.dueT = 0; N.delay = 0; P.iframeT = 1e6; step(10);
  check('… dort kehrt er zurück', N.out.length === 1 && N.out[0].nemesis === e);
  const [c] = run('nmanual'); N.dueT = 0; N.delay = 0; step(30);
  check('… im Modus „von Hand“ kommt er nur, wenn der Modus ihn ruft', N.out.length === 0 && !N.armed);
  fall(c);
  check('… gemerkt wird der Tod auch dort', N.list.length === 2 && c.nemesis === N.list[1], N.list.length);
  play('duel'); g.standoff.cancel(); step(5);
  F.list.splice(F.list.indexOf(probe), 1); F.cache = Object.create(null); delete F.owner.nprobe; delete F.owner.nmanual; delete g.modes.nprobe; delete g.modes.nmanual; delete g.nprobe;
}

// ---- resetting in the middle of his entrance
{
  run(); N.dueWave = 1; N.delay = 0.5; P.iframeT = 1e6; step(10);
  check('Reset, während er im Anmarsch ist: er kommt in diesem Lauf nicht halb', N.comeT > 0 && N.out.length === 0);
  g.resetArena(); step(2);
  check('… der neue Lauf fängt sauber an', N.comeT < 0 && !N.came && N.out.length === 0 && N.armed);
  N.dueWave = 1; N.delay = 0; step(5);
  const k = N.out[0];
  check('… und in dem kann er wieder kommen', !!k && banner().classList.contains('show'));
  tap('Backspace', 3);
  check('Reset, während er da ist: Kämpfer, Schild und Banner sind weg', N.out.length === 0 && k.disposed && !banner().classList.contains('show') && !document.querySelector('.tag.nemesis') && N.list.length === 2);
  play('duel'); g.standoff.cancel(); step(10);
  check('… in der Physik und der Szene bleibt nichts zurück', g.world.bodies.length === baseBodies && g.scene.children.length <= baseScene + 2, [g.world.bodies.length, baseBodies, g.scene.children.length, baseScene]);
}

// ---- nothing is built in the middle of play: every mark was shown to the graphics card at load
{
  const draw = () => { g.composer.render = realRender; step(1); g.composer.render = () => {}; };
  run(); for (const e of [...g.npcs]) g.removeNpc(e);
  const plain = quiet(g.spawnFighter(1, 'ronin', V(-2, 0, 0).clone()));
  fresh(0, 6); P.iframeT = 1e6; step(3); draw();
  const before = g.renderer.info.programs.length, geo = g.renderer.info.memory.geometries;
  const e = { ...N.list[0], marks: ['head', 'torso', 'armR', 'leg', 'fArmL'] };
  N.data.alive.push(e);
  const k = quiet(N.spawn(e, V(0, 0, 0).clone()));
  const e3 = { ...N.list[0], id: 999, marks: ['uArmR', 'armL'] };
  N.data.alive.push(e3);
  const k3 = quiet(N.spawn(e3, V(2, 0, 0).clone()));
  step(5); draw();
  check('Seine Verbände kosten keinen neuen Shader', g.renderer.info.programs.length === before, [before, g.renderer.info.programs.length]);
  check('… und höchstens zwei Geometrien, die sich alle teilen', g.renderer.info.memory.geometries <= geo + 2 + 12, [geo, g.renderer.info.memory.geometries]);
  check('… er hinkt, wenn sein Bein getroffen war', k.inj.parts.legL >= 0.35 && k.inj.canStand);
  let count = 0; for (const n in k.parts) k.parts[n].traverse((o) => { if (o.isMesh) count++; });
  let base = 0; for (const n in plain.parts) plain.parts[n].traverse((o) => { if (o.isMesh) base++; });
  check('… und höchstens sechs Zeichnungen mehr als ein gewöhnlicher Kämpfer', count <= base + 6, [count, base]);
  // dead and frozen: the marks go with the body, and away with it
  N.data.alive.length = 2;
  k.inj.wound('torso', 9, 'cut', 0); k3.inj.wound('torso', 9, 'cut', 0); step(400); draw();
  check('Auch als erstarrter Toter: kein neuer Shader', g.renderer.info.programs.length === before && !!k.frozen, [before, g.renderer.info.programs.length, !!k.frozen]);
  play('duel'); g.standoff.cancel(); step(10); draw();
  check('Danach ist die Szene wieder so groß wie zuvor', g.world.bodies.length === baseBodies && g.scene.children.length <= baseScene + 2, [g.world.bodies.length, baseBodies, g.scene.children.length, baseScene]);
}

// ---- what is in storage may be anything
{
  const Cls = N.constructor;
  const load = (v) => { if (v === undefined) localStorage.removeItem(KEY); else localStorage.setItem(KEY, typeof v === 'string' ? v : JSON.stringify(v)); return new Cls(g).data; };
  const empty = (d) => d.alive.length === 0 && d.dead.length === 0 && d.habits.total === 0 && d.runs === 0;
  check('Kaputter Spielstand: fängt leer an', ['{kaputt', '[]', '7', 'null', '"x"', { alive: 'nein', dead: 5, habits: 'x', runs: -4 }].every((v) => empty(load(v))));
  const d = load({ runs: 'x', next: null, alive: [null, 5, { name: 7 }, { name: 'A', type: 'drache' }, { name: '  ', type: 'ronin' }, { name: '<<>>', type: 'ronin' },
    { name: '<img src=x onerror=window.__nem=1>', type: 'ronin', weapon: 'kunai', style: 99, level: 99, kills: -3, epi: 'nix', marks: ['uArmR', 'uArmL', 'bogus', 'head', 'head'], know: { n: 'viel' } },
    { name: 'Gut', type: 'oni', weapon: 'kanabo', style: 0, level: 3, kills: 2, epi: 'scar', marks: 'x', know: { n: 30, cuts: { kesaR: 7, nope: 1, tsuki: 0.25 }, thrust: 'a', heavy: 0.5 } }],
  dead: [{ name: 'Alt', type: 'samurai', how: 5 }, 'x'], habits: { names: { kesaR: 'x', nope: 5, tsuki: 3 }, thrust: 1e9, total: 77 } });
  const [m, ok] = d.alive;
  check('Halb kaputter Spielstand: nur was stimmt, wird übernommen', d.alive.length === 2 && d.runs === 0 && d.next === 1 && d.dead.length === 1 && d.dead[0].how === '', d);
  check('… unsinnige Werte werden zurechtgerückt', m.weapon === TYPES.ronin.weapons[0] && m.style === TYPES.ronin.styles.length - 1 && m.level === 5 && m.kills === 0 && m.epi === 'clean' && m.marks.join() === 'uArmR,head' && m.know === null, m);
  check('… was er gelernt hat, auch', ok.know.n === 30 && ok.know.cuts.kesaR === 1 && ok.know.cuts.nope === undefined && ok.know.cuts.tsuki === 0.25 && ok.know.thrust === 0 && ok.know.heavy === 0.5, ok.know);
  check('… die Gewohnheiten des Spielers ebenso', d.habits.total === 3 && d.habits.names.tsuki === 3 && d.habits.names.kesaR === undefined && d.habits.names.nope === undefined && d.habits.thrust === 3, d.habits);
  // such a name is shown as text, never run as markup
  const keep = N.data;
  N.data = d; N.refresh();
  run(); const k = quiet(N.spawn(m, V(0, 0, -3).clone())); step(3);
  N.show('Ein Erzfeind kehrt zurück', m, N.standing(m), N.taunt(m)); await tick();
  check('Ein Name aus dem Spielstand kann kein HTML in die Seite bringen', !$('nem-list').querySelector('img') && !k.labelEl.querySelector('img') && !banner().querySelector('img') && window.__nem === undefined && /^[a-z ]+$/.test(m.name) && $('nem-list').textContent.includes(m.name) && !$('nem-list').textContent.includes('<'), [m.name, $('nem-list').innerHTML.slice(0, 120)]);
  check('… und ein Erzfeind ohne rechten Arm führt die Waffe links', k.severed.has('uArmR') && k.severed.has('fArmR') && k.offHanded && !k.armless && k.weapon.attached);
  play('duel'); g.standoff.cancel(); step(5);
  N.data = keep; N.refresh();
  // no storage at all
  const gi = Storage.prototype.getItem, si = Storage.prototype.setItem, ri = Storage.prototype.removeItem;
  let threw = '';
  try {
    Storage.prototype.getItem = Storage.prototype.setItem = Storage.prototype.removeItem = () => { throw new Error('kein Speicher'); };
    const n2 = new Cls(g); n2.save(); n2.wipe();
    if (!empty(n2.data)) threw = 'nicht leer';
    const [a] = run(); fall(a);
    if (N.list.length !== 3) threw = 'nicht gemerkt: ' + N.list.length;
  } catch (err) { threw = String(err); }
  Storage.prototype.getItem = gi; Storage.prototype.setItem = si; Storage.prototype.removeItem = ri;
  check('Ganz ohne Speicher: läuft, nur eben für diesen Besuch', threw === '', threw);
}

// ---- English: nothing of it stays German
{
  g.progress.wipe();
  const [a] = run(); hurt(a, 'head', 0.4); fall(a);
  const [b] = run(); const k = quiet(N.spawn(N.list[0], V(0, 0, -3).clone())); k.inj.wound('torso', 9, 'cut', 0); step(40);
  hurt(b, 'armL', 0.5); b.sever('fArmL', V(1, 0, 0).clone(), 4); fall(b);
  const e = N.list[0];
  e.know = { n: 40, cuts: { kesaR: 0.6 }, thrust: 0.4, sweep: 0, heavy: 0.3 }; N.refresh();
  run(); const k2 = quiet(N.spawn(e, V(0, 0, -3).clone())); step(3);
  g.i18n.set('en'); g.input.locked = false; step(2); g.menu.toggle(true); await tick();
  const left = [];
  const EPIS = ['arm', 'scar', 'limp', 'marked', 'tough', 'clean', 'patient', 'shadow', 'butcher', 'proud', 'hawk', 'storm'];
  const variants = [{ kills: 0, marks: [] }, { kills: 1, marks: [] }, { kills: 3, marks: [] }, { kills: 1, marks: ['head'] }, { kills: 1, marks: ['fArmL'] }];
  const heads = ['Ein Erzfeind kehrt zurück', 'Ein Erzfeind ist geboren', 'Dein Erzfeind wird stärker', 'Erzfeind besiegt'];
  for (let i = 0; i < EPIS.length; i++) {
    const v = { ...e, ...variants[i % variants.length], epi: EPIS[i] };
    N.show(heads[i % heads.length], v, i % 2 ? N.standing(v) : i % 4 ? 'Er wird sich an dich erinnern' : '+120 Ehre', N.taunt(v)); await tick();
    left.push(...german(banner()));
  }
  for (const kn of [null, { n: 40, cuts: {}, thrust: 0, sweep: 0, heavy: 0 }, { n: 40, cuts: { shomen: 0.5, age: 0.3 }, thrust: 0.5, sweep: 0.5, heavy: 0.5 }, { n: 40, cuts: {}, thrust: 0.1, sweep: 0.1, heavy: 0.1 }]) {
    e.know = kn; N.refresh(); await tick();
    left.push(...german($('nemesis')));
  }
  left.push(...german(k2.labelEl));
  g.callout('ERZFEIND BESIEGT!', null, 'parry'); await tick();
  check('Englisch: Abschnitt, Banner, Schild und Ruf sind übersetzt', left.length === 0 && $('callouts').lastChild.textContent === 'NEMESIS DEFEATED!' && $('nemesis').textContent.includes('Nemeses') && k2.labelEl.textContent.includes('the One-Armed') && $('goals').textContent.includes('Defeat a nemesis') && $('goals').textContent.includes('Defeat 3 nemeses'), [...new Set(left)].slice(0, 10).concat($('callouts').lastChild.textContent));
  check('… die Zeile zum Gelernten auch', $('nem-list').textContent.includes('Knows no favourite cut of yours') && $('nem-count').textContent === '· 1 alive · 1 defeated', [$('nem-list').textContent.slice(0, 200), $('nem-count').textContent]);
  const card = g.menu.el.querySelector('.card').getBoundingClientRect(), box = $('nemesis').getBoundingClientRect();
  check('Im Dōjō passt der Abschnitt in die Karte', box.left >= card.left && box.right <= card.right && box.width > 200 && [...$('nem-list').querySelectorAll('.nem')].every((n) => n.scrollWidth <= n.clientWidth + 1), [box.left, box.right, card.left, card.right]);
  g.i18n.set('de'); await tick();
  check('Zurück auf Deutsch steht es wieder deutsch da', $('nemesis').textContent.includes('Erzfeinde') && k2.labelEl.textContent.includes('der Einarmige'), $('nemesis').textContent.slice(0, 80));
  g.menu.toggle(false); g.input.locked = true;
}

// ---- nothing written to the page or to storage while nothing happens
{
  run(); N.dueWave = 1; N.delay = 0; P.iframeT = 1e6; step(10);
  for (const e of g.npcs) quiet(e);
  step(330);                                      // (the banner has gone)
  let writes = 0;
  const si = Storage.prototype.setItem; Storage.prototype.setItem = function (...a) { writes++; return si.apply(this, a); };
  const mo = new MutationObserver((l) => { muts += l.length; }); let muts = 0;
  mo.observe($('nemesis'), { subtree: true, childList: true, characterData: true, attributes: true });
  mo.observe(banner(), { subtree: true, childList: true, characterData: true, attributes: true });
  const tagHtml = N.out[0].labelEl.querySelector('.nm').innerHTML;
  step(300); await tick();
  mo.disconnect(); Storage.prototype.setItem = si;
  check('Im laufenden Kampf schreibt das System nichts in die Seite und nichts in den Speicher', muts === 0 && writes === 0 && N.out[0].labelEl.querySelector('.nm').innerHTML === tagHtml, [muts, writes]);
}
play('duel'); g.standoff.cancel(); step(10);
check('Am Ende ist alles in Ordnung und nichts zurückgeblieben', sane() === '' && g.world.bodies.length === baseBodies && N.out.length === 0, [sane(), g.world.bodies.length, baseBodies]);
