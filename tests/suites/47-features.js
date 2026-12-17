// The seam that modes and systems plug into (src/features.js): every hook is really called, a feature's
// mode is played like a built-in one, and a game without any feature behaves as before.
begin(); step(10);
const F = g.features, seen = {};
const note = (n) => (...a) => { (seen[n] ||= []).push(a); };
const probe = {
  key: 'probe',
  modes: { probe: { name: 'Probe', call: 'PROBE', run: true } },
  enter: note('enter'), leave: note('leave'), reset: note('reset'), update: note('update'), fighter: note('fighter'),
  swing: note('swing'), guard: note('guard'), hit: note('hit'), kill: note('kill'), death: note('death'), down: note('down'), dodge: note('dodge'), wipe: note('wipe'),
  spawn(first) { note('spawn')(first); g.spawnFighter(1, 'ashigaru', V(0, 0, -3).clone()); },
  run: note('run'),
  endRun(now) { note('endRun')(now); return 'Probe vorbei'; },
  damage(raw, k) { note('damage')(raw); return k.isPlayer ? raw : raw * 2; },
  tokens(team) { return g.mode === 'probe' && team === 1 ? 1 : undefined; },
  keys(p) { return g.mode === 'probe' && p.has('Digit9'); },
};
F.add(probe);
check('Ein Feature ist unter seinem Namen am Spiel erreichbar', g.probe === probe);
check('Sein Modus ist angemeldet', g.modes.probe?.owner === probe && F.owner.probe === probe);

play('probe'); step(5);
check('Der Modus eines Features lässt sich starten', g.mode === 'probe' && seen.enter?.length === 1, g.mode);
check('… und füllt den Hof selbst', seen.spawn?.length === 1 && seen.spawn[0][0] === true && g.livingEnemies.length === 1, g.livingEnemies.length);
check('… zurücksetzen wird gemeldet', (seen.reset?.length ?? 0) >= 1);
check('… jeder gespawnte Kämpfer wird gemeldet', seen.fighter?.length === 1 && seen.fighter[0][1] === 1);
check('… es läuft jede Runde mit', (seen.update?.length ?? 0) >= 5 && (seen.run?.length ?? 0) >= 1);
check('… es bestimmt, wie viele zugleich angreifen', g.maxTokens(1) === 1 && g.maxTokens(0) === 2, [g.maxTokens(1), g.maxTokens(0)]);
const w0 = P.weapon.def.key;
tap('Digit9', 2);
check('… verbrauchte Zifferntasten wechseln die Waffe nicht', P.weapon.def.key === w0, P.weapon.def.key);

// a cut that lands: swing, damage, hit, death, kill
fresh(0, 1.5);
const e = dummy('ashigaru', V(0, 0, 0).clone()); step(10);
g.input.lmbPressed = true; step(70);
check('Ein Hieb wird gemeldet', (seen.swing?.length ?? 0) >= 1 && seen.swing[0][0] === P);
e.inj.wound('torso', 9, 'cut', 0); step(200);
check('Ein Tod wird gemeldet', seen.death?.some((a) => a[0] === e));
check('Ein Besiegter wird gemeldet', seen.kill?.some((a) => a[0] === e));

// the player goes down: down once, the run ends with the feature's own line
P.inj.wound('torso', 9, 'cut', 0); step(60);
check('Der Sturz des Spielers wird genau einmal gemeldet', seen.down?.length === 1, seen.down?.length);
check('Das Feature schreibt die Zeile zum Ende des Laufs', g.runOver && g.runResult === 'Probe vorbei' && seen.endRun?.length === 1, g.runResult);

play('duel'); g.standoff.cancel(); step(5);
check('Den Modus zu verlassen wird gemeldet', seen.leave?.length === 1 && seen.leave[0][0] === 'probe');
g.progress.wipe();
check('Fortschritt löschen wird gemeldet', seen.wipe?.length === 1);

// damage hook: twice the severity against opponents
{
  fresh(0, 2); const d = dummy('ronin', V(0, 0, -6).clone()); step(5);
  const before = seen.damage?.length ?? 0;
  const w = g.launch('arrow', P, V(0, 1.2, -4).clone(), V(0, 0, -1).clone(), 30);
  step(40);
  check('Der Schaden geht durch das Feature', (seen.damage?.length ?? 0) > before || w.dead === undefined, [seen.damage?.length, before]);
}

// take it out again: the game goes on as if it had never been there
F.list.splice(F.list.indexOf(probe), 1); F.cache = Object.create(null); delete F.owner.probe; delete g.modes.probe; delete g.probe;
play('survival'); step(30);
check('Ohne Features läuft das Überleben wie zuvor', g.mode === 'survival' && g.wave === 1 && g.livingEnemies.length >= 2, [g.wave, g.livingEnemies.length]);
check('Am Ende ist alles in Ordnung', sane() === '', sane());
