// Koop on the screen: player 2's panel, the hint and the ring fit and lie on nothing else.
// (74 and 75 run the same in a small window and on a phone, where two cannot play.)
const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const box = (el) => el.getBoundingClientRect();
const shown = (el) => { if (!el) return false; for (let e = el; e && e !== document.documentElement; e = e.parentElement) if (getComputedStyle(e).display === 'none') return false; const r = box(el); return r.width > 0 && r.height > 0; };
const hit = (a, b) => { if (!shown(a) || !shown(b)) return false; const r = box(a), s = box(b); return r.left < s.right - 1 && s.left < r.right - 1 && r.top < s.bottom - 1 && s.top < r.bottom - 1; };
const inside = (el) => { const r = box(el); return r.top >= -0.5 && r.left >= -0.5 && r.bottom <= innerHeight + 0.5 && r.right <= innerWidth + 0.5; };
const rect = (el) => { const r = box(el); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
const size = `${innerWidth}×${innerHeight}`, phone = document.body.classList.contains('touch');
const c = g.coop, sim = c.input.sim;
const OTHERS = ['topbar', 'player-panel', 'score', 'posture', 'stamina', 'help', 'help-open', 'prompt', 'def-hud', 'def-shop', 'bind'];
const clear = (el) => OTHERS.filter((id) => hit(el, $(id)));
begin(); play('survival'); g.setHelp(true); step(10);
sim.add('Join'); step(2); sim.clear(); step(10); await wait();

if (phone) {
  check(`${size}: am Telefon tritt kein zweiter Spieler bei`, !c.active && !c.eligible() && !shown($('coop')) && !shown($('coop-ring')));
  g.openMainMenu(); step(2); await wait();
  const note = $('coop-note');
  check(`${size}: … und das Hauptmenü sagt es`, shown(note.querySelector('.no')) && !shown(note.querySelector('.yes')) && note.querySelector('.no').textContent.includes('Telefon'));
  const ov = document.querySelector('#overlay .card');
  check(`${size}: das Hauptmenü passt weiter ins Bild (oder lässt sich scrollen)`, box(ov).top >= -0.5 && (box(ov).bottom <= innerHeight + 0.5 || ov.scrollHeight > ov.clientHeight));
} else {
  const panel = document.querySelector('#coop .panel'), q = c.p2;
  check(`${size}: die Tafel von Spieler 2 ist da und passt ins Bild`, c.active && shown(panel) && inside(panel), rect(panel));
  check(`${size}: … sie liegt auf nichts anderem`, clear(panel).length === 0, clear(panel));
  // long texts do not make it grow over its neighbours
  q.inj.wound('armL', 0.9, 'cut', 0); q.inj.wound('legR', 0.5, 'cut', 0); q.inj.bleeding = 2; q.disarm(null); step(40); await wait();
  check(`${size}: … auch nicht mit Wunden, entwaffnet und ohne Ziel`, inside(panel) && clear(panel).length === 0 && box(panel).width < 240, [rect(panel), clear(panel), $('coop').textContent]);
  // the ring over the fallen, wherever he lies
  for (const e of g.npcs) if (e.team === 1) e.brain.update = () => {};
  q.inj.parts.legR = 1; q.inj.parts.legL = 1; step(150);
  g.composer.render = realRender; step(2); g.composer.render = () => {}; await wait();
  const ring = $('coop-ring');
  check(`${size}: der Ring über dem Gefallenen ist im Bild und nicht auf Leiste oder Tafeln`, shown(ring) && inside(ring) && !hit(ring, $('topbar')) && !hit(ring, $('player-panel')) && !hit(ring, panel), rect(ring));
  ctl.yaw = Math.PI; step(5); g.composer.render = realRender; step(2); g.composer.render = () => {}; await wait();
  check(`${size}: … auch wenn der Gefallene hinter der Kamera liegt`, shown(ring) && inside(ring) && !hit(ring, $('topbar')) && !hit(ring, $('player-panel')), rect(ring));
  ctl.yaw = 0;
  // the upgrades on offer
  for (const e of g.livingEnemies) e.inj.wound('torso', 9, 'cut', 0);
  step(300); await wait();
  const cards = [...document.querySelectorAll('#perks .card')];
  check(`${size}: die Verbesserungen und die Tafel von Spieler 2 verdecken einander nicht`, g.perks.choosing && cards.length === 3 && !cards.some((k) => hit(k, panel)), [cards.map(rect), rect(panel)]);
  g.perks.pick(0); step(2);
  // the defense with its shop and display
  play('defense'); step(30); await wait();
  check(`${size}: Verteidigung: die Tafel liegt weder auf dem Shop noch auf der Schrein-Anzeige`, c.active && shown(panel) && inside(panel) && clear(panel).length === 0, [rect(panel), clear(panel)]);
  // the hint instead of the panel
  sim.add('Join'); step(70); sim.clear(); step(5);
  const pad = { connected: true, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true });
  dispatchEvent(new Event('gamepadconnected')); step(3); await wait();
  const hint = document.querySelector('#coop .hint');
  check(`${size}: der Hinweis für das Gamepad passt ins Bild und liegt auf nichts`, !c.joined && shown(hint) && inside(hint) && clear(hint).length === 0, [rect(hint), clear(hint)]);
  g.i18n.set('en'); step(3); await wait(60);
  check(`${size}: … auch auf Englisch`, shown(hint) && inside(hint) && clear(hint).length === 0 && hint.textContent.includes('player 2 joins'), [rect(hint), hint.textContent]);
  g.i18n.set('de'); step(3);
  // the main menu with the line about playing as two
  $('btn-main').click(); step(2); await wait();
  const ov = document.querySelector('#overlay .card'), note = $('coop-note');
  check(`${size}: das Hauptmenü mit dem Hinweis auf das Spiel zu zweit passt ins Bild (oder lässt sich scrollen)`, shown(note.querySelector('.yes')) && !shown(note.querySelector('.no')) && box(ov).top >= -0.5 && (box(ov).bottom <= innerHeight + 0.5 || ov.scrollHeight > ov.clientHeight), rect(ov));
}
