// The panels of the Rōnin-Reise fit on the screen: the road, the shrine, the smith, the dōjō, the end.
// (58 and 59 run the same checks in a small window and on a phone.)
const wait = (ms = 200) => new Promise((r) => setTimeout(r, ms));
const box = (el) => el.getBoundingClientRect();
const inside = (el) => { const r = box(el); return r.width > 0 && r.height > 0 && r.top >= -0.5 && r.left >= -0.5 && r.bottom <= innerHeight + 0.5 && r.right <= innerWidth + 0.5; };
const hit = (a, b) => { const r = box(a), s = box(b); return r.left < s.right - 1 && s.left < r.right - 1 && r.top < s.bottom - 1 && s.top < r.bottom - 1; };
const rect = (el) => { const r = box(el); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
const size = `${innerWidth}×${innerHeight}`, phone = document.body.classList.contains('touch');
begin(); play('journey'); step(5);
const J = g.journey, el = $('journey'), cardEl = el.querySelector('.jr-card');
const goto = (node) => {
  const R = J.road, t = J.trip, path = [];
  let n = node;
  for (let r = node.row - 1; r >= 0; r--) { n = R.rows[r].find((x) => x.next.includes(n.id)); path.unshift(n.id); }
  t.path = path; t.at = path.length ? path[path.length - 1] : -1; t.node = node.id; J.hold = false;
  g.resetArena(); step(3); g.standoff.cancel();
};
const win = () => { for (let i = 0; i < 2400 && (J.phase === 'fight' || J.phase === 'breath'); i += 15) { P.iframeT = 99; g.standoff.cancel(); for (const e of g.npcs) if (e.team === 1 && !e.dead) e.inj.wound('torso', 9, 'cut', 0); step(15); } };
// the longest road, with three ways on from somewhere and a dōjō, and the player in a bad way (the longest line of wounds)
let seed = 1;
for (; seed < 3000; seed++) { J.fresh(seed); if (J.road.stages === 12 && J.road.nodes.some((n) => n.next.length === 3) && J.road.nodes.some((n) => n.kind === 'dojo')) break; }
J.start(seed); step(3);
const three = J.road.nodes.find((n) => n.next.length === 3);
J.trip.inj.p = [0.5, 0.7, 0.85, 0.5, 0.85, 0.5]; J.trip.inj.blood = 0.6; J.trip.mon = 88888;
goto(three);
if (J.phase === 'fight') win(); else tap('Enter', 4);
await wait();
const opts = () => [...el.querySelectorAll('.jr-opts button')];
check(`${size}: die Straße passt ganz ins Bild`, J.panel === 'road' && inside(cardEl) && cardEl.scrollHeight <= cardEl.clientHeight + 1, [rect(cardEl), cardEl.scrollHeight, cardEl.clientHeight]);
check(`${size}: … drei Wege zur Wahl, alle im Bild, keiner verdeckt einen anderen`, opts().length === 3 && opts().every(inside) && !hit(opts()[0], opts()[1]) && !hit(opts()[1], opts()[2]) && !hit(opts()[0], opts()[2]), opts().map(rect));
check(`${size}: … groß genug zum Antippen`, opts().every((b) => box(b).height >= 40 && box(b).width >= 120) && box(el.querySelector('.jr-foot button')).height >= (phone ? 40 : 28), opts().map((b) => Math.round(box(b).height)));
check(`${size}: … die Karte ist zu sehen und breiter als hoch`, inside(el.querySelector('.jr-map')) && box(el.querySelector('svg')).width > box(el.querySelector('svg')).height * 2 && box(el.querySelector('svg')).height >= 110, rect(el.querySelector('svg')));
check(`${size}: … kein Ort der Karte ragt aus ihr heraus`, [...el.querySelectorAll('svg .node')].every((n) => { const r = box(n), m = box(el.querySelector('.jr-map')); return r.left >= m.left - 1 && r.right <= m.right + 1 && r.top >= m.top - 1 && r.bottom <= m.bottom + 1; }));
check(`${size}: … Steuerungstafel und Hinweise liegen nicht darunter`, !visible($('help')) && !visible($('prompt')));
opts()[2].click(); step(4);
check(`${size}: ein Tipp auf einen Weg nimmt ihn`, J.panel !== 'road' && J.cur?.id === three.next[2], [J.panel, J.cur?.id]);
for (const kind of ['smith', 'shrine', 'dojo']) {
  goto(J.road.nodes.find((n) => n.kind === kind)); await wait();
  check(`${size}: ${kind} passt ins Bild, jede Möglichkeit ist erreichbar`, J.panel === 'visit' && inside(cardEl) && opts().length >= 2 && opts().every((b) => box(b).height >= 36) && (cardEl.scrollHeight <= cardEl.clientHeight + 1 || getComputedStyle(cardEl).overflowY === 'auto'),
    [rect(cardEl), opts().map(rect)]);
  check(`${size}: … „Weiterziehen“ ist im Bild (notfalls nach Scrollen)`, (cardEl.scrollTop = 9999, inside(el.querySelector('.jr-foot button'))), rect(el.querySelector('.jr-foot button')));
}
{
  const smith = J.road.nodes.find((n) => n.kind === 'smith');
  goto(smith); await wait();
  const mon = J.trip.mon;
  opts()[3].click(); step(2);
  check(`${size}: ein Tipp kauft`, J.trip.mon < mon && J.trip.sharp === 1);
  el.querySelector('.jr-foot button').click(); step(3);
  check(`${size}: ein Tipp auf „Weiterziehen“ zieht weiter`, J.panel === 'road' && J.trip.at === smith.id);
}
goto(J.road.nodes.find((n) => n.kind === 'daimyo'));
win();
await wait();
check(`${size}: das Ende passt ins Bild`, J.panel === 'end' && inside(cardEl) && inside(el.querySelector('.jr-foot button')), rect(cardEl));
el.querySelector('.jr-foot button').click(); step(4);
check(`${size}: ein Tipp beginnt die neue Reise`, J.panel === 'road' && J.trip.at === -1 && !J.trip.done);
check(`${size}: die Zeile im HUD passt ins Bild`, inside($('score')), rect($('score')));
