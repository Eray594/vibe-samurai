// Schools (src/schools.js): bought with honour in the dōjō, exactly one active, each a way of fighting with its price.
// The numbers are measured against the default school and have to stay inside the bands stated in the checks.
const { WEAPONS } = await import('/src/weapons.js');
const { DEFLECT_WINDOW, MOVESETS } = await import('/src/combat.js');
const { TUNE } = await import('/src/schools.js');
const tick = () => new Promise((r) => setTimeout(r, 0));
begin(); play('duel'); g.standoff.cancel(); step(10);
g.settings.set('standoff', false); g.settings.set('replay', false); g.settings.set('aimCuts', false); g.settings.set('sideGuard', false);
const S = g.schools, KEY = 'vibesamurai.schools';
const near = (a, b, tol = 0.011) => Math.abs(a - b) <= tol;
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return 'kaputt'; } };
const log = [];
const probe = { key: 'probeS', hit(k, a, sev) { if (a === P && sev > 0) log.push(sev); } };
g.features.add(probe);
/** Begin the next cut the way the mouse does; returns the running attack. */
const cut = (hold = false) => {
  const before = ctl.runner.a;
  for (let i = 0; i < 120; i++) {
    const a0 = ctl.runner.a;
    if (!a0 || a0.phase === 'recover') g.input.lmbPressed = true;
    g.input.lmb = hold;
    step(1);
    const a = ctl.runner.a;
    if (a && a !== before) return a;
  }
  return null;
};
const idle = () => { g.input.lmb = false; for (let i = 0; i < 200 && ctl.runner.busy; i++) step(1); };
/** A clean start: nobody about, the player rested and calm (no chain running). */
const calm = (x = 0, z = 4) => { for (const e of [...g.npcs]) g.removeNpc(e); fresh(x, z); ctl.comboT = 9; ctl.counterT = 0; P.posture = 0; step(3); };
/** What the school makes of a severity of 1 for the cut that is running (as bodyHit asks it). */
const mul = (e = null) => { P.weapon.contactT = g.time; P.atk = ctl.runner.a; return g.features.pass('damage', 1, e, P, 'torso', 'cut'); };
const own = (key) => { g.progress.honor = Math.max(g.progress.honor, 5000); return S.owns(key) || S.buy(key); };
const pick = (key, weapon) => { own(key); S.choose(key); if (weapon && P.weapon.def.key !== weapon) g.setPlayerWeapon(weapon); step(2); };

// ------------------------------------------------------------------ the default: nothing changes
check('Anfangs ist die Schule des einen Schwertes gewählt', S.active === 'itto' && S.owns('itto') && !P.school && !P.offBlade && !P.leftHand && !P.bothSides, [S.active, P.school]);
check('Es gibt fünf Schulen, jede mit Namen, Zeichen und Beschreibung', S.list.length === 5 && S.list.every((s) => s.key && s.name && s.glyph && s.desc && Array.isArray(s.weapons)), S.list.map((s) => s.key));
const paid = S.list.filter((s) => s.cost > 0);
check('Die Preise liegen zwischen 300 und 700 Ehre und steigen', paid.length === 4 && paid.every((s, i) => s.cost >= 300 && s.cost <= 700 && (i === 0 || s.cost > paid[i - 1].cost)), paid.map((s) => s.cost));
check('Jede Schule nennt ihren Gewinn und ihren Preis', paid.every((s) => s.desc.includes('Gewinn:') && s.desc.includes('Preis:')));
check('Ohne Schule sind die Grundwerte die alten', g.perk.deflect === 1 && g.perk.iai === 1 && g.perk.dmg === 1 && near(P.postureMax, 1.25), g.perk);
check('Ohne Schule steht nichts neben der Haltung im HUD', $('school-label').textContent === '' && $('stance').textContent === 'Chūdan · Katana', $('stance').textContent);
{
  calm();
  const a = cut();
  check('Ohne Schule ist ein Hieb genau der alte', !!a && a.name === 'kesaR' && a.windDur === WEAPONS.katana.swing.wind && a.recoverDur === WEAPONS.katana.swing.recover && a.dmgMul === undefined && !a.noCharge && !a.off && mul() === 1,
    a && [a.name, a.windDur, a.recoverDur, a.dmgMul]);
  idle();
  g.setPlayerWeapon('yari'); calm();
  const names = []; for (let i = 0; i < 4; i++) names.push(cut()?.name);
  check('Ohne Schule ist die Folge mit dem Speer die alte', names.join() === MOVESETS.yari.combo.join(), names);
  idle(); g.setPlayerWeapon('katana');
}

// ------------------------------------------------------------------ the dōjō: buying and choosing
g.input.locked = false; step(2); g.menu.toggle(true); await tick();
const box = $('schools');
const btn = (key) => box.querySelector(`button[data-school="${key}"]`);
check('Im Dōjō gibt es den Abschnitt „Schule“ mit allen fünf', !!box && box.querySelectorAll('.item').length === 5 && $('menu').textContent.includes('Schule') && $('school-now').textContent.includes('Ittō-ryū'), box?.children.length);
check('Der Abschnitt steht im Dōjō-Menü hinter dem Laden', $('shop').compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING && $('menu').contains(box));
check('Ohne Ehre ist keine Schule zu haben', g.progress.honor === 0 && paid.every((s) => btn(s.key).disabled) && btn('itto').disabled && btn('itto').textContent === 'Gewählt', paid.map((s) => btn(s.key).textContent));
check('Kaufen ohne genug Ehre schlägt fehl und kostet nichts', S.buy('muso') === false && !S.owns('muso') && S.active === 'itto' && g.progress.honor === 0 && stored() === null, stored());
check('Eine Schule, die einem nicht gehört, lässt sich nicht wählen', S.choose('niten') === false && S.active === 'itto');
check('Eine unbekannte Schule gibt es nicht', S.buy('ninja') === false && S.choose('ninja') === false && !S.owns('ninja') && S.active === 'itto');
g.progress.honor = 299; g.menu.refresh();
check('Ein Ehrenpunkt zu wenig reicht nicht', btn('muso').disabled && S.buy('muso') === false && g.progress.honor === 299);
g.progress.honor = 320; g.progress.store(); g.menu.refresh();
check('Mit genug Ehre wird der Knopf frei', !btn('muso').disabled && btn('muso').textContent === '300 Ehre' && btn('hozoin').disabled, btn('muso').textContent);
btn('muso').click(); await tick();
check('Ein Klick kauft die Schule: die Ehre ist bezahlt, sie ist gewählt und gespeichert', S.owns('muso') && S.active === 'muso' && g.progress.honor === 20 && JSON.parse(localStorage.getItem('vibesamurai.save')).honor === 20
  && stored()?.active === 'muso' && stored()?.owned.join() === 'muso', [g.progress.honor, stored()]);
check('Das Menü zeigt den neuen Stand', btn('muso').textContent === 'Gewählt' && btn('muso').disabled && btn('itto').textContent === 'Wählen' && !btn('itto').disabled && $('school-now').textContent.includes('Musō Shinden-ryū')
  && $('shop-honor').textContent.includes('20 Ehre'), [btn('muso').textContent, $('shop-honor').textContent]);
check('Zweimal kaufen geht nicht', S.buy('muso') === false && g.progress.honor === 20);
btn('itto').click(); await tick();
check('Ein Klick auf eine eigene Schule wählt sie', S.active === 'itto' && stored().active === 'itto' && stored().owned.join() === 'muso' && btn('itto').textContent === 'Gewählt' && btn('muso').textContent === 'Wählen');
check('Die Schule steht im HUD neben der Haltung, die erste nicht', $('school-label').textContent === '' && (S.choose('muso'), $('school-label').textContent === ' · 居') && $('school-label').title === 'Musō Shinden-ryū' && !$('school-label').classList.contains('off'), $('stance').textContent);
{
  const a = $('school-label').getBoundingClientRect(), b = $('player-panel').getBoundingClientRect();
  check('Die Zeile mit der Schule bleibt in ihrer Tafel', a.width > 0 && a.right <= b.right + 0.5 && a.bottom <= b.bottom + 0.5 && $('stance').scrollWidth <= $('stance').clientWidth + 1, [a.right, b.right]);
  // the longest line there is must still be one line (a second one would make the whole panel jump)
  const one = $('stance').getBoundingClientRect().height;
  $('stance-label').textContent = 'Schwert in der Scheide'; $('weapon-label').textContent = 'Naginata';
  const long = $('stance').getBoundingClientRect().height;
  g.lastStance = g.lastWeapon = null;
  check('Auch mit dem längsten Text bleibt die Zeile einzeilig', long === one && $('school-label').getBoundingClientRect().right <= b.right, [one, long]);
}
g.menu.toggle(false); g.input.locked = true; step(2);

// ------------------------------------------------------------------ Musō Shinden-ryū: out of the scabbard
{
  pick('muso', 'katana');
  check('Iai: das Ziehen lädt schneller', near(g.perk.iai, TUNE.muso.iai) && g.perk.iai < 1, g.perk.iai);
  calm();
  const a1 = cut(), m1 = mul();
  check('Iai: der erste Hieb aus der Ruhe kommt schneller und trifft härter (Band 1,2 bis 1,4)', a1.windDur < WEAPONS.katana.swing.wind * 0.75 && m1 >= 1.2 && m1 <= 1.4, [a1.windDur, m1]);
  const m = [m1];
  for (let i = 0; i < 5; i++) { cut(); m.push(mul()); }
  check('Iai: jeder weitere Hieb der Kette verliert an Kraft', m[1] < 1 && m[2] < m[1] && m[3] < m[2] && m[3] <= m[0] * 0.5 && m[5] >= 0.5, m.map((v) => +v.toFixed(2)));
  const sum = (n) => m.slice(0, n).reduce((x, y) => x + y, 0) / n;
  check('Iai ist ein Tausch: zwei bis drei Hiebe wiegen wie ohne Schule (±20 %), sechs deutlich weniger', sum(2) >= 0.8 && sum(2) <= 1.2 && sum(3) >= 0.8 && sum(3) <= 1.2 && sum(6) < 0.85 && sum(6) > 0.6, [sum(2), sum(3), sum(6)].map((v) => +v.toFixed(2)));
  idle(); step(40);
  ctl.comboT = 0.3;                                   // (the last cut is only a moment ago: this one is not out of the calm)
  const a7 = cut();
  check('Iai: kurz nach einer Kette ist der nächste Hieb kein erster', mul() < 1 && a7.windDur >= WEAPONS.katana.swing.wind * 0.5, mul());
  idle();
  // out of the perfect dodge
  calm(); cut(); cut(); idle(); ctl.comboT = 0.2;
  g.features.call('dodge', P, true);
  cut();
  check('Iai: der Hieb nach perfektem Ausweichen trifft am härtesten (Band 1,25 bis 1,45)', mul() >= 1.25 && mul() <= 1.45, mul());
  cut();
  check('Iai: … aber nur der eine', mul() < 1, mul());
  idle();
  g.features.call('dodge', P, false); ctl.comboT = 0.2; cut(); const plain = mul(); idle();
  check('Iai: ein gewöhnlicher Ausweichschritt gibt nichts', plain < 1.25, plain);
  // the draw itself
  calm(); K.add('KeyB'); step(60); K.delete('KeyB'); step(2);
  check('Iai: auch das Ziehen (B) trifft härter', ctl.runner.a?.name === 'iai' && mul() > 1.1 && mul() <= 1.3, [ctl.runner.a?.name, mul()]);
  idle();
  // a real blade on a real body: the same contact, with and without the school
  const land = () => { const e = dummy('ronin', V(0, 0, 2.6).clone()); e.inj.armor = 0; step(3); calm0(); cut(); log.length = 0; P.liveT = 1; P.momentum = 1; P.swingHeavy = false; P.weapon.lastHit.clear(); P.weapon.blockedUntil = 0; g.assistCut(P, e); idle(); return log[0] || 0; };
  const calm0 = () => { fresh(0, 4); ctl.comboT = 9; step(2); };
  const withSchool = land();
  S.choose('itto'); const without = land(); S.choose('muso');
  check('Iai: gemessen an einem Körper schneidet der erste Hieb 20–40 % tiefer als ohne Schule', without > 0.2 && withSchool / without >= 1.2 && withSchool / without <= 1.4, [without, withSchool]);
  // the price is paid in posture damage as well
  calm(); cut(); const pm1 = P.postureMul; cut(); cut(); cut(); const pm4 = P.postureMul; idle();
  check('Iai: auch der Druck auf die Haltung fällt mit der Kette', pm1 > 1.2 && pm4 < 0.6, [pm1, pm4]);
  // the wrong weapon
  g.setPlayerWeapon('yari'); step(2); calm();
  const ay = cut();
  check('Iai mit dem Speer: die Schule wirkt nicht, und das HUD zeigt es', ay.dmgMul === undefined && mul() === 1 && ay.windDur === WEAPONS.yari.swing.wind && g.perk.iai === 1 && $('school-label').classList.contains('off') && $('school-label').title === 'Die Schule wirkt mit dieser Waffe nicht',
    [ay.dmgMul, g.perk.iai, $('school-label').className]);
  idle();
  g.input.locked = false; step(1); g.menu.toggle(true); await tick();
  check('… und das Dōjō sagt es', !!box.querySelector('.item.on .unfit') && box.querySelectorAll('.unfit').length === 1, box.querySelector('.item.on')?.textContent.slice(-60));
  g.menu.toggle(false); g.input.locked = true;
  g.setPlayerWeapon('katana'); step(2);
  check('Zurück am Schwert wirkt sie wieder', near(g.perk.iai, TUNE.muso.iai) && !$('school-label').classList.contains('off') && $('school-label').title === 'Musō Shinden-ryū');
  // with the master's hand from the shop both count
  g.progress.owned.add('iai'); g.perks.rebase();
  check('Iai: mit der Meisterhand aus dem Laden zählt beides', near(g.perk.iai, 0.66 * TUNE.muso.iai, 0.001), g.perk.iai);
  g.progress.owned.delete('iai'); g.perks.rebase();
}

// ------------------------------------------------------------------ Hōzōin-ryū: the spear
{
  S.choose('itto'); g.setPlayerWeapon('yari'); step(2);
  /** One thrust into the empty yard: how far the body went, how far the point reached, how long the recovery is. */
  const thrust = () => {
    calm(0, 5); step(20);
    const z0 = P.core.position.z; let tip = 0;
    const a = cut(), rec = a.recoverDur;
    for (let i = 0; i < 90 && ctl.runner.busy; i++) { step(1); tip = Math.max(tip, z0 - P.weapon.worldPoint(P.weapon.tipLocal).z); }
    return { go: z0 - P.core.position.z, tip, rec, name: a.name, lunge: !!a.lunge };
  };
  const t0 = thrust();
  pick('hozoin', 'yari');
  const t1 = thrust();
  check('Speer: der Stoß trägt weiter (0,15 bis 0,8 m mehr Reichweite)', t0.name === 'tsuki' && t1.name === 'tsuki' && t1.lunge && t1.tip - t0.tip >= 0.15 && t1.tip - t0.tip <= 0.8 && t1.go > t0.go, [t0.tip, t1.tip, t0.go, t1.go].map((v) => +v.toFixed(2)));
  check('Speer: der Stoß ist schneller zurück (Band 60–80 % der Zeit)', t1.rec / t0.rec >= 0.6 && t1.rec / t0.rec <= 0.8, [t0.rec, t1.rec]);
  calm();
  const names = [], mm = [];
  for (let i = 0; i < 5; i++) { names.push(cut()?.name); mm.push(mul()); }
  idle();
  check('Speer: die eigene Folge ist Stich, Feger, Stich', names.slice(0, 3).join() === 'tsuki,yokoR,tsuki' && names.join() !== MOVESETS.yari.combo.join(), names);
  check('Speer: der Preis an der Stange ist ein schwächerer Feger (Band 0,8 bis 0,9), der Stich bleibt', mm[0] === 1 && mm[2] === 1 && mm[1] >= 0.8 && mm[1] <= 0.9, mm);
  g.setPlayerWeapon('naginata'); step(2); calm();
  const nn = []; for (let i = 0; i < 3; i++) nn.push(cut()?.name); idle();
  check('Speer: auch die Naginata sticht, fegt, sticht', nn.join() === 'tsuki,yokoL,tsuki', nn);
  // a thrust that is deflected costs less
  const deflected = () => {
    g.setPlayerWeapon('yari'); step(2); fresh(0, 2.4); ctl.comboT = 9;
    const e = dummy('ronin', V(0, 0, 0).clone()); step(3);
    const a = cut(); P.atk = a; P.posture = 0; P.staggerT = 0;
    e.intent.mode = 'parry'; e.aiDeflect = true; P.weapon.blockedUntil = 0;
    g.guardHit(e, P, P.weapon, V(0, 1.2, 0.6).clone(), 9);
    step(1);
    return { posture: P.posture, stagger: P.staggerT, thrust: !!a.thrust };
  };
  const d1 = deflected();
  S.choose('itto'); const d0 = deflected(); S.choose('hozoin');
  check('Speer: ein abgewehrter Stoß kostet weniger Haltung und weniger Zeit (Band 50–85 %)', d0.thrust && d0.posture > 0.15 && d1.posture / d0.posture >= 0.5 && d1.posture / d0.posture <= 0.85 && d1.stagger < d0.stagger * 0.85 && d1.stagger > 0,
    [d0, d1]);
  // the price: swords are slower
  g.setPlayerWeapon('katana'); step(2); calm();
  const ak = cut();
  check('Speer: der Preis mit dem Schwert sind langsamere Hiebe (Band 15–30 % länger)', ak.windDur / WEAPONS.katana.swing.wind >= 1.15 && ak.windDur / WEAPONS.katana.swing.wind <= 1.3 && ak.recoverDur > WEAPONS.katana.swing.recover && mul() === 1,
    [ak.windDur, WEAPONS.katana.swing.wind]);
  idle();
  check('Speer: mit dem Schwert zeigt das HUD, dass der Gewinn fehlt', $('school-label').classList.contains('off') && $('school-label').textContent.includes('槍'));
  g.setPlayerWeapon('kanabo'); step(2); calm();
  const ac = cut();
  check('Speer: mit der Keule ändert die Schule nichts', ac.windDur === WEAPONS.kanabo.swing.wind && ac.recoverDur === WEAPONS.kanabo.swing.recover && mul() === 1, [ac.windDur, ac.recoverDur]);
  idle(); g.setPlayerWeapon('katana'); step(2);
}

// ------------------------------------------------------------------ Niten Ichi-ryū: two swords
{
  S.choose('itto'); g.setPlayerWeapon('katana'); step(2);
  // references without the school
  const assisted = () => { const e = dummy('ronin', V(0, 0, 2.6).clone()); e.inj.armor = 0; step(3); fresh(0, 4); ctl.comboT = 9; step(2); cut(); log.length = 0; P.liveT = 1; P.momentum = 1; P.swingHeavy = false; P.weapon.lastHit.clear(); P.weapon.blockedUntil = 0; g.assistCut(P, e); idle(); return log[0] || 0; };
  const full = assisted();
  /** A blow caught on the guard of a dummy with endless posture: what it costs him. */
  const blocked = () => { const e = dummy('ronin', V(0, 0, -4).clone()); e.postureMax = 50; step(3); fresh(0, 6); ctl.comboT = 9; step(2); cut(); P.atk = ctl.runner.a; P.momentum = 1; P.swingHeavy = false; e.intent.mode = 'parry'; e.aiDeflect = false; P.weapon.blockedUntil = 0; const p = e.posture; g.guardHit(e, P, P.weapon, V(0, 1.2, -3.5).clone(), 9); const d = e.posture - p; idle(); return d; };
  const press0 = blocked();
  calm(); g.input.rmbPressed = true; g.input.rmb = true; step(1); const win0 = P.deflectWindow; g.input.rmb = false; step(5);

  own('niten'); calm();
  let scene0 = g.scene.children.length, bodies0 = g.world.bodies.length;
  S.choose('niten');
  let ob = P.offBlade;
  check('Zwei Schwerter: ein Wakizashi liegt in der linken Hand', !!ob && ob.model.parent === P.parts.fArmL && ob.model.visible && P.leftHand === ob.hand && ob.model.children.length > 0, !!ob);
  check('Zwei Schwerter: es ist ein Modell am Arm, kein Körper in der Physik, kein neues Ding im Hof', g.scene.children.length === scene0 && g.world.bodies.length === bodies0, [scene0, g.scene.children.length, bodies0, g.world.bodies.length]);
  calm(); step(30);
  {
    // the fist really is where the hilt is, and the blade points forward out of the guard
    const m = ob.model; m.updateWorldMatrix(true, false);
    const hilt = V(0, -0.075, 0).clone().applyMatrix4(m.matrixWorld), tip = V(0, 0.5, 0).clone().applyMatrix4(m.matrixWorld);
    const fist = V(0, -0.325, -0.008).clone().applyMatrix4(P.parts.fArmL.matrixWorld);
    const me = P.getPos();
    check('Zwei Schwerter: die Faust sitzt am Griff, die Klinge zeigt links vor dem Körper nach vorn', hilt.distanceTo(fist) < 0.02 && tip.z < hilt.z - 0.3 && hilt.x < me.x - 0.1 && tip.y > hilt.y && Math.abs(tip.distanceTo(hilt) - 0.575) < 0.01,
      [hilt.distanceTo(fist), tip.z - hilt.z, hilt.x - me.x]);
    const sh = V(-0.21, 0.52, 0).clone().applyQuaternion(P.yawQuat()).add(me);
    check('Zwei Schwerter: der linke Arm reicht bis zur Klinge (nichts schwebt)', fist.distanceTo(sh) < 0.66, fist.distanceTo(sh));
  }
  check('Zwei Schwerter: die Deckung hält beide Seiten', P.bothSides === true);
  check('Zwei Schwerter: das Abwehrfenster ist weiter (Band 20–40 %)', near(g.perk.deflect, TUNE.niten.deflect) && (() => { calm(); g.input.rmbPressed = true; g.input.rmb = true; step(1); const w = P.deflectWindow; g.input.rmb = false; step(5); return w / win0 >= 1.2 && w / win0 <= 1.4 && near(win0, DEFLECT_WINDOW); })(), [win0, P.deflectWindow]);
  {
    // a cut that comes in on the side the blade is not on
    const wrong = (fresh0) => {
      g.settings.set('sideGuard', true);
      fresh(0, 2); const e = dummy('ronin', V(0, 0, 0.6).clone()); e.setWeapon('katana'); step(3);
      g.input.rmb = true; g.input.rmbPressed = true; step(fresh0 ? 2 : 40);
      ctl.blockSide = 1; ctl.sideSet = true; P.posture = 0;
      const said = []; const co = g.callout; g.callout = (t, ...r) => { said.push(t); return co.call(g, t, ...r); };
      e.atk = { name: 'kesaL', phase: 'strike' }; e.weapon.blockedUntil = 0; e.aiDeflect = false;
      g.guardHit(P, e, e.weapon, P.getPos().add(V(-0.3, 0.3, -0.4).clone()), 9);
      g.callout = co; g.input.rmb = false; e.atk = null; step(3); g.settings.set('sideGuard', false);
      return { posture: P.posture, said };
    };
    const two = wrong(false), twoFresh = wrong(true);
    S.choose('itto'); const one = wrong(false), oneFresh = wrong(true); S.choose('niten'); ob = P.offBlade;
    check('Zwei Schwerter: keine „FALSCHE SEITE“ mehr, der Block kostet nur das Übliche (Band 50–70 % davon)', one.said.includes('FALSCHE SEITE') && !two.said.includes('FALSCHE SEITE') && two.posture > 0 && two.posture / one.posture >= 0.5 && two.posture / one.posture <= 0.7,
      [one, two]);
    check('Zwei Schwerter: auch auf der falschen Seite wird rechtzeitig abgewehrt', twoFresh.said.includes('ABGEWEHRT!') && !oneFresh.said.includes('ABGEWEHRT!'), [oneFresh.said, twoFresh.said]);
  }
  // the price: less in every cut, and no charged blow
  calm();
  const a1 = cut(true); const m1 = mul();
  let charged = 0; for (let i = 0; i < 50 && ctl.runner.a === a1 && a1.phase === 'wind'; i++) { step(1); charged = Math.max(charged, a1.charge); }
  g.input.lmb = false;
  check('Zwei Schwerter: jeder Hieb hat weniger Wucht (Band 0,7 bis 0,85)', m1 >= 0.7 && m1 <= 0.85 && near(P.postureMul, TUNE.niten.posture), [m1, P.postureMul]);
  check('Zwei Schwerter: kein aufgeladener schwerer Hieb', charged === 0 && !a1.heavy && a1.noCharge, [charged, a1.heavy]);
  idle();
  const press1 = blocked();
  check('Zwei Schwerter: der Hieb drückt weniger auf die Haltung (Band 70–90 %)', press0 > 0.1 && press1 / press0 >= 0.7 && press1 / press0 <= 0.9, [press0, press1]);
  // the left hand's cut
  let offN = 0; const offSev = []; const lc = S.leftCut;
  S.leftCut = function (k, c, cdef) { const n = log.length; offN++; lc.call(this, k, c, cdef); if (log.length > n) offSev.push(log[log.length - 1]); };
  const follow = (dist, setup) => {
    for (let i = 0; i < 60 && ob.t >= 0; i++) step(1);
    fresh(0, dist); ctl.comboT = 9; const e = dummy('ronin', V(0, 0, 0).clone()); e.inj.armor = 0; e.postureMax = 50; step(3);
    setup?.(e);
    offN = 0; offSev.length = 0; let moved = 0, started = false;
    const a = cut();
    for (let i = 0; i < 80; i++) { setup?.(e); step(1); if (ob.t >= 0) started = true; if (started) moved = Math.max(moved, ob.hand.distanceTo(P.leftHand === ob.hand ? V(-0.3, 0.13, -0.32) : ob.hand)); if (!ctl.runner.busy && ob.t < 0 && i > 20) break; }
    return { e, a, started, n: offN, sev: offSev.slice(), moved };
  };
  const f1 = follow(1.5);
  check('Zwei Schwerter: dem Hieb folgt ein Schnitt der Linken, und er trifft', f1.a.off && f1.started && f1.n === 1 && f1.sev.length === 1 && f1.sev[0] > 0.05 && f1.moved > 0.25, [f1.started, f1.n, f1.sev, f1.moved]);
  check('Zwei Schwerter: der Schnitt der Linken ist ein kleiner (Band 20–45 % eines vollen Hiebs)', f1.sev[0] / full >= 0.2 && f1.sev[0] / full <= 0.45, [f1.sev[0], full]);
  {
    const total = TUNE.niten.cut + f1.sev[0] / full;
    check('Zwei Schwerter sind ein Tausch: Hieb und Schnitt zusammen wiegen wie ein Hieb ohne Schule (Band 0,9 bis 1,2)', total >= 0.9 && total <= 1.2, total);
  }
  const f2 = follow(6);
  check('Zwei Schwerter: außer Reichweite trifft die Linke niemanden', f2.started && f2.n === 1 && f2.sev.length === 0, [f2.n, f2.sev]);
  {
    const f3 = follow(1.5, (e) => { e.intent.mode = 'parry'; e.aiDeflect = false; e.yawActual = Math.PI; e.intent.yaw = Math.PI; });
    check('Zwei Schwerter: auf eine Deckung trifft auch die Linke nur die Klinge', f3.sev.length === 0 && f3.e.posture > 0 && Object.values(f3.e.inj.parts).every((v) => v === 0), [f3.sev, f3.e.posture]);
  }
  {
    // not after a thrust, not without the left arm, not when the right arm is gone
    g.setPlayerWeapon('wakizashi'); step(2); ob = P.offBlade;
    check('Zwei Schwerter gelten auch mit dem Wakizashi in der Rechten', !!P.offBlade && P.offBlade.model.parent === P.parts.fArmL && P.bothSides);
    fresh(0, 1.4); ctl.comboT = 9; dummy('ronin', V(0, 0, 0).clone()).postureMax = 50; step(3);
    cut(); cut(); const at = cut();
    check('Zwei Schwerter: nach einem Stich folgt kein Schnitt der Linken', at.name === 'tsuki' && at.thrust && !at.off, [at.name, at.off]);
    idle(); g.setPlayerWeapon('katana'); step(40); ob = P.offBlade;
    const f4 = follow(1.5, () => { P.inj.parts.armL = 1.1; });
    check('Zwei Schwerter: mit zerschlagenem linken Arm gibt es keinen Schnitt der Linken', !f4.started && f4.n === 0, [f4.started, f4.n]);
    fresh(0, 4); P.inj.parts.armR = 1.1; step(3);
    check('Zwei Schwerter: ist der Schwertarm verloren, nimmt die Linke das lange Schwert und das kurze verschwindet', P.offHanded && !P.offBlade.model.visible);
    fresh(0, 4); step(3);
    check('… und ist nach der Heilung wieder da', !P.offHanded && P.offBlade.model.visible);
    const limb = P.sever('fArmL', V(1, 0, 0).clone(), 3); step(5);
    check('Zwei Schwerter: ein abgetrennter linker Arm nimmt die Klinge mit', !!limb && !P.parts.fArmL.visible && g.limbs.includes(limb) && limb.meshes.fArmL.children.length === P.parts.fArmL.children.length);
    g.resetArena(); g.standoff.cancel(); step(5);
    check('… und nach dem Reset ist alles wieder an seinem Platz', P.parts.fArmL.visible && P.offBlade.model.parent === P.parts.fArmL && g.limbs.length === 0 && P.offBlade.t === -1);
  }
  S.leftCut = lc;
  {
    // poses: the guard is crossed, a new outfit keeps the blade, going down does not lose it
    ob = P.offBlade; calm(); step(30); const h0 = ob.hand.clone();
    g.input.rmb = true; step(30);
    check('Zwei Schwerter: in der Deckung geht die Linke hoch vor den Körper', ob.hand.y > h0.y + 0.12 && ob.dir.x > 0.5, [h0.y, ob.hand.y, ob.dir.x]);
    g.input.rmb = false; step(30);
    const skin = g.skin; g.setPlayerSkin(skin === 'ronin' ? 'samurai' : 'ronin'); step(2);
    check('Zwei Schwerter: ein anderes Gewand behält die Klinge', P.offBlade.model.parent === P.parts.fArmL && P.bothSides && near(g.perk.deflect, TUNE.niten.deflect));
    g.setPlayerSkin(skin); step(2);
    P.goRagdoll(V(0, 2, 3).clone(), 'torso', false); step(40);
    check('Zwei Schwerter: am Boden bleibt die Klinge in der Faust', P.state === 'ragdoll' && P.offBlade.model.parent === P.parts.fArmL && [...P.offBlade.model.quaternion.toArray(), ...P.offBlade.model.position.toArray()].every(Number.isFinite));
    fresh(0, 4); step(5); ob = P.offBlade;
  }
  // another weapon in hand: nothing of the school is left
  g.setPlayerWeapon('yari'); step(2);
  check('Zwei Schwerter mit dem Speer: keine zweite Klinge, keine Wirkung, das HUD zeigt es', !P.offBlade && !P.leftHand && !ob.model.parent && !P.bothSides && g.perk.deflect === 1 && $('school-label').classList.contains('off'), [!!P.offBlade, g.perk.deflect]);
  calm(); const ay = cut();
  check('… und der Hieb ist der alte', ay.dmgMul === undefined && !ay.noCharge && !ay.off && mul() === 1 && ay.windDur === WEAPONS.yari.swing.wind);
  idle();
  g.setPlayerWeapon('kanabo'); step(2);
  check('Zwei Schwerter mit der Keule: ebenso', !P.offBlade && g.perk.deflect === 1 && !P.bothSides);
  g.setPlayerWeapon('katana'); step(2);
  check('Zurück am Katana ist die zweite Klinge wieder da (dasselbe Modell)', P.offBlade?.model === ob.model && ob.model.parent === P.parts.fArmL && near(g.perk.deflect, TUNE.niten.deflect));
  calm(); scene0 = g.scene.children.length; bodies0 = g.world.bodies.length;
  S.choose('itto');
  check('Die Schule abgelegt: nichts bleibt zurück', !P.offBlade && !P.leftHand && !P.bothSides && !P.school && !ob.model.parent && g.perk.deflect === 1 && g.scene.children.length === scene0 && g.world.bodies.length === bodies0 && $('school-label').textContent === '');
}

// ------------------------------------------------------------------ Jigen-ryū: the heavy blow
{
  S.choose('itto'); g.setPlayerWeapon('nodachi'); step(2);
  /** Frames a held cut needs from the top of the wind-up to fully charged. */
  const chargeFrames = () => { calm(); const a = cut(true), rec = a.recoverDur; let n = 0; for (let i = 0; i < 200 && a.phase === 'wind' && a.charge < 1; i++) { step(1); if (a.t >= a.windDur) n++; } const heavyAfter = (g.input.lmb = false, step(2), a.heavy); idle(); return { n, heavy: heavyAfter, rec }; };
  /** How long it takes to beat down a guard: blows needed × the time one blow takes. */
  const breakTime = () => {
    const e = dummy('ronin', V(0, 0, -5).clone()); e.postureMax = 4; step(3);
    let blows = 0, cycle = 0;
    for (; blows < 40 && e.brokenT <= 0; blows++) {
      fresh(0, 6); ctl.comboT = 9; step(1);
      const a = cut(); P.atk = a; P.momentum = 1; P.swingHeavy = false; cycle = a.windDur + a.strikeDur + a.recoverDur;
      e.intent.mode = 'parry'; e.aiDeflect = false; e.postureIdle = 0; P.weapon.blockedUntil = 0;
      g.guardHit(e, P, P.weapon, V(0, 1.2, -4.5).clone(), 9);
      ctl.runner.cancel(); step(1);
    }
    return { blows, time: blows * cycle };
  };
  const c0 = chargeFrames(), b0 = breakTime(), sp0 = P.speedMul;
  pick('jigen', 'nodachi');
  const c1 = chargeFrames(), b1 = breakTime();
  check('Schwerer Hieb: er lädt schneller (Band 50–70 % der Zeit) und wird schwer', c0.heavy && c1.heavy && c1.n / c0.n >= 0.5 && c1.n / c0.n <= 0.7, [c0.n, c1.n]);
  check('Schwerer Hieb: die Haltung des Gegners bricht früher (Band 75–95 % der Zeit)', b0.blows > 5 && b1.blows < b0.blows && b1.time / b0.time >= 0.75 && b1.time / b0.time <= 0.95, [b0, b1]);
  check('Schwerer Hieb: der Preis ist ein langsamerer Gang (Band 85–95 %) und ein längerer Weg zurück (Band 10–20 %)', P.speedMul / sp0 >= 0.85 && P.speedMul / sp0 <= 0.95 && c1.rec / c0.rec >= 1.1 && c1.rec / c0.rec <= 1.2, [sp0, P.speedMul, c0.rec, c1.rec]);
  {
    // measured on the ground: the same two seconds of running
    const run = () => { calm(0, 8); K.add('KeyW'); step(120); K.clear(); return 8 - P.core.position.z; };
    const d1 = run(); S.choose('itto'); const d0 = run(); S.choose('jigen');
    check('Schwerer Hieb: in zwei Sekunden kommt er 5–15 % weniger weit', d0 > 4 && d1 / d0 >= 0.85 && d1 / d0 <= 0.95, [d0, d1]);
  }
  g.setPlayerWeapon('kanabo'); step(2); calm();
  check('Schwerer Hieb gilt auch für die Keule', cut().chargeTime === TUNE.jigen.charge && P.speedMul / sp0 < 0.95); idle();
  g.setPlayerWeapon('katana'); step(2); calm();
  const ak = cut();
  check('Schwerer Hieb mit dem Katana: die Schule wirkt nicht, auch ihr Preis nicht', ak.chargeTime === undefined && ak.recoverDur === WEAPONS.katana.swing.recover && near(P.speedMul, sp0, 0.001) && $('school-label').classList.contains('off'), [ak.chargeTime, P.speedMul]);
  idle();
}

// ------------------------------------------------------------------ in the middle of a run
{
  S.choose('itto'); g.setPlayerWeapon('katana');
  play('survival'); step(10);
  g.perks.offer(); g.perks.pick(0); step(2);
  const taken = g.perks.taken.join(), n = g.perks.picked.length, wave = g.wave, kills = g.kills, perk = JSON.stringify(g.perk), pmax = P.postureMax;
  ctl.heals = 1;
  S.choose('niten'); step(3);
  check('Mitten im Lauf gewechselt: der Lauf und seine Verbesserungen bleiben', g.mode === 'survival' && g.wave === wave && g.kills === kills && n === 1 && g.perks.picked.length === 1 && g.perks.taken.join() === taken && ctl.heals === 1 && !!P.offBlade,
    [g.perks.taken, ctl.heals]);
  const back = JSON.parse(perk); back.deflect *= TUNE.niten.deflect;
  check('… und die Schule liegt obendrauf', near(g.perk.deflect, back.deflect, 0.001) && g.perk.dmg === back.dmg && near(P.postureMax, pmax, 0.001), [perk, g.perk]);
  S.choose('itto'); step(3);
  check('… zurückgewechselt sind die Werte wieder die des Laufs', JSON.stringify(g.perk) === perk && near(P.postureMax, pmax, 0.001) && g.perks.picked.length === 1 && !P.offBlade, [perk, g.perk]);
  // an offer that is open stays open
  g.perks.offer(); S.choose('muso');
  check('Ein offenes Angebot bleibt beim Wechsel offen', g.perks.choosing && $('perks').classList.contains('show'));
  g.perks.pick(0); step(2);
  // a reset in the middle of the left hand's cut
  S.choose('niten'); step(2); fresh(0, 1.5); ctl.comboT = 9; dummy('ronin', V(0, 0, 0).clone()); step(3);
  cut(); for (let i = 0; i < 60 && P.offBlade.t < 0; i++) step(1);
  const mid = P.offBlade.t >= 0;
  g.resetArena(); step(3);
  check('Reset mitten im Schnitt der Linken: nichts hängt nach', mid && P.offBlade.t === -1 && S.offHit === null && S.others.length === 0 && g.perks.picked.length === 0 && near(g.perk.deflect, TUNE.niten.deflect) && sane() === '', [mid, P.offBlade.t, sane()]);
  play('duel'); g.standoff.cancel(); step(5);
  check('Im neuen Modus gilt die Schule weiter', S.active === 'niten' && !!P.offBlade && P.bothSides && near(g.perk.deflect, TUNE.niten.deflect));
}

// ------------------------------------------------------------------ two players: only the first has a school
{
  S.choose('niten'); g.setPlayerWeapon('katana');
  play('versus'); step(20);
  const Q = g.versus.p2;
  check('Zwei Spieler: Spieler 2 hat keine Schule und keine zweite Klinge', !!Q && Q.human && !Q.school && !Q.offBlade && !Q.leftHand && !Q.bothSides && !S.others.includes(Q) && !!P.offBlade);
  Q.ctl.comboT = 9; Q.ctl.startAttack(0, 1, false);
  const a = Q.ctl.runner.a; Q.atk = a; Q.weapon.contactT = g.time;
  check('Zwei Spieler: der Hieb von Spieler 2 ist der alte', a.dmgMul === undefined && !a.noCharge && !a.off && !a.shaped && a.windDur === Q.weapon.def.swing.wind && g.features.pass('damage', 1, P, Q, 'torso', 'cut') === 1, [a.dmgMul, a.windDur]);
  check('Zwei Spieler: sein Abwehrfenster ist das alte', (() => { Q.ctl.runner.cancel(); const f = { dx: 0, dy: 0, wheel: 0, pressed: new Set(), lmbPressed: false, rmbPressed: true, mmbPressed: false }; Q.ctl.input.rmb = true; Q.ctl.update(1 / 60, f); Q.ctl.input.rmb = false; return near(Q.deflectWindow, DEFLECT_WINDOW, 0.001); })(), Q.deflectWindow);
  for (const key of ['muso', 'hozoin', 'jigen']) { own(key); S.choose(key); Q.ctl.runner.cancel(); Q.ctl.comboT = 9; Q.ctl.startAttack(0, 1, false); if (Q.ctl.runner.a.dmgMul !== undefined || Q.ctl.runner.a.lunge || Q.ctl.runner.a.chargeTime) check('Zwei Spieler: ' + key + ' greift nicht auf Spieler 2 über', false, key); }
  Q.ctl.runner.cancel();
  play('duel'); g.standoff.cancel(); step(5);
}

// ------------------------------------------------------------------ an opponent with a school (for later features)
{
  S.choose('itto'); g.setPlayerWeapon('katana'); fresh(0, 5);
  const e = dummy('samurai', V(0, 0, 0).clone()); e.setWeapon('katana'); step(3);
  const scene0 = g.scene.children.length;
  S.applyTo(e, 'niten'); step(3);
  check('Ein Gegner kann eine Schule bekommen: zwei Schwerter sieht man', e.school === 'niten' && !!e.offBlade && e.offBlade.model.parent === e.parts.fArmL && S.others.includes(e) && g.scene.children.length === scene0 && !P.school && !P.offBlade);
  S.applyTo(e, 'muso'); step(2);
  e.brain.runner.start('kesaR', e.weapon.def); e.atk = e.brain.runner.a; g.onSwing(e, false);
  e.weapon.contactT = g.time;
  check('… und Iai gibt seinem ersten Hieb mehr (über dieselben Haken)', !e.offBlade && e.atk.dmgMul >= 1.2 && g.features.pass('damage', 1, P, e, 'torso', 'cut') >= 1.2, e.atk.dmgMul);
  e.brain.runner.cancel(); e.atk = null;
  S.applyTo(e, 'itto');
  check('… und wieder genommen werden', !e.school && !S.others.includes(e));
  S.applyTo(e, 'niten'); step(2);
  g.removeNpc(e); step(2);
  check('Ein entfernter Gegner mit Schule hinterlässt nichts', S.others.length === 0 && g.scene.children.length < scene0);
  const e2 = dummy('ronin', V(0, 0, 0).clone()); S.applyTo(e2, 'jigen'); g.resetArena(); g.standoff.cancel(); step(3);
  check('Der Reset vergisst die Gegner mit Schule', S.others.length === 0);
  S.applyTo(null, 'niten');
  check('Niemandem eine Schule zu geben ist kein Fehler', true);
}

// ------------------------------------------------------------------ what is kept, and what a broken save does
{
  S.choose('niten');
  check('Gespeichert sind die eigenen Schulen und die gewählte', stored().active === 'niten' && ['muso', 'hozoin', 'niten', 'jigen'].every((k) => stored().owned.includes(k)), stored());
  const read = (raw) => { if (raw === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, raw); S.load(); return [S.active, [...S.owned].join()]; };
  check('Kaputter Spielstand: die erste Schule, nichts gekauft', read('{"owned":[').join('|') === 'itto|' && read('null').join('|') === 'itto|' && read('17').join('|') === 'itto|' && read('"niten"').join('|') === 'itto|' && read('[1,2]').join('|') === 'itto|');
  check('Unbekannte Schule im Spielstand: die erste', read('{"owned":["muso","ninja",7,null,"itto"],"active":"ninja"}').join('|') === 'itto|muso');
  check('Gewählt, aber nicht gekauft: die erste', read('{"owned":["muso"],"active":"niten"}').join('|') === 'itto|muso');
  check('Unsinn in den Feldern: die erste', read('{"owned":"niten","active":{"a":1}}').join('|') === 'itto|' && read('{"owned":{"0":"niten"},"active":["niten"]}').join('|') === 'itto|');
  check('Ein heiler Spielstand wird gelesen', read('{"owned":["hozoin","niten"],"active":"hozoin"}').join('|') === 'hozoin|hozoin,niten');
  // no storage at all
  const get = Storage.prototype.getItem, set = Storage.prototype.setItem;
  Storage.prototype.getItem = () => { throw new Error('kein Speicher'); }; Storage.prototype.setItem = () => { throw new Error('kein Speicher'); };
  let ok = true;
  try { S.load(); ok = S.active === 'itto' && S.owned.size === 0; g.progress.honor = 1000; ok = ok && S.buy('muso') && S.active === 'muso' && S.choose('itto'); } catch { ok = false; }
  Storage.prototype.getItem = get; Storage.prototype.setItem = set;
  check('Ohne Speicher läuft alles, nur eben für diesen Besuch', ok);
  // wiping progress
  own('niten'); S.choose('niten'); g.setPlayerWeapon('katana'); step(2);
  const had = !!P.offBlade;
  g.progress.wipe(); step(2);
  check('Fortschritt löschen: Schulen weg, die erste gewählt, nichts mehr gespeichert, nichts mehr am Spieler', had && S.active === 'itto' && S.owned.size === 0 && localStorage.getItem(KEY) === null && !P.school && !P.offBlade && !P.leftHand && !P.bothSides
    && g.perk.deflect === 1 && g.perk.iai === 1 && $('school-label').textContent === '', [S.active, [...S.owned], g.perk]);
}

// ------------------------------------------------------------------ English
{
  own('niten'); S.choose('niten'); g.setPlayerWeapon('yari'); step(2);
  g.i18n.set('en'); g.input.locked = false; step(2); g.menu.toggle(true); await tick(); await tick();
  const GERMAN = /[äöüÄÖÜß]|\b(und|der|die|das|den|dem|nicht|mit|für|eine?|ist|im|zum|zur|auf|oder|wenn|dann|noch|hier|sich)\b/;
  const texts = [...$('schools').querySelectorAll('b, span, button'), $('schools').previousElementSibling, $('schools').previousElementSibling.previousElementSibling].map((el) => el.textContent);
  check('Englisch: der Abschnitt „Schule“ ist übersetzt', texts.length > 12 && texts.every((t) => !GERMAN.test(t)) && $('menu').textContent.includes('School') && $('schools').textContent.includes('Gain:') && $('schools').textContent.includes('Price:')
    && $('schools').textContent.includes('Has no effect with the weapon in your hand') && $('schools').textContent.includes('Chosen'), texts.filter((t) => GERMAN.test(t)).slice(0, 4));
  check('Englisch: auch der Hinweis im HUD', !GERMAN.test($('school-label').title) && $('school-label').title.length > 5, $('school-label').title);
  g.i18n.set('de'); g.menu.toggle(false); g.input.locked = true; await tick();
  g.setPlayerWeapon('katana'); step(2);
}

// ------------------------------------------------------------------ and out again
g.progress.wipe();
g.features.list.splice(g.features.list.indexOf(probe), 1); g.features.cache = Object.create(null); delete g.probeS;
play('duel'); g.standoff.cancel(); step(30);
check('Am Ende ist alles in Ordnung', sane() === '' && S.active === 'itto' && !P.offBlade, sane());
