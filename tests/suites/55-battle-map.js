// A battle on whatever map is loaded (56 and 57 run this again on the cliff and on the bridge): the lines fit the
// place, the fight comes to a decision, and nobody is lost on the way.
const B = g.battle;
begin(); step(10);
g.enemyType = 'ronin';
play('duel'); g.standoff.cancel(); step(10);
const baseBodies = g.world.bodies.length;
const side = (t) => g.npcs.filter((k) => k.team === t && !k.dead && !k.counted && !k.bRout && !k.disposed);
const { MAPS } = await import('/src/maps.js');
const narrow = !!MAPS[g.map].swap?.rider;

play('battle'); P.iframeT = 1e9;
for (let i = 0; i < 80 && B.queue.length; i++) step(1);
step(60);
const n = B.size[0];
check(`${g.map}: die Reihen stehen vollzählig`, B.phase === 'muster' && side(0).length === n - 1 && side(1).length === n && n === (narrow ? 10 : 12), [B.phase, side(0).length, side(1).length, n]);
check(`${g.map}: jeder Platz hat Boden unter sich und Abstand zum Rand`, [0, 1].every((t) => B.slots[t].length >= n && B.slots[t].every((s) => g.arena.inside(s.x, s.z, 0.8) && g.arena.solidAt(s.x, s.z) && !g.arena.nearEdge(s.x, s.z, 1.2) && g.spotFree(s.x, s.z))), B.slots.map((l) => l.length));
check(`${g.map}: alle stehen, keiner ist gestürzt`, g.npcs.every((k) => k.state === 'active' && !k.fell && Math.abs(k.core.position.y - (k.mountH || 0) - 0.98) < 0.5) && sane() === '', sane());
{
  const z0 = Math.min(...side(0).map((k) => k.core.position.z)), z1 = Math.max(...side(1).map((k) => k.core.position.z));
  check(`${g.map}: zwischen den Reihen liegt freies Feld`, z0 > 4 && z1 < -4 && z0 - z1 >= 8.5, [z1, z0]);
  const wide = Math.max(...g.npcs.map((k) => Math.abs(k.core.position.x))), deep = Math.max(...g.npcs.map((k) => Math.abs(k.core.position.z)));
  if (narrow) check('Auf der Brücke stehen die Reihen längs: schmal und tief', wide <= 3.7 && deep - z0 >= 2.5 && z0 >= 8.5, [wide, deep, z0]);
  else check(`${g.map}: die Reihen stehen quer über den Platz`, wide >= 4 && wide > (deep - z0), [wide, deep, z0]);
  check(`${g.map}: die Feldzeichen stehen auf dem Platz`, B.flags.length === 4 && B.flags.every((f) => g.arena.inside(f.position.x, f.position.z, 0.5)), B.flags.map((f) => [f.position.x, f.position.z]));
}
{
  const num = B.number; B.number = 6; const r = B.roster(1).map((x) => x[0]); B.number = num;
  check(narrow ? 'Auf der Brücke reitet niemand' : `${g.map}: in späteren Schlachten reiten zwei`, r.filter((x) => x === 'rider').length === (narrow ? 0 : 2), r);
}

// let them fight it out (the player stands by, untouchable); if it drags on, the enemy loses men until it is decided
let bad = '', frames = 0;
for (; frames < 5400 && !B.outcome && !bad; frames++) {
  step(1);
  if (frames % 20 === 0) bad = sane();
  if (frames > 2400 && frames % 120 === 0 && B.phase === 'fight') { const e = side(1)[0]; if (e) e.inj.wound('torso', 9, 'cut', 0); }
}
check(`${g.map}: die Schlacht kommt zu einer Entscheidung, und unterwegs geht niemand verloren`, (B.outcome === 'won' || B.outcome === 'lost') && bad === '', [B.outcome, frames, bad]);
check(`${g.map}: sie endet durch Flucht, nicht am letzten Mann`, B.broken >= 0 && (B.fled > 0 || g.npcs.some((k) => k.bRout)), [B.broken, B.fled]);
for (let i = 0; i < 700 && !bad; i++) { step(1); if (i % 20 === 0) bad = sane(); }
check(`${g.map}: danach geht es weiter (nächste Schlacht oder neuer Lauf)`, bad === '' && B.on && (B.phase === 'muster' || B.phase === 'fight') && !g.runOver, [bad, B.phase, B.number]);
play('duel'); g.standoff.cancel(); step(30);
check(`${g.map}: zurück im Duell ist nichts zurückgeblieben`, !B.on && g.world.bodies.length === baseBodies && sane() === '', [g.world.bodies.length, baseBodies, sane()]);
