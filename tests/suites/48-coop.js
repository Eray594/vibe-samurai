// Koop (src/coop.js): a second human at the player's side. Player 2 is steered here by writing into his input
// (`g.coop.input.sim`, the codes held) and through a gamepad that is only pretended (navigator.getGamepads).
begin(); step(10);
const c = g.coop, sim = c.input.sim;
const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
let pads = [];
Object.defineProperty(navigator, 'getGamepads', { value: () => pads, configurable: true });
const plug = () => { pads = [pad]; dispatchEvent(new Event('gamepadconnected')); };
const unplug = () => { pads = []; };
const btn = (i, on = true) => { pad.buttons[i].pressed = on; };
const hold = (code, frames) => { sim.add(code); step(frames); sim.delete(code); };
const joinKeys = () => { hold('Join', 2); step(3); };
const leaveKeys = () => { hold('Join', 70); step(3); };
/** One opponent who does nothing, and no other (player 2 stays). */
const foe = (type, x, z) => { for (const e of [...g.npcs]) if (e.team === 1) g.removeNpc(e); const e = g.spawnFighter(1, type, V(x, 0, z)); e.brain.update = () => {}; return e; };
const put = (k, x, z, yaw = 0) => { k.resetTo(V(x, 0, z), yaw); (k === P ? ctl : c.ctl2).reset(); };
const fell = (k) => { k.inj.parts.legR = 1; k.inj.parts.legL = 1; };          // (down, not dead)
const isDown = (k) => k.dead || (k.state === 'ragdoll' && !k.inj.canStand);
const far = (a, b) => { const p = a.getPos(), q = b.getPos(); return Math.hypot(p.x - q.x, p.z - q.z); };
const onScreen = (k) => { g.camera.updateMatrixWorld(true); const p = k.getPos(); p.y += 0.3; p.project(g.camera); return p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1; };
const said = (t) => [...$('callouts').children].some((e) => e.textContent === t);
const baseBodies = (() => { play('duel'); g.standoff.cancel(); step(10); return g.world.bodies.length; })();
const baseScene = g.scene.children.length;

// ---------------------------------------------------------------- nobody there: the game is as it was
play('survival'); step(30);
check('Ohne zweiten Spieler: Koop ist aus', !c.active && c.p2 === null && !c.joined);
check('… die Menschen im Hof: nur Spieler 1', c.humans.length === 1 && c.humans[0] === P);
check('… nichts von Koop ist zu sehen', !visible($('coop')) && !visible($('coop-ring')));
check('… die Kamera ist die des Spiels', c.camera(1 / 60) === false && c.dist === 3.9);
check('… es greifen so viele zugleich an wie immer', g.maxTokens(1) === 2, g.maxTokens(1));
check('… ohne Gamepad wird auch kein Hinweis gezeigt', c.el.className === '', c.el.className);
{
  const before = g.npcs.length;
  K.add('ArrowUp'); K.add('Comma'); K.add('Period'); press('Enter'); step(20); K.clear();
  check('… die Pfeiltasten allein holen niemanden ins Spiel', !c.joined && g.npcs.length === before);
}

// ---------------------------------------------------------------- a gamepad: the hint, joining, leaving
plug(); step(3);
check('Gamepad angeschlossen: ein Hinweis, dass Spieler 2 beitreten kann', c.el.className === 'hint' && visible($('coop')) && $('coop').textContent.includes('Spieler 2 tritt bei'), c.el.className);
play('duel'); g.standoff.cancel(); step(5);
check('… nicht im Duell', c.el.className === '', c.el.className);
btn(0); step(3); btn(0, false); step(3);
check('Im Duell kann niemand beitreten', !c.joined && !c.active);
play('survival'); step(10);
const n0 = g.npcs.length, b0 = g.world.bodies.length, s0 = g.scene.children.length;
btn(9); step(2);
check('Eine Taste am Gamepad: Spieler 2 tritt bei', c.joined && c.active && c.via === 'pad' && said('SPIELER 2 TRITT BEI'), [c.joined, c.active, c.via]);
btn(9, false); step(20);
let q = c.p2;
check('… als Mensch auf der Seite des Spielers', q.human && q.team === 0 && !q.isPlayer && g.npcs.includes(q) && g.fighters.includes(q));
check('… er steht neben Spieler 1', far(P, q) < 2.5 && q.state === 'active', far(P, q));
check('… die Menschen im Hof: beide', c.humans.length === 2 && c.humans[0] === P && c.humans[1] === q);
check('… seine Tafel ist da, der Hinweis weg', c.el.className === 'on' && visible(document.querySelector('#coop .panel')) && !visible(document.querySelector('#coop .hint')));
check('… über ihm steht sein Name', q.labelEl?.classList.contains('p2') && q.labelEl.textContent.includes('Spieler 2'), q.labelEl?.className);
check('… die Taste zum Beitreten war kein Sprung', !q.airborne);
check('… einer mehr darf zugleich angreifen', g.maxTokens(1) === 3 && g.maxTokens(0) === 2, [g.maxTokens(1), g.maxTokens(0)]);
check('… er nimmt den Verbündeten keinen Angriff weg', g.attackTokens(0) === 0);

// steering by the stick, relative to player 1's camera
foe('ashigaru', 0, -11.5); fresh(0, 4); put(q, 2, 4); step(5);
{
  const x0 = q.getPos().x;
  pad.axes[0] = 1; step(50); pad.axes[0] = 0; step(10);
  check('Der Stick nach rechts: Spieler 2 läuft nach rechts (von der Kamera aus)', q.getPos().x > x0 + 1.5, q.getPos().x - x0);
  const z0 = q.getPos().z;
  ctl.yaw = Math.PI / 2; step(2);                       // player 1 turns the camera: "up" is now towards −x
  const x1 = q.getPos().x;
  pad.axes[1] = -1; step(50); pad.axes[1] = 0; step(10);
  check('… dreht Spieler 1 die Kamera, steuert Spieler 2 nach ihr', q.getPos().x < x1 - 1.5 && Math.abs(q.getPos().z - z0) < 1, [q.getPos().x - x1, q.getPos().z - z0]);
  ctl.yaw = 0;
}
// leaving: Start held
btn(9); step(30);
check('Start kurz gehalten: er ist noch da', c.joined && c.active);
step(45); btn(9, false); step(5);
check('Start eine Sekunde gehalten: Spieler 2 geht', !c.joined && !c.active && c.p2 === null);
check('… sein Kämpfer ist sauber entfernt', q.disposed && !g.npcs.includes(q) && !g.fighters.includes(q) && q.labelEl === undefined || q.labelEl === null || !q.labelEl?.isConnected, [q.disposed, g.npcs.includes(q)]);
check('… die Menschen im Hof: wieder nur Spieler 1', c.humans.length === 1 && c.humans[0] === P);
check('… es greifen wieder so viele an wie allein', g.maxTokens(1) === 2, g.maxTokens(1));
step(240);
check('… die Kamera ist ohne Sprung wieder die des Spiels', c.camera(1 / 60) === false && c.dist === 3.9, c.dist);
// the pad goes away
btn(0); step(2); btn(0, false); step(10);
check('Wieder beigetreten (irgendeine Taste)', c.active && c.p2 !== q);
q = c.p2;
unplug(); step(3);
check('Gamepad getrennt: Spieler 2 ist fort', !c.joined && !c.active && q.disposed);
check('… und ohne Gamepad kein Hinweis mehr', c.el.className === '', c.el.className);

// ---------------------------------------------------------------- the keyboard set, friendly fire, enemies
joinKeys();
q = c.p2;
check('Die Taste + : Spieler 2 tritt mit den Pfeiltasten bei', c.active && c.via === 'keys' && !!q);
step(20);
foe('ashigaru', 0, -11.5); fresh(0, 4); put(q, 3, 4); step(5);
{
  const z0 = q.getPos().z;
  K.add('ArrowUp'); step(50); K.delete('ArrowUp'); step(10);
  check('Pfeil nach oben: Spieler 2 läuft nach vorn', q.getPos().z < z0 - 1.5, q.getPos().z - z0);
  const p1 = P.getPos();
  check('… Spieler 1 bleibt dabei stehen', Math.hypot(p1.x, p1.z - 4) < 0.6, [p1.x, p1.z]);
}
check('Die Klinge von Spieler 2 kann Spieler 1 nicht treffen (und umgekehrt)',
  (q.weapon.body.collisionFilterMask & P.core.collisionFilterGroup) === 0 && (P.weapon.body.collisionFilterMask & q.core.collisionFilterGroup) === 0);
{
  const e = g.npcs.find((k) => k.team === 1);
  check('… die Klingen der Gegner treffen ihn', (e.weapon.body.collisionFilterMask & q.core.collisionFilterGroup) !== 0);
  // a real cut at player 1 standing right in front of him
  fresh(0, 4); put(q, 0, 5.1, 0); step(10);
  for (let i = 0; i < 4; i++) { hold('LMB', 3); step(45); }
  check('Hiebe von Spieler 2 verletzen Spieler 1 nicht', !P.inj.status().length && P.state === 'active', P.inj.status());
  put(q, 0, 2.9, Math.PI); fresh(0, 4); step(5);
  for (let i = 0; i < 4; i++) { g.input.lmbPressed = true; step(48); }
  check('… und die von Spieler 1 ihn nicht', !q.inj.status().length && q.state === 'active', q.inj.status());
  // thrown things
  fresh(0, 4); put(q, 0, 7, 0); step(5);
  g.throwKunai(q, P, 0, 0); step(40);
  check('… auch sein Kunai nicht', !P.inj.status().length);
  // an opponent's arrow does
  put(q, 5, 0); step(5);
  const w = g.launch('arrow', e, V(5, 1.2, -2), V(0, 0, 1), 30);
  q.iframeT = 0; q.inj.armor = 0;                 // (no plate in the way: this is about whose arrow it is, not about armour)
  g.bodyHit(w, q.core.hs, { other: q.core, shape: q.core.shapes[1], wshape: { hsPart: 'blade' }, point: V(5, 1.2, -0.14), rel: V(0, 0, 30), speed: 30 });
  step(5);
  check('Der Pfeil eines Gegners trifft Spieler 2', q.inj.parts.torso > 0.05, [q.inj.parts, w.dead]);
  q.inj.reset(); q.clearWounds(); c.share();
}
{
  // who is nearer is attacked
  for (const e of [...g.npcs]) if (e.team === 1) g.removeNpc(e);
  fresh(-9, 0); put(q, 8, 0); step(3);
  const e = g.spawnFighter(1, 'ronin', V(8, 0, -4)); P.iframeT = 99; q.iframeT = 99;
  step(90);
  check('Gegner gehen auf Spieler 2 los, wenn er näher steht', e.brain.target === q, e.brain.target?.name);
  put(q, -9, 6); fresh(7, -1); P.iframeT = 99; q.iframeT = 99; step(120);
  check('… und auf Spieler 1, wenn der näher steht', e.brain.target === P, e.brain.target?.name);
  P.iframeT = 0; q.iframeT = 0;
}

// ---------------------------------------------------------------- his aim, his cuts, his kills
{
  fresh(-9, 6); put(q, 4, 4); step(3);
  const e = foe('ashigaru', 4, 1.2); step(30);
  check('Sein Ziel findet sich von selbst, wenn ein Gegner nah ist', c.ctl2.lock === e);
  const e2 = g.spawnFighter(1, 'ashigaru', V(6.5, 0, 2.5)); e2.brain.update = () => {}; step(30);
  check('… und bleibt beim ersten', c.ctl2.lock === e);
  hold('Target', 2); step(3);
  check('Die Zieltaste nimmt den nächsten', c.ctl2.lock === e2);
  g.removeNpc(e2); step(40);
  check('… ist der fort, wieder der andere', c.ctl2.lock === e);
  const yawTo = Math.atan2(-(e.getPos().x - q.getPos().x), -(e.getPos().z - q.getPos().z));
  check('… und er steht ihm zugewandt', Math.abs(Math.atan2(Math.sin(q.yawActual - yawTo), Math.cos(q.yawActual - yawTo))) < 0.5, [q.yawActual, yawTo]);
  check('… „Ziel erfasst“ steht auf seiner Tafel', document.querySelector('#coop .tl').textContent.includes('Ziel erfasst'), document.querySelector('#coop .tl').textContent);
  const kills = g.kills, honor = g.progress.honor;
  let swings = 0; const sw = c.ctl2.runner;
  for (let i = 0; i < 40 && !e.counted; i++) { hold('LMB', 3); step(40); if (sw.busy) swings++; }
  check('Spieler 2 schlägt einen Gegner nieder', e.counted && (e.dead || !e.inj.canStand), [e.inj.parts, swings]);
  check('… das zählt für den Lauf und bringt Ehre', g.kills === kills + 1 && g.progress.honor > honor, [g.kills, kills, g.progress.honor, honor]);
  // running lets go of the target
  const e3 = foe('ashigaru', 4, 1.2); put(q, 4, 4); step(30);
  check('Ein neues Ziel nach dem Sieg', c.ctl2.lock === e3);
  sim.add('KeyS'); sim.add('ShiftLeft'); step(40);
  check('Im Sprint lässt das Ziel los (er kann sich abwenden)', c.ctl2.lock === null && q.sprinting, [!!c.ctl2.lock, q.sprinting]);
  sim.clear(); step(5);
}
{
  // weapon, guard, jump, bandage
  put(q, 4, 4); foe('ashigaru', 0, -11.5); step(10);
  hold('WeaponNext', 2); step(3);
  check('Spieler 2 wechselt seine Waffe', q.weapon.def.key === 'wakizashi' && c.weapon2 === 'wakizashi', q.weapon.def.key);
  hold('WeaponPrev', 2); step(3);
  sim.add('RMB'); step(20);
  check('Spieler 2 hebt die Deckung', q.guarding);
  sim.delete('RMB'); step(5);
  hold('Space', 2); step(8);
  check('Spieler 2 springt', q.airborne);
  step(60);
  q.inj.wound('armL', 0.5, 'cut', 0); q.inj.bleeding = 0.6; step(20);
  const h0 = c.ctl2.heals;
  check('Seine Wunden stehen auf seiner Tafel', document.querySelector('#coop .st').textContent !== 'Unverletzt', document.querySelector('#coop .st').textContent);
  hold('Aid', 2); step(20);
  check('Spieler 2 versorgt seine Wunden', c.ctl2.heals === h0 - 1 && q.inj.bleeding < 0.2, [c.ctl2.heals, q.inj.bleeding]);
  check('… die Verbände auf seiner Tafel werden weniger', document.querySelector('#coop .tl').textContent.includes(`Verbände ${h0 - 1}`), document.querySelector('#coop .tl').textContent);
  const ph = ctl.heals;
  hold('Aid', 2); step(20);
  check('… unverletzt verbraucht er keinen, und die von Spieler 1 bleiben seine', c.ctl2.heals === h0 - 1 && ctl.heals === ph);
}

// ---------------------------------------------------------------- the camera keeps both in the picture
{
  foe('ashigaru', 0, -11.5); fresh(0, 3); ctl.pitch = -0.2; put(q, 0.5, 2); step(120);
  const near = c.dist;
  check('Kamera: stehen beide beisammen, bleibt sie nah', near < 4.6 && c.camera(1 / 60) === true, near);
  for (const [name, x, z] of [['rechts', 5.5, 3], ['links', -5.5, 3], ['hinter Spieler 1', 0.5, 8.5], ['schräg hinten', 4, 7], ['weit vorn', 1, -6]]) {
    fresh(0, 3); ctl.pitch = -0.2; put(q, x, z); step(200);
    check(`Kamera: Spieler 2 ${name} ist im Bild, Spieler 1 auch`, onScreen(q) && onScreen(P), [c.dist.toFixed(2), c.need.toFixed(2)]);
  }
  check('Kamera: sie ist dafür zurückgewichen, aber nie weiter als erlaubt', c.dist > near + 1 || c.dist <= 9.51, c.dist);
  // no jump from one frame to the next when he suddenly stands far off
  fresh(0, 3); put(q, 0.5, 2); step(120);
  put(q, 7, 3); let worst = 0; const cp = g.camera.position.clone();
  for (let i = 0; i < 120; i++) { step(1); worst = Math.max(worst, cp.distanceTo(g.camera.position)); cp.copy(g.camera.position); }
  check('Kamera: sie gleitet, sie springt nicht', worst < 0.35, worst);
  // strayed: fetched back
  fresh(0, -6); put(q, 3, 11); step(60);
  check('Weit außerhalb des Bilds: zunächst bleibt er, wo er ist', far(P, q) > 9, far(P, q));
  step(200);
  check('… nach drei Sekunden steht er wieder bei Spieler 1', far(P, q) < 2.5 && q.state === 'active' && sane() === '', [far(P, q), sane()]);
  check('… mit der Waffe in der Hand', q.weapon.attached && q.weapon.body.position.distanceTo(q.core.position) < 2.5);
}

// ---------------------------------------------------------------- down and up again
play('skirmish'); step(10); q = c.p2;
check('Gefecht: Spieler 2 ist nach dem Wechsel des Modus wieder da', c.active && !!q && !q.disposed && q.state === 'active');
{
  foe('ashigaru', 0, -11.5); fresh(0, 4); put(q, 6, 4); step(5);
  const heals = c.ctl2.heals;
  fell(q); step(200);
  check('Spieler 2 am Boden: er liegt, lebt, und es wird gemeldet', isDown(q) && !q.dead && q.state === 'ragdoll');
  check('… er kriecht nicht davon', !q.crawling && Math.hypot(q.getPos().x - 6, q.getPos().z - 4) < 2, [q.crawling, q.getPos().x, q.getPos().z]);
  check('… die Menschen, die stehen: nur Spieler 1', c.humans.length === 1 && c.humans[0] === P);
  check('… der Ring zeigt, wo er liegt, und was zu tun ist', visible($('coop-ring')) && $('coop-ring').textContent.includes('E halten'), $('coop-ring').textContent);
  check('… auf seiner Tafel steht es', document.querySelector('#coop .st').textContent === 'Am Boden', document.querySelector('#coop .st').textContent);
  check('… nur noch so viele Angreifer wie allein', g.maxTokens(1) === 2, g.maxTokens(1));
  check('… er ist nicht unter die Toten geräumt', !g.corpses.includes(q) && g.npcs.includes(q));
  K.add('KeyE'); step(200);
  check('E aus der Ferne gehalten hilft nicht', isDown(q) && c.reviveT === 0, c.reviveT);
  K.clear();
  const at = q.getPos(); fresh(at.x + 1, at.z); step(3);
  K.add('KeyE'); step(60);
  check('Daneben E halten: der Ring füllt sich', c.reviveT > 0.8 && c.reviveT < 1.2 && isDown(q), c.reviveT);
  K.clear(); step(120);
  check('… losgelassen läuft er wieder leer', c.reviveT === 0 && isDown(q), c.reviveT);
  K.add('KeyE'); step(140);
  check('… nach zweieinhalb Sekunden ist noch nichts geschehen, was nicht soll', isDown(q), c.reviveT);
  step(20); K.clear(); step(5);
  check('… dann steht Spieler 2 wieder', !isDown(q) && q.state === 'active' && c.p2 === q && said('WIEDER AUF DEN BEINEN'), [q.state, q.dead]);
  check('… geschwächt, mit heilen Beinen und seinen Verbänden', Math.abs(q.inj.blood - 0.7) < 0.05 && q.inj.parts.legR === 0 && c.ctl2.heals === heals, [q.inj.blood, c.ctl2.heals, heals]);
  check('… der Ring ist weg', !visible($('coop-ring')));
  step(30);
  check('… er zählt wieder mit und hat sein Namensschild', !q.counted && !!q.labelEl?.isConnected && c.humans.length === 2 && g.maxTokens(1) === 3, [q.counted, c.humans.length]);
  sim.add('KeyD'); step(40); sim.clear();
  check('… und lässt sich wieder steuern', Math.hypot(q.core.velocity.x, q.core.velocity.z) > 1 || far(P, q) > 2);
}
{
  // player 1 down, player 2 helps; the camera follows who stands
  foe('ashigaru', 0, -11.5); fresh(-6, 2); put(q, 5, 2); step(5);
  const ph = ctl.heals = 1;
  P.inj.wound('torso', 9, 'cut', 0); step(120);
  check('Spieler 1 tot, Spieler 2 steht: kein Ende, kein Neuversuch', P.dead && g.playerDownT === 0 && !$('death').classList.contains('show'));
  check('… die Menschen, die stehen: nur Spieler 2', c.humans.length === 1 && c.humans[0] === q);
  check('… der Ring sagt Spieler 2, was zu tun ist', visible($('coop-ring')) && $('coop-ring').textContent.includes('Select'), $('coop-ring').textContent);
  step(420);
  check('… auch nach sechs Sekunden steht Spieler 1 nicht von selbst auf', P.dead && P.state === 'ragdoll');
  check('… die Kamera ist bei Spieler 2', Math.hypot(g.camTarget.x - q.getPos().x, g.camTarget.z - q.getPos().z) < 1, [g.camTarget.x, q.getPos().x]);
  const at = P.getPos(); put(q, at.x + 1, at.z); step(3);
  sim.add('Aid'); step(100);
  check('Spieler 2 hält die Hilfetaste: es dauert', P.dead && c.reviveT > 1);
  step(70); sim.clear(); step(5);
  check('… dann steht Spieler 1 wieder', !P.dead && P.state === 'active' && c.humans.length === 2 && c.humans[0] === P, [P.dead, P.state]);
  check('… mit dem Verband, den er hatte, und Spieler 2 hat keinen verbraucht', ctl.heals === ph && Math.abs(P.inj.blood - 0.7) < 0.05, [ctl.heals, P.inj.blood]);
  step(120);
  check('… die Kamera ist wieder bei ihm', Math.hypot(g.camTarget.x - P.getPos().x, g.camTarget.z - P.getPos().z) < 1);
  // both down where nothing is scored: both rise
  put(q, 3, 3); fresh(0, 3); step(3);
  fell(q); P.inj.wound('torso', 9, 'cut', 0); step(200);
  check('Gefecht, beide am Boden: der Neuversuch läuft', isDown(P) && isDown(q) && g.playerDownT > 2 && !visible($('coop-ring')), g.playerDownT);
  step(260);
  check('… nach sechs Sekunden stehen beide wieder', !isDown(P) && !isDown(q) && q === c.p2 && c.humans.length === 2, [isDown(P), isDown(q)]);
}

{
  // player 1 can take what a dead fighter dropped — also player 2's weapon: helped up, he has one again
  foe('ashigaru', 0, -11.5); fresh(0, 4); put(q, 3, 4); step(5);
  q.inj.wound('torso', 9, 'cut', 0); step(120);
  g.takeWeapon(q); step(20);
  check('Spieler 1 nimmt die Waffe des toten Spieler 2: nichts bricht', q.weapon === null && q.dead && sane() === '', sane());
  const at = q.getPos(); fresh(at.x + 1, at.z); K.add('KeyE'); step(175); K.clear(); step(5);
  check('… aufgeholfen hat er wieder eine in der Hand', !isDown(q) && !!q.weapon?.attached && q.weapon.def.key === c.weapon2, [isDown(q), q.weapon?.def.key]);
  // a fighter who cannot be reached comes back by himself
  fresh(0, 4); put(q, 3, 4); step(5);
  q.inj.wound('torso', 9, 'cut', 0); step(60); q.fell = true; step(420);
  check('Liegt er, wo keiner hinkommt, bleibt er zunächst liegen', isDown(q), c.lostT);
  step(120);
  check('… und ist nach acht Sekunden von selbst wieder bei Spieler 1', !isDown(q) && far(P, q) < 2.5 && !q.fell, [isDown(q), far(P, q)]);
}

// ---------------------------------------------------------------- a run: it ends only when both are down
play('survival'); step(10); q = c.p2;
{
  const keep = () => { for (const e of g.npcs) if (e.team === 1) { e.brain.update = () => {}; } };
  keep(); fresh(0, 6); put(q, 4, 6); step(5);
  fell(q); step(240);
  check('Überleben: Spieler 2 am Boden beendet den Lauf nicht', isDown(q) && !g.runOver && g.wave === 1);
  // the wave ends: he rises
  const h2 = c.ctl2.heals = 1;
  for (const e of g.livingEnemies) e.inj.wound('torso', 9, 'cut', 0);
  step(260);
  check('Die Welle ist überstanden: Spieler 2 steht von selbst wieder auf', g.waveCleared && !isDown(q) && q.state === 'active', [g.waveCleared, q.state]);
  check('… und bekommt wie Spieler 1 einen Verband dazu', c.ctl2.heals === h2 + 1, c.ctl2.heals);
  // the upgrade player 1 picks is his too
  check('Eine Verbesserung steht zur Wahl', g.perks.choosing);
  const iron = g.perks.options.findIndex((p) => p.name === 'Eiserne Haltung');
  g.perks.options[0] = { name: 'Eiserne Haltung', desc: '', apply: (gg) => { gg.player.postureMax *= 1.25; } };
  const pm = q.postureMax;
  g.perks.pick(0); step(3);
  check('Was Spieler 1 wählt, gilt auch für Spieler 2 (Haltung)', q.postureMax === P.postureMax && q.postureMax > pm, [q.postureMax, P.postureMax, iron]);
  g.perk.dmg = 2;
  check('… die schärfere Klinge auch', c.damage(1, g.npcs.find((e) => e.team === 1) || { isPlayer: false, human: false }, q, 'torso', 'thrust') === 2);
  g.perk.dmg = 1;
  check('Gegner treffen Spieler 2 so gedämpft wie Spieler 1', Math.abs(c.damage(1, q, { team: 1 }, 'torso', 'cut') - 0.7 * g.diff.dmg) < 1e-9 && c.damage(1, P, { team: 1 }, 'torso', 'cut') === 1);
  step(260); keep();
  check('Die nächste Welle kommt', g.wave === 2 && g.livingEnemies.length > 0, g.wave);
  // player 1 down: the run goes on; then player 2 too: over
  P.inj.wound('torso', 9, 'cut', 0); step(200);
  check('Überleben: Spieler 1 am Boden, Spieler 2 steht — der Lauf geht weiter', P.dead && !g.runOver && g.playerDownT === 0);
  q.inj.wound('torso', 9, 'cut', 0); step(60);
  check('Beide am Boden: der Lauf ist vorbei', g.runOver && g.playerDownT > 0 && g.runResult.includes('Welle 2'), g.runResult);
  check('… keiner steht mehr', c.humans.length === 0);
  step(400);
  check('… danach beginnt er neu, mit beiden', g.wave === 1 && !g.runOver && c.active && c.p2 !== q && q.disposed && !isDown(c.p2) && !isDown(P), [g.wave, c.active]);
  q = c.p2;
  // a reset in the middle of things
  keep(); fell(q); step(150); K.add('KeyE'); step(30); K.clear();
  tap('Backspace', 3); step(10);
  check('Reset mittendrin: ein frischer Spieler 2, der alte ist fort', c.active && c.p2 !== q && q.disposed && c.reviveT === 0 && !visible($('coop-ring')) && c.humans.length === 2);
  q = c.p2;
  for (const e of [...g.npcs]) g.removeNpc(e);
  step(3);
  check('Wird sein Kämpfer von anderswo entfernt, steht er gleich wieder da', c.active && c.p2 !== q && g.npcs.includes(c.p2));
  q = c.p2;
}

// ---------------------------------------------------------------- the other modes
play('defense'); step(20); q = c.p2;
check('Verteidigung: Spieler 2 ist dabei', c.active && q.team === 0 && sane() === '', sane());
{
  fell(q); step(200);
  check('Verteidigung: am Boden bleibt er während der Welle liegen', isDown(q));
  g.defense.startWave(); step(30);
  const down = isDown(q);
  for (let i = 0; i < 40 && g.defense.phase === 'wave'; i++) { for (const e of g.livingEnemies) e.inj.wound('torso', 9, 'cut', 0); step(60); }
  step(30);
  check('Verteidigung: nach der Welle steht er wieder', down && g.defense.phase === 'build' && !isDown(q), [down, g.defense.phase, isDown(q)]);
}
play('chaos'); step(20); q = c.p2;
check('Chaos: Spieler 2 ist dabei', c.active && q.team === 0);
for (const mode of ['daily', 'duel', 'training', 'tutorial']) {
  play(mode); g.standoff.cancel(); step(20);
  check(`„${mode}“: kein Spieler 2, obwohl er noch am Gerät sitzt`, c.joined && !c.active && c.p2 === null && !visible($('coop')) && !g.npcs.some((k) => k.human));
}
play('daily'); step(10);
check('Tagesaufgabe: so viele Angreifer wie für alle', g.maxTokens(1) === 2 && c.humans.length === 1, g.maxTokens(1));
// versus stays what it is
play('duel'); g.standoff.cancel(); step(5); g.setMode('versus'); step(30);
{
  const v = g.versus.p2;
  check('2 Spieler (Zweikampf): unberührt — Spieler 2 ist dort der Gegner', g.versus.active && v && v.team === 1 && v.human && !c.active && g.npcs.length === 1, g.npcs.length);
  check('… mit der Kamera von der Seite', c.camera(1 / 60) === false && ctl.fixedYaw === true);
  K.add('ArrowLeft'); step(40); K.clear();
  check('… und seinen Pfeiltasten', Math.hypot(v.core.velocity.x, v.core.velocity.z) > 0.5 || Math.abs(v.getPos().z + 3) > 0.3 || Math.abs(v.getPos().x) > 0.3);
  P.inj.wound('torso', 9, 'cut', 0); step(60);
  check('… ein Treffer dort zählt für Spieler 2 wie immer', g.versus.score[1] === 1, g.versus.score.join(':'));
}
play('survival'); step(10); q = c.p2;
check('Zurück im Überleben: Spieler 2 ist wieder da', c.active && !!q && ctl.fixedYaw === false);

// ---------------------------------------------------------------- pause, main menu
{
  put(q, 3, 6); fresh(0, 6); step(5);
  g.input.locked = false; step(2);
  const p0 = q.getPos();
  sim.add('KeyW'); sim.add('Join'); step(120); sim.clear();
  check('Pause: Spieler 2 steht still und kann nicht versehentlich gehen', q.getPos().distanceTo(p0) < 0.05 && c.joined);
  g.input.locked = true; step(5);
  $('btn-main').click(); step(5);
  check('Hauptmenü: der Hinweis auf das Spiel zu zweit steht da', visible($('coop-note')) && $('coop-note').textContent.includes('Zu zweit'));
  play('survival'); step(10); q = c.p2;
  check('Aus dem Hauptmenü zurück: Spieler 2 ist noch dabei', c.active && !!q);
}

// ---------------------------------------------------------------- English
{
  const GERMAN = /[äöüÄÖÜß]|\b(und|der|die|das|den|dem|nicht|mit|für|eine?|ist|im|zum|zur|auf|oder|wenn|dann|noch|hier|sich)\b/;
  g.i18n.set('en'); fell(q); step(200); await new Promise((r) => setTimeout(r, 60));
  const texts = [$('coop').textContent, $('coop-ring').textContent, $('coop-note').textContent, q.labelEl?.textContent || ''];
  check('Englisch: von Koop bleibt nichts Deutsches stehen', !texts.some((t) => GERMAN.test(t)) && $('coop').textContent.includes('Player 2') && $('coop-ring').textContent.includes('Hold E'), texts);
  g.i18n.set('de'); step(5); await new Promise((r) => setTimeout(r, 60));
  check('… und zurück steht es wieder deutsch da', $('coop').textContent.includes('Spieler 2') && $('coop-ring').textContent.includes('E halten'), $('coop').textContent);
}

// ---------------------------------------------------------------- hammering with two, then nothing is left
{
  const seed0 = Number(new URLSearchParams(location.search).get('seed')) || 4711;
  let seed = seed0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const H1 = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'KeyE'], T1 = ['Space', 'KeyF', 'KeyG', 'KeyQ', 'KeyC', 'KeyX', 'Tab', 'KeyE', 'Digit1', 'Digit2', 'Digit5', 'KeyT', 'Enter', 'KeyR'];
  const H2 = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'LMB', 'RMB', 'KeyB', 'Aid'], T2 = ['Space', 'KeyF', 'KeyG', 'KeyQ', 'KeyX', 'KeyL', 'WeaponNext', 'WeaponPrev', 'Target', 'Aid', 'ShiftLeft', 'LMB'];
  for (const mode of ['survival', 'defense', 'chaos', 'skirmish']) {
    play(mode); step(5);
    if (!c.joined) joinKeys();
    if (g.defense.active) g.defense.money = 2000;
    let bad = '', joins = 0;
    for (let i = 0; i < 900 && !bad; i++) {
      if (i % 5 === 0) {
        for (const k of H1) { if (rnd() < 0.3) K.add(k); else K.delete(k); }
        for (const k of H2) { if (rnd() < 0.3) sim.add(k); else sim.delete(k); }
        if (rnd() < 0.5) press(T1[Math.floor(rnd() * T1.length)]);
        if (rnd() < 0.5) { const t = T2[Math.floor(rnd() * T2.length)]; sim.add(t); }
        g.input.lmb = rnd() < 0.35; if (g.input.lmb && rnd() < 0.7) g.input.lmbPressed = true;
        g.input.rmb = rnd() < 0.25; if (g.input.rmb && rnd() < 0.7) g.input.rmbPressed = true;
        g.input.dx += (rnd() - 0.5) * 300;
        if (rnd() < 0.012) press('Backspace');
        if (rnd() < 0.02 && c.p2) (rnd() < 0.5 ? c.p2 : P).inj.wound(rnd() < 0.5 ? 'legR' : 'torso', 0.4 + rnd() * 2, 'cut', 0);      // someone goes down now and then
        if (rnd() < 0.008) { sim.clear(); if (c.joined) leaveKeys(); else joinKeys(); joins++; }                                         // he goes, he comes back
      }
      if (i % 211 === 0 && i) { g.input.locked = false; step(3); g.input.locked = true; }
      try { step(1); } catch (err) { bad = `Ausnahme in Bild ${i}: ${err.stack || err}`; }
      if (!bad && i % 20 === 0) { bad = sane(); if (bad) bad += ` (Bild ${i})`; }
      if (!bad && c.p2 && (c.p2.disposed || !g.npcs.includes(c.p2))) bad = `Spieler 2 ist nicht mehr im Hof (Bild ${i})`;
      if (!bad && c.humans.some((k) => k.disposed || isDown(k))) bad = `Unter den Stehenden ist einer, der liegt (Bild ${i})`;
    }
    K.clear(); sim.clear(); g.input.lmb = g.input.rmb = false;
    check(`Zufallseingaben zu zweit im Modus „${mode}“: nichts bricht`, bad === '', `${bad} · SEED=${seed0} · ${joins} Wechsel`);
    check('… und der Modus ist noch derselbe', g.mode === mode, g.mode);
  }
}
if (g.mainMenu || !g.started) { g.started = true; g.input.locked = true; }
play('survival'); step(10);
if (!c.joined) joinKeys();
check('Vor dem Aufräumen: Spieler 2 ist im Hof', c.active);
leaveKeys(); step(10);
check('Spieler 2 geht: Tafel, Ring und Hinweis sind weg', !c.joined && !visible($('coop')) && !visible($('coop-ring')));
g.weather.set('dusk');
play('duel'); g.standoff.cancel(); dummy('ashigaru', V(0, 0, -3)); step(260);      // (an opponent who stands still: nothing gets broken meanwhile)
check('Danach im Duell: genau so viele Körper in der Physik wie am Anfang', g.world.bodies.length === baseBodies, [g.world.bodies.length, baseBodies]);
check('… die Szene ist nicht gewachsen', g.scene.children.length <= baseScene + 2, [g.scene.children.length, baseScene]);
await new Promise((r) => setTimeout(r, 1400));
check('… keine verwaisten Namensschilder oder Meldungen', $('labels').children.length <= g.npcs.length && $('callouts').children.length === 0, [$('labels').children.length, $('callouts').children.length]);
check('… die Kamera ist wieder die des Spiels', c.camera(1 / 60) === false);
// joined, but in a mode that is not for two: still nothing of him anywhere
play('survival'); step(5); joinKeys(); play('duel'); g.standoff.cancel(); step(30);
check('Beigetreten, aber im Duell: auch dann nichts von ihm in Physik und Szene', g.world.bodies.length === baseBodies && !c.active, [g.world.bodies.length, baseBodies]);
g.progress.wipe(); step(5);
g.composer.render = realRender; play('survival'); step(4);
check('Zu zweit wird gezeichnet, und am Ende ist alles in Ordnung', c.active && sane() === '', sane());
