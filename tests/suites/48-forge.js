// @storage {"vibesamurai.forge": {"spec": {"len": 0.5, "weight": -0.4, "sori": 0.2, "grip": 0, "tsuba": 1, "ito": 3, "name": "Kotetsu"}}}
// The swordsmith (src/forge.js): a blade of one's own from four measures. What it derives is honest and bounded,
// no blade is better than another everywhere, whatever the sliders say swings without the physics blowing up,
// it is saved, costs honour the second time, and nothing of it is left behind when it is taken away again.
const { forgeDef, forgeSpec, forgeName, Forge, FORGE_COST, FORGE_BUDGET } = await import('/src/forge.js');
const { WEAPONS, WEAPON_ORDER } = await import('/src/weapons.js');
const { MOVESETS, ATTACKS } = await import('/src/combat.js');
const { TYPES } = await import('/src/roster.js');
const F = g.forge, KEY = 'vibesamurai.forge', CANNON_V = (await import('cannon-es')).Vec3;
const tick = () => new Promise((r) => setTimeout(r, 0));
const draw = () => { g.composer.render = realRender; step(1); g.composer.render = () => {}; };
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return 'kaputt'; } };
const btn = document.querySelector('#weapon-buttons [data-weapon="forged"]');
const q = (sel) => document.querySelector(sel);
const set = (spec) => { F.draft = forgeSpec(spec); F.fill(); F.refresh(); };
const slide = (k, v) => { const i = q('#forge-' + k); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); };

// ---- a blade forged on an earlier visit is there when the page loads
check('Gespeicherte Klinge: beim Laden wieder da', F.def?.name === 'Kotetsu' && WEAPONS.forged === F.def && F.spec.len === 0.5 && F.spec.tsuba === 1, F.spec);
check('Gespeicherte Klinge: Knopf in der Leiste und Platz am Ständer', btn && !btn.hidden && g.arena.rack.slots.some((s) => s.key === 'forged') && F.stand.visible);
check('Gespeicherte Klinge: der Spieler beginnt trotzdem mit der Katana', P.weapon.def.key === 'katana');

// ---- nothing forged: the game is as it was
begin(); step(5);
const base = { bodies: g.world.bodies.length, scene: g.scene.children.length, slots: g.arena.rack.slots.length };
check('Fortschritt löschen nimmt die Klinge weg', F.def === null && F.spec === null && !WEAPONS.forged && localStorage.getItem(KEY) === null && btn.hidden && !F.stand.visible && base.slots === 6, [base.slots, btn.hidden]);
check('Die Reihenfolge der Waffen bleibt, wie sie war (Tagesaufgabe, zweiter Spieler)', WEAPON_ORDER.length === 6 && !WEAPON_ORDER.includes('forged'), WEAPON_ORDER);
check('Kein Gegner greift je zur geschmiedeten Klinge', Object.values(TYPES).every((t) => !t.weapons.includes('forged')));
play('duel'); g.standoff.cancel(); step(5);
tap('Digit7', 2);
check('Ohne Klinge tut die Taste 7 nichts', P.weapon.def.key === 'katana', P.weapon.def.key);
/** The yard with nobody in it but the player: how much is in the world and in the scene. */
const empty = () => { for (const e of [...g.npcs]) g.removeNpc(e); fresh(0, 4); step(5); return { bodies: g.world.bodies.length, scene: g.scene.children.length }; };
const e0 = empty();
check('Das Feature rechnet nicht jede Runde mit', typeof F.update !== 'function');

// ---- the formulas
{
  const K = WEAPONS.katana, mid = forgeDef({});
  const same = ['bladeLen', 'bladeW', 'gripLen', 'mass', 'ycom', 'curve', 'damage', 'armorMul', 'knock', 'launchUp', 'reach', 'moveMul', 'postureDmg', 'sever', 'twoHanded', 'ito', 'type']
    .filter((k) => Math.abs(mid[k] - K[k]) > 1e-9 && mid[k] !== K[k]);
  const pdSame = Object.keys(K.pd).every((k) => Math.abs(mid.pd[k] - K.pd[k]) < 1e-9) && Object.keys(K.swing).every((k) => Math.abs(mid.swing[k] - K.swing[k]) < 1e-9);
  check('Alle Regler in der Mitte: genau die Katana', same.length === 0 && pdSame && mid.cutMul === 1 && mid.thrustMul === 1 && mid.stamina === 1, same);

  // a grid over all four sliders
  const N = 5, grid = [], bad = [];
  const fin = (o, path) => { for (const k in o) { const v = o[k]; if (typeof v === 'number' && !Number.isFinite(v)) bad.push(path + k); else if (v && typeof v === 'object') fin(v, path + k + '.'); } };
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) for (let c = 0; c < N; c++) for (let d = 0; d < N; d++) {
    const v = [a, b, c, d].map((i) => -1 + 2 * i / (N - 1));
    const def = forgeDef({ len: v[0], weight: v[1], sori: v[2], grip: v[3] });
    fin(def, ''); grid.push(def);
  }
  check('Raster: jeder Wert jeder Klinge ist eine Zahl', bad.length === 0 && grid.length === 625, bad.slice(0, 5));
  const range = (f) => { let lo = Infinity, hi = -Infinity; for (const d of grid) { const v = f(d); lo = Math.min(lo, v); hi = Math.max(hi, v); } return [+lo.toFixed(3), +hi.toFixed(3)]; };
  const within = (name, f, lo, hi) => { const r = range(f); check(`Raster: ${name} bleibt in Grenzen`, r[0] >= lo && r[1] <= hi, r); };
  within('Masse', (d) => d.mass, 0.8, 2.2);
  within('Klingenlänge', (d) => d.bladeLen, 0.55, 0.95);
  within('Klingenbreite', (d) => d.bladeW, 0.028, 0.04);
  within('Grifflänge', (d) => d.gripLen, 0.2, 0.42);
  within('Krümmung', (d) => d.curve, 0.01, 0.05);
  within('Schwerpunkt', (d) => d.ycom, 0.03, 0.16);
  within('Federkraft der Hand', (d) => d.pd.kp, 380, 760);
  within('Federkraft der Drehung', (d) => d.pd.rkp, 260, 640);
  within('Dämpfung der Hand (Verhältnis)', (d) => d.pd.kd / (2 * Math.sqrt(d.pd.kp)), 0.9, 1.0);
  within('Dämpfung der Drehung (Verhältnis)', (d) => d.pd.rkd / (2 * Math.sqrt(d.pd.rkp)), 0.8, 0.9);
  within('größte Kraft', (d) => d.pd.maxF, 900, 1450);
  within('größtes Drehmoment', (d) => d.pd.maxT, 150, 330);
  within('Ausholen', (d) => d.swing.wind, 0.12, 0.22);
  within('Hieb', (d) => d.swing.strike, 0.085, 0.16);
  within('Erholen', (d) => d.swing.recover, 0.17, 0.31);
  within('Schaden', (d) => d.damage, 1.05, 1.7);
  within('Schnitt und Stich', (d) => Math.min(d.cutMul, d.thrustMul), 0.84, 1);
  within('Wucht (unter der Schwelle der schweren Waffen)', (d) => d.knock, 0.4, 1.4);
  within('Haltungsschaden', (d) => d.postureDmg, 0.7, 1.45);
  within('Reichweite', (d) => d.reach, 1.1, 1.6);
  within('Lauftempo', (d) => d.moveMul, 0.9, 1.1);
  within('Abtrennen', (d) => d.sever, 0.7, 1.4);
  within('Atem je Hieb', (d) => d.stamina, 0.65, 1.45);
  within('Rüstung', (d) => d.armorMul, 1, 1.2);
  // the budget: weighted logs of the six stats add up to nothing, for every blade
  const sum = (d) => Object.keys(FORGE_BUDGET).reduce((s, k) => s + FORGE_BUDGET[k] * Math.log(d.stats[k]), 0);
  const worst = Math.max(...grid.map((d) => Math.abs(sum(d))));
  check('Raster: jede Klinge schöpft dasselbe Budget aus', worst < 1e-9, worst);
  // … so none is at least as good as another everywhere
  const keys = Object.keys(FORGE_BUDGET);
  let dom = 0;
  for (const a of grid) for (const b of grid) if (a !== b && keys.every((k) => a.stats[k] >= b.stats[k] - 1e-9)) dom++;
  check('Raster: keine Klinge ist einer anderen in allem überlegen', dom === 0, dom);
  // damage per second (damage over the length of one cut), cut and thrust, against the katana
  const cyc = (d) => d.swing.wind + d.swing.strike + d.swing.recover, k0 = K.damage / cyc(K);
  within('Schaden pro Sekunde im Schnitt (gegen die Katana)', (d) => d.damage * d.cutMul / cyc(d) / k0, 0.8, 1.25);
  within('Schaden pro Sekunde im Stich (gegen die Katana)', (d) => d.damage * d.thrustMul / cyc(d) / k0, 0.7, 1.3);
  // each slider on its own gives and takes
  const trade = ['len', 'weight', 'sori', 'grip'].filter((k) => {
    const up = forgeDef({ [k]: 1 }).stats, dn = forgeDef({ [k]: -1 }).stats;
    return !(keys.some((s) => up[s] > dn[s] + 0.03) && keys.some((s) => up[s] < dn[s] - 0.03));
  });
  check('Jeder Regler gibt etwas und nimmt etwas', trade.length === 0, trade);
  const long = forgeDef({ len: 1 }).stats, heavy = forgeDef({ weight: 1 }).stats, curved = forgeDef({ sori: 1 }).stats, grip = forgeDef({ grip: 1 }).stats;
  check('Länger: mehr Reichweite, weniger Tempo und Führung', long.reach > 1.1 && long.tempo < 0.92 && long.control < 0.92, long);
  check('Schwerer: mehr Wucht und Schaden, weniger Tempo', heavy.force > 1.12 && heavy.cut > 1 && heavy.tempo < 0.97 && forgeDef({ weight: 1 }).stamina > 1.1, heavy);
  check('Gekrümmter: besserer Schnitt, schwächerer Stich', curved.cut > 1.05 && curved.thrust < 0.9 && forgeDef({ sori: 1 }).sever < forgeDef({ sori: -1 }).sever, curved);
  check('Längerer Griff: mehr Führung, weniger Tempo und Reichweite', grip.control > 1.08 && grip.tempo < 0.98 && grip.reach < 1, grip);
  check('Kurzer Griff führt mit einer Hand', forgeDef({ grip: -1 }).twoHanded === false && forgeDef({ grip: 0 }).twoHanded === true);
}

// ---- whatever is handed in becomes a valid blade
{
  const s = forgeSpec({ len: 99, weight: NaN, sori: 'x', grip: -Infinity, tsuba: 7, ito: -1, name: '<img src=x onerror=alert(1)> & "Klinge" der langen Nacht' });
  check('Unsinnige Werte werden eingefangen', s.len === 1 && s.weight === 0 && s.sori === 0 && s.grip === 0 && s.tsuba === 0 && s.ito === 0, s);
  check('Der Name wird gesäubert und gekürzt', !/[<>&"=()]/.test(s.name) && [...s.name].length <= 18 && s.name.length > 0, s.name);
  check('Nichts, ein Text, eine Liste: immer eine gültige Vorlage', [null, undefined, 'x', 42, [], { name: 7 }].every((r) => { const t = forgeSpec(r); return t.len === 0 && t.name === '' && t.tsuba === 0; }));
  check('Namen: Buchstaben aller Schriften bleiben, Leerraum wird geordnet', forgeName('  Ōkami   虎徹 – No.7  ') === 'Ōkami 虎徹 No.7', forgeName('  Ōkami   虎徹 – No.7  '));
  const d = forgeDef({ len: 1e9, grip: -1e9, name: 'x'.repeat(500) });
  check('Auch aus Extremwerten wird eine endliche Waffe', Number.isFinite(d.mass) && d.bladeLen < 0.95 && d.name.length === 18, [d.mass, d.bladeLen]);
  check('Eine Klinge ohne Namen heißt „Eigene Klinge“', forgeDef({}).name === 'Eigene Klinge');
}

// ---- storage that cannot be trusted
{
  const made = (v) => { if (v === undefined) localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); const f = new Forge(g); const out = f.def ? { ...f.spec } : null; if (f.def) f.uninstall('forged'); return out; };
  check('Kaputter Speicherstand: nichts geschmiedet, kein Absturz', ['{kaputt', 'null', '[]', '42', '"x"', '{"spec":"x"}', '{"spec":null}', '{}'].every((v) => made(v) === null));
  const odd = made('{"spec":{"len":99,"weight":"schwer","sori":-7,"tsuba":2.5,"ito":99,"name":"<b>Ab</b>"}}');
  check('Speicherstand mit Werten außerhalb: eingefangen', odd && odd.len === 1 && odd.weight === 0 && odd.sori === -1 && odd.grip === 0 && odd.tsuba === 0 && odd.ito === 0 && odd.name === 'bAbb', odd);
  const get = Storage.prototype.getItem, put = Storage.prototype.setItem, del = Storage.prototype.removeItem;
  Storage.prototype.getItem = Storage.prototype.setItem = Storage.prototype.removeItem = () => { throw new Error('kein Speicher'); };
  let ok = false;
  try { const f = new Forge(g); ok = f.def === null; } catch { ok = false; }
  Storage.prototype.getItem = get; Storage.prototype.setItem = put; Storage.prototype.removeItem = del;
  check('Ganz ohne Speicher: läuft trotzdem', ok && !WEAPONS.forged);
  localStorage.removeItem(KEY);
}

// ---- the panel in the dōjō
g.progress.honor = 0;
g.menu.toggle(true); await tick();
const panel = q('#forge'), go = q('#forge-go');
check('Schmiede: der Abschnitt steht im Dōjō', panel && g.menu.el.contains(panel) && q('#forge-head').textContent.includes('Schmiede') && visible(panel));
check('Schmiede: vier Regler, sechs Balken, ein Bild', panel.querySelectorAll('input[type=range]').length === 4 && panel.querySelectorAll('.stat').length === 6 && !!q('#forge-view'));
check('Schmiede: die erste Klinge ist kostenlos', go.textContent === 'Schmieden · kostenlos' && !go.disabled && F.cost === 0, go.textContent);
{
  const cv = q('#forge-view'), px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 40) n++;
  check('Schmiede: der Umriss der Klinge ist gezeichnet', n > 2000, n);
  const before = panel.querySelector('[data-stat="reach"] em').textContent, w0 = panel.querySelector('[data-stat="reach"] i').style.width;
  slide('len', 1);
  const after = panel.querySelector('[data-stat="reach"] em').textContent, w1 = panel.querySelector('[data-stat="reach"] i').style.width;
  check('Schmiede: Regler bewegen die Balken sofort', before === '±0 %' && after.startsWith('+') && parseFloat(w1) > parseFloat(w0) && F.draft.len === 1 && /^9\d cm$/.test(q('#forge-len').nextElementSibling.textContent), [before, after, w0, w1, q('#forge-len').nextElementSibling.textContent]);
  check('Schmiede: die Balken zeigen Gewinn und Preis', panel.querySelector('[data-stat="reach"]').classList.contains('up') && panel.querySelector('[data-stat="tempo"]').classList.contains('down'));
  const card = q('#menu .card').getBoundingClientRect();
  const out = [...panel.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < card.left - 0.5 || r.right > card.right + 0.5); });
  check('Schmiede: nichts ragt aus der Karte', out.length === 0, out.map((e) => e.id || e.className).slice(0, 5));
  // typing a name must not steer the game
  const name = q('#forge-name'), mode = g.mode;
  name.focus();
  for (const code of ['KeyM', 'KeyI', 'Backspace', 'Digit2']) { name.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true })); name.dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true })); }
  check('Schmiede: Tippen im Namensfeld erreicht das Spiel nicht', g.input.pressed.size === 0 && g.input.keys.size === 0 && g.mode === mode && g.menu.open, [...g.input.pressed]);
  name.value = '<i>Mond</i>'; name.dispatchEvent(new Event('input', { bubbles: true }));
  check('Schmiede: der Name wird schon beim Tippen gesäubert', F.draft.name === 'iMondi', F.draft.name);
  name.value = 'Mondsichel'; name.dispatchEvent(new Event('input', { bubbles: true })); name.blur();
}

// ---- forging: free the first time, then for honour
slide('weight', 0.5); slide('sori', -0.5);
const world0 = g.world.bodies.length, bar0 = $('topbar').getBoundingClientRect();
go.click(); step(3); await tick();
{
  const bar = $('topbar').getBoundingClientRect(), b = btn.getBoundingClientRect(), k = document.querySelector('#weapon-buttons [data-weapon="katana"]').getBoundingClientRect();
  check('Der siebte Knopf passt in die Leiste, ohne dass sie wächst', Math.abs(bar.height - bar0.height) < 1 && b.width > 20 && b.left >= bar.left && b.right <= bar.right && Math.abs(b.height - k.height) < 1 && g.barH === Math.ceil(bar.bottom), [bar0.height, bar.height, b.height, k.height]);
}
check('Erstes Schmieden: die Klinge gibt es, kostenlos', F.def && WEAPONS.forged === F.def && F.def.name === 'Mondsichel' && g.progress.honor === 0 && F.spec.len === 1 && F.spec.weight === 0.5, [F.def?.name, g.progress.honor]);
check('Erstes Schmieden: sie hat die Hiebe der Katana', MOVESETS.forged === MOVESETS.katana && ['combo', 'ai'].every((k) => MOVESETS.forged[k].every((n) => ATTACKS[n])) && ATTACKS[MOVESETS.forged.sprint] && ATTACKS[MOVESETS.forged.air] && ATTACKS[MOVESETS.forged.counter]);
check('Erstes Schmieden: gespeichert', stored()?.spec?.len === 1 && stored().spec.name === 'Mondsichel' && JSON.stringify(stored()).length < 200, stored());
check('Erstes Schmieden: der Spieler hält sie', P.weapon.def === F.def && P.weapon.attached && $('weapon-label').textContent === 'Mondsichel', [P.weapon.def.key, $('weapon-label').textContent]);
check('Erstes Schmieden: Knopf in der Leiste, Platz am Ständer', !btn.hidden && btn.classList.contains('active') && btn.title.includes('Mondsichel') && g.arena.rack.slots.length === 7 && F.stand.visible && g.world.bodies.length === world0 + 1, [g.arena.rack.slots.length, g.world.bodies.length - world0]);
check('Danach: nichts zu tun, der Knopf ruht', go.disabled && go.textContent === 'Geschmiedet' && F.forge() === false, go.textContent);
slide('grip', -1);
check('Neu schmieden kostet Ehre; ohne Ehre bleibt der Knopf aus', F.cost === FORGE_COST && go.disabled && go.textContent === `Neu schmieden · ${FORGE_COST} Ehre` && q('#forge-note').textContent === `Dir fehlen ${FORGE_COST} Ehre`, [go.textContent, q('#forge-note').textContent]);
{
  const d0 = F.def, w0 = P.weapon;
  go.click(); const r = F.forge();
  check('Ohne Ehre wird nichts geschmiedet und nichts gespeichert', r === false && F.def === d0 && P.weapon === w0 && stored().spec.grip === 0 && g.progress.honor === 0);
  g.progress.honor = FORGE_COST + 15; g.menu.refresh();
  check('Mit genug Ehre geht der Knopf an', !go.disabled && q('#forge-note').textContent !== `Dir fehlen ${FORGE_COST} Ehre`, q('#forge-note').textContent);
  go.click(); step(3); await tick();
  check('Neu geschmiedet: Ehre abgezogen, Klinge und Speicher neu', g.progress.honor === 15 && F.def !== d0 && F.def.twoHanded === false && stored().spec.grip === -1 && JSON.parse(localStorage.getItem('vibesamurai.save')).honor === 15, [g.progress.honor, F.def.twoHanded]);
  check('Neu geschmiedet: die Waffe in der Hand ist die neue', P.weapon !== w0 && P.weapon.def === F.def && P.weapon.attached && q('#shop-honor').textContent.includes('15'), q('#shop-honor').textContent);
  const name = q('#forge-name'); name.value = 'Nachtwind'; name.dispatchEvent(new Event('input', { bubbles: true }));
  check('Nur ein neuer Name kostet nichts', F.cost === 0 && go.textContent === 'Umbenennen' && !go.disabled, go.textContent);
  g.progress.honor = 0; go.click(); step(2); await tick();
  check('Umbenannt: überall der neue Name', F.def.name === 'Nachtwind' && $('weapon-label').textContent === 'Nachtwind' && btn.title.includes('Nachtwind') && q('#forge-state').textContent.includes('Nachtwind') && stored().spec.name === 'Nachtwind', [$('weapon-label').textContent, btn.title]);
}
g.menu.toggle(false);

// ---- picking it: digit key, button, the stand in the yard
g.setPlayerWeapon('katana'); step(2);
tap('Digit7', 2);
check('Taste 7 nimmt die geschmiedete Klinge', P.weapon.def.key === 'forged' && btn.classList.contains('active'));
tap('Digit1', 2);
check('Taste 1 gibt die Katana zurück, die Klinge liegt wieder auf dem Ständer', P.weapon.def.key === 'katana' && F.slot.mesh.visible && !btn.classList.contains('active'));
btn.click(); step(2);
check('Der Knopf in der Leiste nimmt sie auch', P.weapon.def.key === 'forged' && !F.slot.mesh.visible);
{
  g.setPlayerWeapon('katana'); for (const e of [...g.npcs]) g.removeNpc(e);
  fresh(F.slot.world.x, F.slot.world.z + 0.1); step(3); await tick();
  const pr = $('prompt');
  check('Am Ständer: E bietet die Klinge an', g.rackSlot === F.slot && visible(pr) && pr.textContent.includes('Nachtwind nehmen'), pr.textContent);
  tap('KeyE', 2);
  check('Am Ständer: E nimmt sie', P.weapon.def.key === 'forged', P.weapon.def.key);
}

// ---- modes that set the weapon themselves
{
  play('daily'); step(5);
  const dw = g.daily.weapon;
  tap('Digit7', 2); btn.click(); step(2);
  check('Tagesaufgabe: die geschmiedete Klinge ist nicht zu haben', P.weapon.def.key === dw && WEAPON_ORDER.includes(dw), [P.weapon.def.key, dw]);
  g.progress.honor = 500; g.menu.toggle(true); slide('len', -1); q('#forge-go').click(); step(2); g.menu.toggle(false);
  check('Tagesaufgabe: auch Schmieden gibt sie nicht in die Hand', F.spec.len === -1 && P.weapon.def.key === dw, P.weapon.def.key);
  play('versus'); step(5);
  const p2 = g.npcs.find((k) => k.human);
  check('Zwei Spieler: der zweite führt keine geschmiedete Klinge', p2 && WEAPON_ORDER.includes(p2.weapon.def.key), p2?.weapon.def.key);
  play('tutorial'); step(5);
  const tw = P.weapon.def.key;
  g.menu.toggle(true); slide('len', 0.5); q('#forge-go').click(); step(2); g.menu.toggle(false);
  check('Einführung: Schmieden wechselt die Waffe der Lektion nicht', P.weapon.def.key === tw && tw !== 'forged' && F.spec.len === 0.5, P.weapon.def.key);
  play('training'); step(5); tap('Digit7', 2);
  check('Training: die Klinge lässt sich wählen', P.weapon.def.key === 'forged' && sane() === '', sane());
  play('duel'); g.standoff.cancel(); step(5);
}

// ---- the name is the player's: it reaches the page as text only
{
  g.progress.honor = 500;
  set({ ...F.spec, name: 'A<img src=x>B' }); F.draft.name = '<img src=x onerror=alert(1)>'; F.forge(); step(2);
  check('Der Name kommt nie als HTML auf die Seite', !/[<>=()]/.test(F.def.name) && F.def.name.startsWith('img srcx') && [...F.def.name].length <= 18 && !document.querySelector('#weapon-buttons img, #forge-head img, #prompt img, #hud img'), F.def.name);
}

// ---- it really handles differently, and nothing blows up at the ends of the sliders
{
  g.progress.honor = 1e6;
  g.settings.set('replay', false); g.replay.cancel?.();      // (the last blow shown again would stand in the middle of the measurements: it replays old poses)
  const windOf = (spec) => {
    set({ ...spec, name: 'T' }); F.forge(); g.setPlayerWeapon('forged'); for (const e of [...g.npcs]) g.removeNpc(e);
    fresh(0, 4); step(20);
    const s0 = ctl.stamina;
    g.input.lmbPressed = true; let n = 0; while (ctl.runner.phase !== 'strike' && n < 200) { step(1); n++; }
    let top = 0; for (let i = 0; i < 30; i++) { step(1); top = Math.max(top, P.weapon.tipSpeed); }
    return { n, spent: s0 - ctl.stamina, top, tip: P.weapon.tipLocal.y - P.weapon.ctrlLocal.y };
  };
  const light = windOf({ len: -1, weight: -1, grip: -1 }), heavy = windOf({ len: 1, weight: 1, grip: 1 });
  check('Eine lange, schwere Klinge holt länger aus als eine kurze, leichte', heavy.n > light.n + 1, [light.n, heavy.n]);
  check('… kostet mehr Atem', heavy.spent > light.spent + 0.02, [light.spent, heavy.spent]);
  check('… und reicht weiter', heavy.tip > light.tip + 0.3 && WEAPONS.forged.reach > 1.45, [light.tip, heavy.tip]);

  const wild = [];
  const corners = [];
  for (let i = 0; i < 16; i++) corners.push({ len: i & 1 ? 1 : -1, weight: i & 2 ? 1 : -1, sori: i & 4 ? 1 : -1, grip: i & 8 ? 1 : -1 });
  corners.push({ len: 1, weight: 0, sori: 0, grip: -1 }, { len: -1, weight: 1, sori: 0, grip: 1 });
  let frames = 0, hits = 0;
  for (const c of corners) {
    set({ ...c, name: 'T' }); F.forge(); g.setPlayerWeapon('forged');
    // (the partner's own weapon is out of the way: put down a blade's length off, a nōdachi or naginata would start inside
    // the player's blade and be thrown out of it in one step, a spawn artefact that a stock yari shows there as well.
    // Blade on blade is hammered in 49-forge-fuzz.)
    const e = dummy('samurai', V(0, 0, 0).clone()); e.postureMax = 1e6; e.setWeapon('wakizashi'); e.weapon.body.collisionFilterMask = 0;
    fresh(0, 1.5); step(5);
    for (let f = 0; f < 300; f++) {
      if (f % 30 === 0) g.input.lmbPressed = true;
      if (f === 150) { g.input.rmb = true; }
      if (f === 180) { g.input.rmb = false; K.add('KeyW'); }
      if (f === 240) K.delete('KeyW');
      step(1); frames++;
      const b = P.weapon.body, vals = [b.position.x, b.position.y, b.position.z, b.velocity.x, b.velocity.y, b.velocity.z, b.angularVelocity.x, b.angularVelocity.y, b.angularVelocity.z, b.quaternion.w];
      if (!vals.every(Number.isFinite)) { wild.push(['keine Zahl', c, f]); break; }
      // (a blade struck on its flat spins about its own long axis for a moment, the katana and the wakizashi as well, the lighter
      // the blade the faster: that is not the solver running away. What counts is how fast it tumbles, and that it settles: below.)
      const ax = b.quaternion.vmult(new CANNON_V(0, 1, 0)), roll = b.angularVelocity.dot(ax);
      const tumble = Math.sqrt(Math.max(0, b.angularVelocity.lengthSquared() - roll * roll));
      if (b.velocity.length() > 90 || tumble > 400 || Math.abs(roll) > 6000) { wild.push(['zu schnell', c, f, Math.round(b.velocity.length()), Math.round(tumble), Math.round(roll), ctl.sheathed, P.state, P.intent.mode, ctl.runner.phase, g.world.contacts.filter((k) => k.bi === b || k.bj === b).map((k) => { const o = k.bi === b ? k.bj : k.bi; return (o.hs?.type || '?') + ':' + (o.hs?.knight?.name || o.hs?.weapon?.def.key || o.hs?.kind || ''); }).join(' ')]); break; }
      if (P.state === 'active' && P.weapon.attached && b.position.distanceTo(P.core.position) > 2.6) { wild.push(['weit weg', c, f]); break; }
      if (f % 20 === 0 && sane() !== '') { wild.push([sane(), c, f]); break; }
    }
    if (Object.values(e.inj.parts).some((v) => v > 0) || e.dead) hits++;
    K.clear(); g.input.rmb = false;
    // left alone it comes to rest in the hand
    g.removeNpc(e); fresh(0, 4); step(90);
    const b = P.weapon.body;
    if (b.velocity.length() > 3 || b.angularVelocity.length() > 6 || !P.weapon.attached) wild.push(['kommt nicht zur Ruhe', c, b.velocity.length(), b.angularVelocity.length()]);
  }
  check('Alle Ecken der Regler: 300 Runden Hiebe, Deckung und Lauf, die Physik bleibt ruhig', wild.length === 0 && frames === corners.length * 300, wild.slice(0, 3));
  check('… und die Klingen treffen auch', hits >= corners.length - 3, hits);
  check('… am Ende ist alles in Ordnung', sane() === '', sane());
}

// ---- curved for the cut, straight for the point: the multipliers reach the wound
{
  const seen = [];
  const probe = { key: 'forgeProbe', damage(raw, k, a, zone, kind) { if (a === P) seen.push([kind, raw]); return raw; } };
  g.features.add(probe);
  const swing = (cutMul, thrustMul) => {
    seen.length = 0;
    set({ len: 0, weight: 0, sori: 0, grip: 0, name: 'M' + cutMul }); F.forge(); g.setPlayerWeapon('forged');
    P.weapon.def.cutMul = cutMul; P.weapon.def.thrustMul = thrustMul;
    fresh(0, 1.5); const e = dummy('ashigaru', V(0, 0, 0).clone()); e.postureMax = 1e6; step(5);
    for (let f = 0; f < 200; f++) { if (f % 30 === 0) g.input.lmbPressed = true; step(1); }
    return seen.filter(([kind]) => kind !== 'blunt');
  };
  const none = swing(0, 0), full = swing(1, 1);
  check('Schnitt- und Stichwert der Klinge gehen in die Wunde ein', none.length > 0 && none.every(([, raw]) => raw === 0) && full.some(([, raw]) => raw > 0), [none.slice(0, 3), full.slice(0, 3)]);
  g.features.list.splice(g.features.list.indexOf(probe), 1); g.features.cache = Object.create(null); delete g.forgeProbe;
}

// ---- somebody else's blade in an opponent's hand, without touching the player's own
{
  set({ len: 0.5, weight: 0.5, sori: 0, grip: 0, name: 'Meine' }); F.forge(); g.setPlayerWeapon('forged');
  const mine = F.def, spec = { len: -1, weight: 1, sori: 1, grip: 1, tsuba: 2, ito: 5, name: 'Fremde' };
  const d = F.defFrom(spec, 'forgedFoe');
  check('Eine Klinge aus fremder Vorlage berührt die eigene nicht', d.key === 'forgedFoe' && d.name === 'Fremde' && !WEAPONS.forgedFoe && F.def === mine && WEAPONS.forged === mine && F.spec.name === 'Meine');
  check('Die Vorlage ist klein und als JSON zu verschicken', JSON.stringify(F.spec).length < 120 && JSON.stringify(forgeSpec(JSON.parse(JSON.stringify(F.spec)))) === JSON.stringify(F.spec), JSON.stringify(F.spec));
  const foe = F.install('forgedFoe', spec);
  fresh(0, 2.2);
  let e = solo('samurai', V(0, 0, 0).clone()); e.setWeapon('forgedFoe'); step(240);
  check('Ein Gegner führt eine fremde geschmiedete Klinge', WEAPONS.forgedFoe === foe && e.weapon.def === foe && P.weapon.def === mine && MOVESETS.forgedFoe === MOVESETS.katana && sane() === '', sane());
  g.resetArena(); g.standoff.cancel(); step(5);
  e = dummy('samurai', V(0, 0, -3).clone()); e.setWeapon('katana'); fresh(0, 4); step(5); draw();
  const geo0 = g.renderer.info.memory.geometries;
  e.setWeapon('forgedFoe'); step(3); draw();
  const geo1 = g.renderer.info.memory.geometries;
  e.setWeapon('katana'); F.uninstall('forgedFoe'); step(3); draw();
  check('… und danach ist sie restlos weg', !WEAPONS.forgedFoe && geo1 > geo0 && g.renderer.info.memory.geometries === geo0, [geo0, geo1, g.renderer.info.memory.geometries]);
}

// ---- forging again and again leaves nothing in the graphics card, the world or the page
{
  for (const e of [...g.npcs]) g.removeNpc(e);
  fresh(0, 4); step(5); draw();
  const m0 = { geo: g.renderer.info.memory.geometries, bodies: g.world.bodies.length, scene: g.scene.children.length, dom: document.querySelectorAll('body *:not(#callouts *)').length, prog: g.renderer.info.programs.length };
  for (let i = 0; i < 8; i++) { set({ len: (i % 5 - 2) / 2, weight: (i % 3 - 1), sori: (i % 4 - 1.5) / 1.5, grip: (i % 2) * 2 - 1, tsuba: i % 3, ito: i % 6, name: 'N' + i }); F.forge(); step(2); draw(); }
  g.setPlayerWeapon('katana'); step(2); draw(); g.setPlayerWeapon('forged'); step(2); draw();
  const m1 = { geo: g.renderer.info.memory.geometries, bodies: g.world.bodies.length, scene: g.scene.children.length, dom: document.querySelectorAll('body *:not(#callouts *)').length, prog: g.renderer.info.programs.length };
  check('Achtmal neu geschmiedet: keine Geometrie, kein Körper, kein Element bleibt zurück', m1.geo <= m0.geo && m1.bodies === m0.bodies && m1.scene === m0.scene && m1.dom === m0.dom, [m0, m1]);
  check('Schmieden braucht keinen neuen Shader', m1.prog === m0.prog, [m0.prog, m1.prog]);
  // nothing is written to the page or to storage while the game simply runs
  let writes = 0, puts = 0;
  const mo = new MutationObserver((l) => { writes += l.length; });
  mo.observe(q('#forge'), { subtree: true, childList: true, characterData: true, attributes: true });
  mo.observe(btn, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title', 'hidden'] });
  const put = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) { if (k === KEY) puts++; return put.call(this, k, v); };
  solo('ronin', V(0, 0, -3).clone()); g.input.lmbPressed = true; step(240); await tick();
  mo.disconnect(); Storage.prototype.setItem = put;
  check('Im Kampf schreibt die Schmiede nichts auf die Seite und nichts in den Speicher', writes === 0 && puts === 0, [writes, puts]);
}

// ---- reset in the middle, then everything taken away again
{
  for (const e of [...g.npcs]) g.removeNpc(e);
  fresh(0, 4); g.input.lmbPressed = true; step(8);
  set({ len: 1, weight: 1, sori: 1, grip: 1, name: 'Mitten' }); const ok = F.forge(); step(30);
  check('Mitten im Hieb neu geschmiedet: kein Absturz, die neue Klinge in der Hand', ok && P.weapon.def === F.def && P.weapon.attached && sane() === '', sane());
  g.input.lmbPressed = true; step(6); g.resetArena(); g.standoff.cancel(); step(10);
  check('Reset mitten im Hieb: die Klinge bleibt die des Spielers', P.weapon.def === F.def && P.weapon.attached && g.arena.rack.slots.length === 7 && !F.slot.mesh.visible);
  // down on the ground with it: no forging, and wiping waits for the next reset
  P.inj.wound('torso', 9, 'cut', 0); step(40);
  g.menu.toggle(true); slide('len', 0);
  check('Am Boden wird nicht geschmiedet', P.state !== 'active' && F.refusal === 'down' && q('#forge-go').disabled && q('#forge-note').textContent === 'Erst wieder aufstehen' && F.forge() === false, [P.state, F.refusal]);
  g.menu.toggle(false);
  g.progress.wipe(); step(20);
  check('Am Boden gelöscht: kein Absturz, die Klinge ist nicht mehr zu haben', F.def === null && !WEAPONS.forged && btn.hidden && F.orphan === true && localStorage.getItem(KEY) === null && sane() === '', sane());
  g.resetArena(); g.standoff.cancel(); step(10); draw();
  check('… nach dem Reset hält er die Katana', P.weapon.def.key === 'katana' && P.weapon.attached && F.orphan === false && sane() === '');
  const e1 = empty();
  check('Alles weg: Ständer und Leiste wie am Anfang', g.arena.rack.slots.length === 6 && !F.stand.visible && !F.body.world && !F.slot.mesh && btn.hidden && !document.querySelector('#weapon-buttons.seven'), [g.arena.rack.slots.length, F.stand.visible]);
  check('… und die Welt ist so groß wie vor der ersten Klinge', e1.bodies === e0.bodies && e1.scene <= e0.scene + 2, [e0, e1]);
  g.menu.toggle(true); await tick();
  check('… die Schmiede beginnt wieder kostenlos', q('#forge-go').textContent === 'Schmieden · kostenlos' && q('#forge-state').textContent.includes('noch nichts geschmiedet') && q('#forge-len').value === '0', q('#forge-go').textContent);
  g.menu.toggle(false);
}

// ---- English
{
  const GERMAN = /[äöüÄÖÜß]|\b(und|der|die|das|den|dem|nicht|mit|für|eine?|ist|im|zum|zur|auf|oder|wenn|dann|noch|hier|sich)\b/;
  const left = () => {
    const out = [];
    for (const root of [q('#forge'), q('#forge-head'), btn, $('prompt'), $('weapon-label')]) {
      const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = it.nextNode(); n; n = it.nextNode()) if (GERMAN.test(n.nodeValue) || /Klinge|Schmied|Griff|nehmen|Ehre|kurz|lang\b|schwer|leicht|gerade/.test(n.nodeValue)) out.push(n.nodeValue.trim().slice(0, 50));
      for (const el of [root, ...root.querySelectorAll('[title]')]) if (el.title && (GERMAN.test(el.title) || /Klinge|kurz|lang\b|schwer|leicht|Griff/.test(el.title))) out.push('title: ' + el.title);
    }
    return out;
  };
  g.i18n.set('en'); await tick();
  g.progress.honor = 10;
  g.menu.toggle(true); await tick();
  const t0 = q('#forge-go').textContent;
  set({ len: 1, weight: 1, sori: 1, grip: 1, name: '' }); q('#forge-go').click(); step(2); await tick();
  slide('len', -1); slide('weight', -1); slide('sori', -1); slide('grip', -1); await tick();
  check('Englisch: die Schmiede ist übersetzt', t0 === 'Forge it · free' && q('#forge-head').textContent.startsWith('Forge') && q('#forge-go').textContent === `Forge anew · ${FORGE_COST} honour` && q('#forge-note').textContent === `You are ${FORGE_COST - 10} honour short`, [t0, q('#forge-go').textContent, q('#forge-note').textContent]);
  g.menu.toggle(false);
  g.setPlayerWeapon('katana'); for (const e of [...g.npcs]) g.removeNpc(e);
  fresh(F.slot.world.x, F.slot.world.z + 0.1); step(3); await tick();
  check('Englisch: der Ständer bietet die Klinge auf Englisch an', $('prompt').textContent.includes('take your own blade') && $('prompt').textContent.includes('long · heavy · deeply curved · long grip'), $('prompt').textContent);
  g.setPlayerWeapon('forged'); step(2); await tick();
  check('Englisch: nichts Deutsches bleibt in der Schmiede stehen', left().length === 0 && $('weapon-label').textContent === 'Own blade', left());
  g.progress.honor = 500; g.menu.toggle(true); set({ ...F.spec, name: 'Kotetsu' }); q('#forge-go').click(); g.menu.toggle(false);
  g.setPlayerWeapon('katana'); fresh(F.slot.world.x, F.slot.world.z + 0.1); step(3); await tick();
  check('Englisch: auch mit eigenem Namen', $('prompt').textContent.includes('take Kotetsu'), $('prompt').textContent);
  g.i18n.set('de'); await tick();
  check('Zurück auf Deutsch: alles wieder deutsch', q('#forge-head').textContent.startsWith('Schmiede') && $('prompt').textContent.includes('Kotetsu nehmen') && q('#forge-go').textContent === 'Geschmiedet', [$('prompt').textContent, q('#forge-go').textContent]);
}
g.progress.wipe(); step(5);
check('Am Ende ist alles an seinem Platz', sane() === '' && !WEAPONS.forged && localStorage.getItem(KEY) === null, sane());

// ---- a forged blade in somebody else's hand (what a shadow duel asks for)
{
  play('duel'); g.standoff.cancel(); step(5); fresh(0, 6);
  const e = dummy('ronin', V(0, 0, -3).clone()); step(5);
  const other = { len: 0.5, weight: 0.2, sori: -0.3, grip: 0.1, tsuba: 0, ito: 1, name: 'Fremd' };
  check('Ein Gegner bekommt eine fremde geschmiedete Klinge in die Hand', g.forge.applyTo(e, other) === true && e.weapon.def.key === 'forgedFoe', e.weapon.def.key);
  step(120);
  check('… und steht damit sicher', sane() === '' && e.state === 'active', sane());
  check('Unsinn als Bauplan wird abgelehnt, ohne etwas zu ändern', g.forge.applyTo(e, null) === false && g.forge.applyTo(null, other) === false && e.weapon.def.key === 'forgedFoe');
  if (g.forge.spec) { check('Der eigene Bauplan gibt ihm die Klinge des Spielers', g.forge.applyTo(e, g.forge.spec) && e.weapon.def.key === 'forged', e.weapon.def.key); }
  play('duel'); g.standoff.cancel(); step(5);
}
