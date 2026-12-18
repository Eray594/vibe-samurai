// The Rōnin-Reise plays on whichever map is loaded (63 and 64 run the same on the cliff and on the bridge):
// everybody is put where one can stand, an ambush comes from more than one side, a whole journey runs through.
begin(); play('duel'); g.standoff.cancel(); step(10);
const baseBodies = g.world.bodies.length;
play('journey'); step(5);
const J = g.journey, where = g.map;
const foes = () => g.npcs.filter((e) => e.team === 1 && !e.counted);
const killAll = () => { for (const e of g.npcs) if (e.team === 1 && !e.dead) e.inj.wound('torso', 9, 'cut', 0); };
const goto = (node) => {
  const R = J.road, t = J.trip, path = [];
  let n = node;
  for (let r = node.row - 1; r >= 0; r--) { n = R.rows[r].find((x) => x.next.includes(n.id)); path.unshift(n.id); }
  t.path = path; t.at = path.length ? path[path.length - 1] : -1; t.node = node.id; J.hold = false;
  g.resetArena(); step(3); g.standoff.cancel();
  return node;
};
const placed = () => foes().every((e) => { const q = e.getPos(); return g.arena.inside(q.x, q.z, 0.3) && g.arena.solidAt(q.x, q.z) && g.spotFree(q.x, q.z); });
J.start(12345); step(3);
for (const kind of ['duel', 'skirmish', 'daimyo']) {
  goto(J.road.nodes.find((n) => n.kind === kind));
  check(`${where}: ${kind} – alle stehen, wo man stehen kann`, J.phase === 'fight' && foes().length >= 1 && placed() && sane() === '', [foes().length, sane()]);
}
{
  // the last act's ambush: five of them
  const node = goto([...J.road.nodes].reverse().find((n) => n.kind === 'ambush'));
  const pp = P.getPos(), list = foes();
  const angs = list.map((e) => { const q = e.getPos(); return Math.atan2(q.x - pp.x, q.z - pp.z); }).sort((a, b) => a - b);
  let gap = 0;
  for (let i = 0; i < angs.length; i++) gap = Math.max(gap, i ? angs[i] - angs[i - 1] : angs[0] + Math.PI * 2 - angs[angs.length - 1]);
  check(`${where}: Hinterhalt – ${3 + node.act} Gegner, auf festem Grund, keiner direkt am Spieler`, list.length === 3 + node.act && placed() && list.every((e) => e.getPos().distanceTo(pp) > 3), list.length);
  check(`${where}: … sie kommen von mehr als einer Seite`, gap < Math.PI * 1.3 && list.some((e) => e.getPos().z < pp.z - 2) && list.some((e) => e.getPos().z > pp.z + 2), [gap, list.map((e) => Math.round(e.getPos().z))]);
  if (where === 'bridge') check('bridge: … aus beiden Toren', list.some((e) => e.getPos().z < -15) && list.some((e) => e.getPos().z > 15), list.map((e) => Math.round(e.getPos().z)));
}
for (const seed of [7, 2024]) {
  J.start(seed); step(3);
  let n = 0, seedR = seed, stuck = '';
  const rnd = () => { seedR = (seedR * 1664525 + 1013904223) >>> 0; return seedR / 4294967296; };
  while (!J.trip.done && n++ < 900 && !stuck) {
    if (J.panel === 'road') tap('Digit' + (1 + Math.floor(rnd() * J.opts.length)), 3);
    else if (J.panel === 'visit') { tap('Digit' + (1 + Math.floor(rnd() * 3)), 3); if (J.panel === 'visit' && rnd() < 0.5) tap('Enter', 3); }
    else if (J.phase === 'perk') tap('Digit' + (1 + Math.floor(rnd() * 3)), 3);
    else if (J.phase === 'fight' || J.phase === 'breath' || J.phase === 'ext') { P.iframeT = 99; g.standoff.cancel(); if (P.fell || !g.arena.solidAt(P.core.position.x, P.core.position.z)) stuck = 'der Spieler ist gefallen'; killAll(); step(20); }
    else stuck = `${J.phase}/${J.panel}`;
    if (!stuck && n % 10 === 0) stuck = sane();
  }
  check(`${where}: eine ganze Reise (Siegel ${seed}) bis zum gefallenen Daimyō`, J.trip.done && J.panel === 'end' && !stuck && J.trip.path.length === J.road.stages, [stuck, n, J.trip.path.length, J.road.stages]);
}
play('duel'); g.standoff.cancel(); step(30);
check(`${where}: danach ist nichts zurückgeblieben`, g.world.bodies.length === baseBodies && !visible($('journey')) && sane() === '', [g.world.bodies.length, baseBodies, sane()]);
