// Shadow duels (src/shadow.js): the player's way of fighting is counted, packed into a code, and whoever has the code
// duels an opponent built from it. Nothing here waits for luck: cuts, guards, deaths and the clock are all forced.
const S = g.shadow, KEY = 'vibesamurai.shadow', F = g.features;
const { BOUNDS, CUTS, clean, traits, cleanName } = await import('/src/shadow.js');
const { WEAPONS } = await import('/src/weapons.js');
const { SKINS } = await import('/src/roster.js');
const { ATTACKS } = await import('/src/combat.js');
const tick = () => new Promise((r) => setTimeout(r, 0));
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return 'kaputt'; } };
const quiet = (e) => { e.brain.update = () => {}; return e; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const GERMAN = /[äöüÄÖÜß]|\b(und|der|die|das|den|dem|nicht|mit|für|eine?|ist|im|zum|zur|auf|oder|wenn|dann|noch|hier|sich)\b/;
const german = (root) => {
  const out = [], it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) { const t = n.nodeValue.trim(); if (t && GERMAN.test(t)) out.push(t.slice(0, 60)); }
  return out;
};
let seed = 4711;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const ri = (n) => Math.floor(rnd() * n);
const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const SCHOOLS = ['itto', 'muso', 'hozoin', 'niten', 'jigen'], SCAL = { heavy: 7, aggr: 7, opener: 3, combo: 3, deflect: 7, guard: 7, dodge: 7, kick: 3 };
/** Is this a profile with everything where it belongs? '' or what is wrong. */
const wrong = (p) => {
  if (!p || typeof p !== 'object' || p.v !== 1) return 'kein Profil';
  if (typeof p.name !== 'string' || !/^\p{L}{1,12}$/u.test(p.name)) return 'Name ' + p.name;
  if (!WEAPONS[p.weapon] || WEAPONS[p.weapon].thrown) return 'Waffe ' + p.weapon;
  if (!SKINS[p.skin]) return 'Aussehen ' + p.skin;
  if (!SCHOOLS.includes(p.school)) return 'Schule ' + p.school;
  if (!Array.isArray(p.cuts) || p.cuts.length !== 9 || !p.cuts.every((c) => Number.isInteger(c) && c >= 0 && c <= 7)) return 'Hiebe ' + p.cuts;
  for (const k in SCAL) if (!Number.isInteger(p[k]) || p[k] < 0 || p[k] > SCAL[k]) return `${k} ${p[k]}`;
  return '';
};
const inB = (v, [lo, hi]) => v >= lo - 1e-9 && v <= hi + 1e-9;
const offTraits = (T) => (inB(T.aggr, BOUNDS.aggr) && inB(T.windMul, BOUNDS.windMul) && inB(T.block, BOUNDS.block) && inB(T.deflect, BOUNDS.deflect) && inB(T.dodge, BOUNDS.dodge)
  && T.block + T.dodge <= BOUNDS.sum + 1e-9 && Number.isInteger(T.combo) && inB(T.combo, BOUNDS.combo) && inB(T.heavy, BOUNDS.heavy) && inB(T.open, BOUNDS.open) && T.posture === BOUNDS.posture ? '' : JSON.stringify(T));
const randomProfile = () => {
  const p = { name: '', weapon: Object.keys(WEAPONS).filter((w) => !WEAPONS[w].thrown)[ri(6)], skin: ['ronin', 'samurai', 'kranich', 'schatten', 'oni', 'geist', 'shogun'][ri(7)], school: SCHOOLS[ri(5)], cuts: CUTS.map(() => ri(8)) };
  for (const k in SCAL) p[k] = ri(SCAL[k] + 1);
  const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜŌŪ';
  for (let i = 1 + ri(12); i > 0; i--) p.name += L[ri(L.length)];
  return clean(p);
};
const MAXP = clean({ name: 'Maximum', weapon: 'nodachi', skin: 'shogun', school: 'jigen', cuts: CUTS.map(() => 7), heavy: 7, aggr: 7, opener: 3, combo: 3, deflect: 7, guard: 7, dodge: 7, kick: 3 });
const MINP = clean({ name: 'Minimum', weapon: 'wakizashi', skin: 'schatten', school: 'itto' });
const card = () => document.querySelector('#mode-cards [data-mode="shadow"]');
/** The player makes a cut of this name (as the game reports it). */
const cut = (name, heavy = false) => { ctl.runner.start(name, P.weapon.def); F.call('swing', P, heavy); ctl.runner.cancel(); };

// ---- the mode's card with nobody chosen: it opens the list, not the yard
check('Das Feature ist angemeldet und hat seinen Modus', g.shadow === S && g.modes.shadow?.owner === S && F.owner.shadow === S);
check('Das Hauptmenü hat eine Karte dafür', !!card() && card().textContent.includes('Schatten-Duell') && card().querySelector('.rec').textContent === 'Wähle einen Schatten', card()?.textContent);
card().click(); step(2);
check('Ohne gewählten Schatten öffnet die Karte das Dōjō statt den Hof', g.menu.open && g.mode === 'duel' && g.mainMenu, [g.menu.open, g.mode]);
g.menu.toggle(false);

begin(); step(10);
g.enemyType = 'ronin';
play('duel'); g.standoff.cancel(); step(10);
const baseBodies = g.world.bodies.length, baseScene = g.scene.children.length;

// ---- the code
const builtin = S.entries().filter((e) => e.kind === 'builtin');
check('Es gibt drei feste Schatten mit verschiedenem Stil', builtin.length === 3 && new Set(builtin.map((e) => S.describe(e.profile))).size === 3 && builtin.map((e) => e.profile.name).join() === 'Musashi,Kojirō,Tomoe', builtin.map((e) => [e.profile.name, S.describe(e.profile)]));
check('Ihre Codes sind kurz, in Vierergruppen und ohne verwechselbare Zeichen', builtin.every((e) => e.code.length <= 40 && /^KAGE(-[2-9A-HJ-NP-Z]{1,4})+$/.test(e.code)), builtin.map((e) => e.code));
check('Ein Code ergibt wieder genau das Profil', builtin.every((e) => same(S.decode(e.code), e.profile)));
{
  let bad = '', longest = 0;
  for (let i = 0; i < 1500 && !bad; i++) {
    const p = randomProfile(), code = S.encode(p), back = S.decode(code);
    longest = Math.max(longest, code.length);
    if (!same(back, p)) bad = `${code}: ${JSON.stringify(p)} → ${JSON.stringify(back)}`;
    else if (wrong(back)) bad = wrong(back);
    else if (offTraits(traits(back))) bad = 'Werte ' + offTraits(traits(back));
  }
  check('1500 zufällige Profile: Code und zurück ergibt dasselbe, alle Werte in ihren Grenzen', bad === '', bad);
  check('Kein Code ist länger als 40 Zeichen', longest <= 40 && longest >= 30, longest);
}
{
  const c = builtin[1].code;
  check('Kleinschreibung, Leerzeichen und fehlende Striche stören nicht', same(S.decode(c.toLowerCase()), builtin[1].profile) && same(S.decode('  ' + c.replace(/-/g, ' ') + '\n'), builtin[1].profile) && same(S.decode(c.replace(/-/g, '')), builtin[1].profile));
  check('Was kein Code ist, ist keiner', [null, undefined, 5, {}, [], '', 'KAGE', 'KAGE-', c.slice(5), c + c, 'X'.repeat(5000), c.replace('KAGE', 'KAGF')].every((x) => S.decode(x) === null));
}
{
  // every single wrong sign is caught; anything else is either nothing or a profile with every value in range
  let slipped = '', thrown = '', off = '', valid = 0;
  const tryIt = (s) => {
    let p;
    try { p = S.decode(s); } catch (err) { thrown = `${JSON.stringify(s)}: ${err}`; return null; }
    if (p === null) return null;
    valid++;
    const w = wrong(p) || offTraits(traits(p)) || (same(S.decode(S.encode(p)), p) ? '' : 'nicht stabil');
    if (w) off = `${JSON.stringify(s)}: ${w}`;
    return p;
  };
  const codes = [...builtin.map((e) => e.code)];
  for (let i = 0; i < 40; i++) codes.push(S.encode(randomProfile()));
  for (let i = 0; i < 4000; i++) {
    const c = codes[ri(codes.length)], at = [];
    for (let j = 5; j < c.length; j++) if (c[j] !== '-') at.push(j);
    const j = at[ri(at.length)];
    let ch = c[j];
    while (ch === c[j]) ch = ALPHA[ri(32)];
    if (tryIt(c.slice(0, j) + ch + c.slice(j + 1)) !== null) slipped = `${c} mit ${ch} an Stelle ${j}`;
  }
  check('4000 Codes mit einem falschen Zeichen: jeder wird als ungültig erkannt', slipped === '' && thrown === '', slipped || thrown);
  const wild = ' \t-_KAGEkage0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcxyzäöüßŌū<>&"\'\\/%\u0000​😀漢';
  for (let i = 0; i < 6000; i++) {
    const kind = i % 6;
    let s = '';
    if (kind === 0) { for (let n = ri(60); n > 0; n--) s += wild[ri(wild.length)]; }
    else if (kind === 1) { s = 'KAGE'; for (let n = 16 + ri(12); n > 0; n--) s += ALPHA[ri(32)]; }
    else {
      const c = codes[ri(codes.length)], j = 1 + ri(c.length - 1);
      s = kind === 2 ? c.slice(0, j) + c.slice(j + 1)                                   // a sign lost
        : kind === 3 ? c.slice(0, j) + ALPHA[ri(32)] + c.slice(j)                        // one too many
          : kind === 4 ? c.slice(0, j - 1) + c[j] + c[j - 1] + c.slice(j + 1)            // two swapped
            : c.slice(0, j) + wild[ri(wild.length)] + c.slice(j + ri(4));               // something else in the middle
    }
    tryIt(s);
  }
  check('6000 zufällige und verstümmelte Zeichenfolgen: nie eine Ausnahme', thrown === '', thrown);
  check('… und was doch als Code gilt, ist ein Profil mit Werten in ihren Grenzen', off === '', [off, valid]);
}
{
  const junk = [null, undefined, 7, 'x', [], {}, { cuts: 'abc' }, { cuts: [NaN, 1e99, -5, '7', {}, null, 3.6, Infinity, -Infinity, 9] }, { aggr: Infinity, guard: -Infinity, dodge: NaN, combo: 99, kick: '3', heavy: 1e308 },
    { name: '<img src=x onerror=alert(1)>', weapon: 'kunai', skin: '__proto__', school: 'constructor' }, { name: 12, weapon: {}, cuts: { length: 9 } }, JSON.parse('{"__proto__":{"aggr":7},"name":"  "}'), { v: 99, name: '漢字かな' }];
  let bad = '';
  for (const j of junk) {
    let p, c;
    try { p = clean(j); c = S.encode(j); } catch (err) { bad = `${JSON.stringify(j)}: ${err}`; break; }
    const w = wrong(p) || offTraits(traits(p)) || (same(S.decode(c), { ...p, forge: undefined }) ? '' : 'Code passt nicht');
    if (w) { bad = `${JSON.stringify(j)}: ${w}`; break; }
  }
  check('Unsinn als Profil wird zu einem gültigen Profil, nie zu einer Ausnahme', bad === '', bad);
  check('Ein Name behält nur Buchstaben, höchstens zwölf', cleanName('<img src=x onerror=alert(1)>') === 'Imgsrcxonerr' && cleanName('kojirō') === 'Kojirō' && cleanName('Zoë 2 & Ünal!') === 'Zoeünal' && cleanName('123') === '' && cleanName(null) === '', [cleanName('<img src=x onerror=alert(1)>'), cleanName('Zoë 2 & Ünal!')]);
}

// ---- what a profile makes of an opponent, and how far it can go
{
  const lo = traits(MINP), hi = traits(MAXP);
  check('Das schwächste Profil liegt an den unteren Grenzen', lo.aggr === 0.8 && lo.block === 0.12 && lo.dodge === 0.05 && lo.deflect === 0 && lo.combo === 1 && lo.heavy === 0 && lo.windMul === 1.15, lo);
  check('Das stärkste Profil liegt an den oberen, Deckung und Ausweichen zusammen gedeckelt', Math.abs(hi.aggr - 1.3) < 1e-9 && Math.abs(hi.dodge - 0.3) < 1e-9 && Math.abs(hi.block - 0.65) < 1e-9 && Math.abs(hi.deflect - 0.45) < 1e-9 && hi.combo === 4 && Math.abs(hi.heavy - 0.4) < 1e-9 && Math.abs(hi.windMul - 0.85) < 1e-9, hi);
  for (const [label, prof] of [['stärkste', MAXP], ['schwächste', MINP]]) {
    solo(null); fresh(0, 5);
    const k = quiet(S.spawn(prof, V(0, 0, -3).clone())), T = traits(prof);
    step(3);
    check(`Der ${label} Schatten: sein Kopf hat genau die Werte des Profils`, k.brain.aggr === T.aggr && k.brain.blockSkill === T.block && k.kind.deflect === T.deflect && k.kind.combo === T.combo && k.kind.heavy === T.heavy && k.kind.windMul === T.windMul && k.postureMax === 1.25,
      [k.brain.aggr, k.brain.blockSkill, k.kind.deflect, k.kind.combo, k.postureMax]);
    check(`… Waffe, Schule und Name stimmen`, k.weapon.def.key === prof.weapon && (k.school || 'itto') === prof.school && k.name === prof.name && k.team === 1, [k.weapon.def.key, k.school, k.name]);
    check(`… er weicht so oft aus, wie das Profil sagt (über den neuen Haken)`, F.pass('aiDodge', 0.14, k, P) === T.dodge, F.pass('aiDodge', 0.14, k, P));
    check(`… er trägt die dunkle Fassung des Aussehens und ein Schattenzeichen am Namen`, k.style === S.styles[prof.skin] && k.style.cloth !== SKINS[prof.skin].cloth && k.labelEl?.classList.contains('shadow') && k.labelEl.querySelector('.nm').textContent === '影' + prof.name && k.labelEl.querySelector('.nm').children.length === 1, k.labelEl?.innerHTML);
    k.inj.wound('torso', 9, 'cut', 0); step(60);
    check(`… und er ist zu besiegen wie jeder andere`, k.dead && k.counted);
  }
  // a wave mode adds to its opponents: a shadow stays exactly his profile
  play('survival'); step(3); g.wave = 12;
  const k = S.spawn(MAXP), T = traits(MAXP);
  check('Auch in Welle 12 gerufen bleibt ein Schatten in seinen Grenzen', k.brain.aggr === T.aggr && k.brain.blockSkill === T.block && k.postureMax === 1.25, [k.brain.aggr, k.brain.blockSkill, k.postureMax]);
  const ro = g.spawnFighter(1, 'ronin');
  check('Andere Gegner bleiben, wie sie waren: kein Schattenprofil, die alte Ausweichchance', !ro.shadow && F.pass('aiDodge', 0.14, ro, P) === 0.14 && F.ask('aiCut', ro.brain, 'kesaR') === undefined);
  play('duel'); g.standoff.cancel(); step(5);
  check('Nach dem Zurücksetzen ist kein Schatten mehr im Hof', S.out.length === 0 && g.npcs.every((e) => !e.shadow));
}
{
  // which cut he begins
  solo(null); fresh(0, 5);
  const only = quiet(S.spawn(clean({ name: 'Stich', weapon: 'katana', cuts: [0, 0, 0, 0, 0, 0, 0, 5, 0] }), V(0, 0, -3).clone()));
  const names = new Set();
  for (let i = 0; i < 40; i++) { only.brain.startAttack(true, 1); names.add(only.brain.runner.a.name); only.brain.runner.cancel(); }
  check('Ein Schatten, der nur sticht, beginnt jeden Angriff mit einem Stich', names.size === 1 && names.has('tsuki'), [...names]);
  const mix = quiet(S.spawn(clean({ name: 'Mix', weapon: 'kanabo', cuts: [7, 0, 0, 0, 0, 0, 1, 0, 0] }), V(2, 0, -3).clone()));
  const n = { kesaR: 0, ashi: 0 }; let other = 0;
  for (let i = 0; i < 400; i++) { mix.brain.startAttack(true, 1); const nm = mix.brain.runner.a.name; if (nm in n) n[nm]++; else other++; mix.brain.runner.cancel(); }
  check('Die Hiebe kommen im Verhältnis des Profils (7 : 1)', other === 0 && n.kesaR > 300 && n.ashi > 10 && n.ashi < 100, [n, other]);
  const none = quiet(S.spawn(MINP, V(-2, 0, -3).clone()));
  const pool = new Set();
  for (let i = 0; i < 60; i++) { none.brain.startAttack(true, 1); pool.add(none.brain.runner.a.name); none.brain.runner.cancel(); }
  check('Ohne gezählte Hiebe nimmt er die seiner Waffe', [...pool].every((x) => ATTACKS[x]) && pool.size >= 2, [...pool]);
  solo(null);
}

// ---- counting the player's style
{
  play('duel'); g.standoff.cancel(); step(5);
  const e = dummy('ronin', V(0, 0, -3).clone());
  check('Am Anfang ist nichts gezählt, kein Code wird angeboten', S.data.c.n === 0 && !S.ready && S.entries()[0].code === '' && stored() === null);
  check('… das Dōjō sagt, wie viel noch fehlt', $('shadow-wait').textContent === 'Kämpfe noch ein wenig … (0 / 30 Hiebe)' && !visible(document.querySelector('#shadow .sh-code')) && $('shadow-list').querySelector('.sh.own button').disabled, $('shadow-wait').textContent);
  fresh(0, 1.5); step(5);
  g.input.lmbPressed = true; step(70);
  check('Ein wirklicher Hieb des Spielers wird gezählt', S.data.c.n >= 1 && S.data.c.weapons[0] >= 1 && S.data.c.fights === 1 && S.data.c.open === 1, S.data.c);
  S.wipe(); g.resetArena(); g.standoff.cancel(); const e2 = dummy('ronin', V(0, 0, 2.2).clone());
  for (let i = 0; i < 12; i++) { S.lastSwing = -9; cut('tsuki'); }
  for (let i = 0; i < 4; i++) { S.lastSwing = -9; cut('tsukiLow'); }
  for (let i = 0; i < 8; i++) { S.lastSwing = -9; cut('kesaR', i < 4); }
  for (let i = 0; i < 4; i++) cut('ashi');                         // one chain of four
  cut('nuki'); cut('iai');
  const c = S.data.c;
  check('Hiebe zählen nach Art: Stiche zusammen, schwere eigens, die Laufhiebe bei ihren Verwandten', c.n === 30 && c.cuts[7] === 16 && c.cuts[0] === 8 && c.cuts[6] === 4 && c.cuts[3] === 1 && c.cuts[5] === 1 && c.heavy === 4, c);
  for (let i = 0; i < 6; i++) F.call('guard', P, e2, 'deflect');
  for (let i = 0; i < 2; i++) F.call('guard', P, e2, 'block');
  F.call('guard', P, e2, 'slip');
  F.call('guard', e2, P, 'block');                                  // (his guard, not the player's)
  F.call('hit', P, e2, 0.3, 'torso', 'cut', []);
  F.call('hit', e2, P, 0.3, 'torso', 'cut', []);
  F.call('hit', P, null, 0.3, 'torso', 'cut', []);                  // fire: not an answer to a blow
  check('Antworten auf Hiebe zählen: Abwehr, Block, Ausweichen ins Leere, Treffer', c.deflect === 6 && c.block === 2 && c.slip === 1 && c.hit === 1, c);
  F.call('dodge', P, false);
  check('Ein Schritt ohne Hieb in der Luft ist keine Antwort', c.dodge === 0);
  e2.atk = { phase: 'strike' }; F.call('dodge', P, false); F.call('dodge', P, true); e2.atk = null;
  check('Ein Schritt aus einem Hieb heraus zählt einmal', c.dodge === 1, c.dodge);
  P.kickT = 0.3; step(1); P.kickT = 0; step(1);
  check('Ein Tritt wird gezählt', c.kick === 1, c.kick);
  const own = S.own;
  check('Daraus wird ein Profil: liebt Stiche, wehrt viel ab', S.ready && own.cuts[7] === 7 && own.cuts[0] === 4 && own.guard === 6 && own.deflect === 5 && own.dodge === 1 && own.kick === 1 && wrong(own) === '' && S.describe(own).includes('liebt Stiche') && S.describe(own).includes('wehrt viel ab'), [own, S.describe(own)]);
  check('… mit Waffe, Aussehen und Schule des Spielers', own.weapon === 'katana' && own.skin === g.skin && own.school === g.schools.active && own.name === 'Kage');
  check('Gezählt wird bei Ereignissen, gespeichert erst am Ende des Kampfs', stored() === null);
  let writes = 0; const setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) { if (k === KEY) writes++; return setItem.call(this, k, v); };
  e2.brain.update = () => {}; step(300);
  check('300 Bilder Kampf: kein einziger Schreibzugriff auf den Speicher', writes === 0, writes);
  g.resetArena(); g.standoff.cancel();
  check('Das Zurücksetzen des Hofs speichert genau einmal', writes === 1 && stored()?.c?.n === 30, [writes, stored()?.c?.n]);
  Storage.prototype.setItem = setItem;
  check('Der eigene Code ergibt das eigene Profil', same(S.decode(S.encode(S.own)), S.own) && S.entries()[0].code === S.encode(S.own));
  // a forged blade, should that feature be there: kept with the profile, not in the code
  g.forge = { spec: { len: 1.1, name: 'x' } };
  check('Eine geschmiedete Klinge wird mitgenommen, wenn es sie gibt', same(S.own.forge, { len: 1.1, name: 'x' }) && S.decode(S.encode(S.own)).forge === undefined);
  delete g.forge;
  check('… und fehlt sonst einfach', S.own.forge === undefined);

  // not where it is no fight against the game
  const before = JSON.stringify(c);
  for (const mode of ['training', 'versus', 'tutorial']) { play(mode); step(3); cut('shomen'); F.call('guard', P, g.npcs[0], 'block'); F.call('hit', P, g.npcs[0], 0.3, 'torso', 'cut', []); P.kickT = 0.3; step(1); P.kickT = 0; step(1); }
  check('Im Training, zu zweit und in der Einführung wird nichts gezählt', JSON.stringify(S.data.c) === before, [before, JSON.stringify(S.data.c)]);
  play('duel'); g.standoff.cancel(); step(3);

  // old habits fade
  for (let i = 0; i < 70; i++) cut('kesaR');
  const n0 = S.data.c.n;
  g.resetArena(); g.standoff.cancel();
  check('Am Ende eines Kampfs verblassen die Zähler (über 60 Hiebe: × 0,8)', Math.abs(S.data.c.n - n0 * 0.8) < 1e-6 && S.own.cuts[0] === 7, [n0, S.data.c.n]);
  for (let r = 0; r < 6; r++) { for (let i = 0; i < 50; i++) cut('shomen'); g.resetArena(); g.standoff.cancel(); }
  check('Wer anders kämpft als früher, dessen Schatten kämpft bald auch anders', S.own.cuts[2] === 7 && S.own.cuts[0] <= 2 && S.own.cuts[7] <= 1 && S.data.c.n < 260, [S.own.cuts, S.data.c.n]);
}

// ---- what is kept, and what happens when it is broken
{
  const codes = [];
  for (let i = 0; i < 12; i++) codes.push(S.encode(clean({ name: 'Freund' + 'ABCDEFGHIJKL'[i], weapon: 'yari', aggr: i % 8 })));
  localStorage.setItem(KEY, '{kaputt');
  let threw = '';
  try { S.load(); } catch (err) { threw = String(err); }
  check('Kaputter Speicher: es geht mit leerem Stand weiter', threw === '' && S.data.c.n === 0 && S.data.saved.length === 0 && S.data.name === 'Kage' && S.data.pick === null, threw);
  localStorage.setItem(KEY, JSON.stringify({ name: '<b>12', c: { n: -5, cuts: ['x', 1e99, NaN, -3, 5], heavy: 1e99, time: 'a', hit: null, weapons: 'nein', chains: Infinity },
    saved: ['KAGE-XXXX', 5, null, codes[0], codes[0], builtin[0].code, ...codes.slice(1)], score: { own: [1e9, -4], bogus: [1, 1], [codes[0]]: 'x', [codes[1]]: [2, 3] }, pick: 'niemand', paid: { day: 'gestern', keys: [1, 2] } }));
  try { S.load(); } catch (err) { threw = String(err); }
  const d = S.data;
  check('Werte außerhalb ihrer Grenzen werden beim Laden zurechtgerückt', threw === '' && d.name === 'B' && Object.values(d.c).flat().every((v) => Number.isFinite(v) && v >= 0 && v <= 1e6) && d.c.n === 1e6 && d.c.heavy <= d.c.n, [threw, d.name, d.c]);
  check('… höchstens acht gespeicherte Schatten, nur gültige, keiner doppelt', d.saved.length === 8 && d.saved.every((e) => wrong(e.profile) === '') && new Set(d.saved.map((e) => e.code)).size === 8 && d.saved[0].code === codes[0], d.saved.map((e) => e.code));
  check('… Spielstände nur zu bekannten Schatten, die Wahl nur eine, die es gibt', same(d.score, { own: [9999, 0], [codes[1]]: [2, 3] }) && d.pick === null && d.paid.day === '' && d.paid.keys.length === 0, [d.score, d.pick, d.paid]);
  check('game.shadow.saved gibt sie mit Profil und Spielstand heraus', S.saved.length === 8 && S.saved[1].wins === 2 && S.saved[1].losses === 3 && S.saved[1].profile.weapon === 'yari' && S.saved[0].wins === 0);
  const gi = Storage.prototype.getItem, si = Storage.prototype.setItem, ri2 = Storage.prototype.removeItem;
  Storage.prototype.getItem = Storage.prototype.setItem = Storage.prototype.removeItem = () => { throw new Error('kein Speicher'); };
  threw = '';
  try { S.load(); S.save(); S.rename('Ohne'); S.add(codes[3]); S.wipe(); } catch (err) { threw = String(err); }
  Storage.prototype.getItem = gi; Storage.prototype.setItem = si; Storage.prototype.removeItem = ri2;
  check('Ohne Speicher: nichts wirft', threw === '', threw);
  localStorage.setItem(KEY, JSON.stringify({ name: 'Rest', saved: [codes[2]] })); S.load();
  check('Ein gültiger Stand wird gelesen', S.data.name === 'Rest' && S.data.saved.length === 1);
  g.progress.wipe();
  check('Fortschritt löschen: der Schlüssel ist weg, der Stand leer', localStorage.getItem(KEY) === null && S.data.saved.length === 0 && S.data.c.n === 0 && S.data.name === 'Kage' && S.data.pick === null);
}

// ---- the section in the dōjō
{
  const el = S.el, box = $('shadow');
  check('Das Dōjō hat einen Abschnitt „Schatten“ vor den Knöpfen am Ende', box?.parentNode === g.menu.el.querySelector('.card') && !!(box.compareDocumentPosition($('menu-wipe')) & Node.DOCUMENT_POSITION_FOLLOWING) && box.querySelector('h2').textContent.startsWith('Schatten'));
  g.input.locked = false; step(2); g.menu.toggle(true); await tick();
  const rows = () => [...el.list.querySelectorAll('.sh')];
  check('Die Liste: der eigene Schatten zuerst, dann die drei festen', rows().length === 4 && rows()[0].classList.contains('own') && rows()[0].textContent.includes('dein eigener Schatten') && rows()[1].textContent.includes('Musashi') && rows()[3].textContent.includes('Tomoe'), rows().map((r) => r.textContent.slice(0, 30)));
  check('… jeder mit Stil in Worten, Spielstand und „Duell“', rows().slice(1).every((r) => r.querySelector('.sc').textContent === 'noch kein Duell' && r.querySelector('button[data-act="fight"]') && !r.querySelector('button[data-act="del"]')) && rows()[2].textContent.includes('abwartend · wehrt viel ab'), rows()[2].textContent);
  // the name
  el.name.value = '<i>Ren 7!'; el.name.dispatchEvent(new Event('change'));
  check('Der Name des eigenen Schattens: nur Buchstaben kommen an', S.data.name === 'Iren' && el.name.value === 'Iren' && stored().name === 'Iren', [S.data.name, el.name.value]);
  el.name.value = '123'; el.name.dispatchEvent(new Event('change'));
  check('… ein leerer wird zu „Kage“', S.data.name === 'Kage' && el.name.value === 'Kage');
  // keys typed into the fields are not the game's
  g.input.pressed.clear(); g.input.keys.clear();
  let prevented = false;
  for (const inp of [el.name, el.input]) { const ev = new KeyboardEvent('keydown', { code: 'KeyI', key: 'i', bubbles: true, cancelable: true }); inp.dispatchEvent(ev); const bs = new KeyboardEvent('keydown', { code: 'Backspace', key: 'Backspace', bubbles: true, cancelable: true }); inp.dispatchEvent(bs); prevented ||= bs.defaultPrevented; }
  check('Was in die Felder getippt wird, erreicht das Spiel nicht (und Rückschritt löscht)', g.input.pressed.size === 0 && g.input.keys.size === 0 && !prevented && g.menu.open, [...g.input.pressed]);
  // a friend's code
  const friend = S.encode(clean({ name: 'Hanzo', weapon: 'kanabo', skin: 'oni', aggr: 7, heavy: 7, cuts: [1, 0, 7, 0, 0, 0, 0, 0, 0] }));
  const type = (t) => { el.input.value = t; el.input.dispatchEvent(new Event('input')); };
  type('KAGE-ABCD');
  check('Ein falscher Code: „Code ungültig“, Speichern bleibt aus', el.msg.textContent === 'Code ungültig' && el.add.disabled && el.msg.classList.contains('bad'), el.msg.textContent);
  type(friend.slice(0, -1));
  check('… auch ein unvollständiger', el.msg.textContent === 'Code ungültig' && el.add.disabled);
  type('  ' + friend.toLowerCase() + ' ');
  check('Ein gültiger Code zeigt sofort, wer das ist', !el.add.disabled && el.msg.textContent === 'Hanzo · Kanabō · aggressiv · offene Deckung · liebt schwere Hiebe' && !el.msg.classList.contains('bad'), el.msg.textContent);
  type(builtin[0].code);
  check('Ein fester Schatten lässt sich nicht noch einmal speichern', el.add.disabled && el.msg.textContent === 'Schon gespeichert', el.msg.textContent);
  type(friend); el.add.click(); await tick();
  check('Speichern setzt ihn auf die Liste und in den Speicher', S.data.saved.length === 1 && rows().length === 5 && rows()[4].textContent.includes('Hanzo') && !!rows()[4].querySelector('button[data-act="del"]') && same(stored().saved, [friend]) && el.input.value === '' && $('shadow-count').textContent === '· 1 / 8 gespeichert', [rows().length, stored()?.saved]);
  type(friend);
  check('Derselbe Code zweimal: „Schon gespeichert“', el.add.disabled && el.msg.textContent === 'Schon gespeichert' && S.add(friend) === 'Schon gespeichert');
  for (let i = 0; i < 7; i++) S.add(S.encode(clean({ name: 'Voll' + 'ABCDEFG'[i] })));
  const ninth = S.encode(clean({ name: 'Neun' }));
  type(ninth);
  check('Die Liste fasst acht: der neunte wird abgelehnt', S.data.saved.length === 8 && el.add.disabled && el.msg.textContent.startsWith('Liste voll') && S.add(ninth) !== '' && S.data.saved.length === 8, [S.data.saved.length, el.msg.textContent]);
  check('… und acht Zeilen passen in die Liste, ohne dass ein Knopf fehlt', rows().length === 12 && rows().slice(4).every((r) => r.querySelectorAll('button').length === 2));
  rows()[5].querySelector('button[data-act="del"]').click(); await tick();
  check('Löschen nimmt ihn von der Liste und aus dem Speicher', S.data.saved.length === 7 && rows().length === 11 && stored().saved.length === 7 && !rows().some((r) => r.textContent.includes('Volla')));
  for (const e of [...S.data.saved]) if (e.profile.name !== 'Hanzo') S.remove(e.key);
  type('');
  check('Ein leeres Feld sagt nichts', el.msg.textContent === '' && el.add.disabled);

  // the own code and copying it
  check('Ohne genug Hiebe gibt es keinen Code zum Kopieren', el.code.value === '' && !visible(el.codeRow) && visible(el.wait));
  for (let i = 0; i < 30; i++) { S.lastSwing = -9; cut(i % 3 ? 'kesaR' : 'yokoL'); }
  S.refresh(); await tick();
  const mine = S.encode(S.own);
  check('Mit genug Hieben steht der eigene Code da, darunter der Stil in Worten', el.code.value === mine && visible(el.codeRow) && !visible(el.wait) && el.style.textContent === S.describe(S.own) && el.style.textContent.includes('liebt Schulterhiebe') && !rows()[0].querySelector('button').disabled, [el.code.value, el.style.textContent]);
  const clip = Object.getOwnPropertyDescriptor(Navigator.prototype, 'clipboard');
  let got = null;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { got = t; return Promise.resolve(); } } });
  el.copy.click(); await tick(); await tick();
  check('„Kopieren“ legt den Code in die Zwischenablage und sagt es', got === mine && el.copied.textContent === 'Kopiert', [got, el.copied.textContent]);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('nein')) } });
  el.copied.textContent = ''; window.getSelection().removeAllRanges(); el.code.setSelectionRange(0, 0);
  el.copy.click(); await tick(); await tick();
  check('Verweigert der Browser die Zwischenablage, wird der Code markiert', el.code.selectionStart === 0 && el.code.selectionEnd === mine.length && el.copied.textContent !== '', [el.code.selectionStart, el.code.selectionEnd, el.copied.textContent]);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
  el.copied.textContent = ''; el.code.setSelectionRange(0, 0);
  let threw = '';
  try { el.copy.click(); } catch (err) { threw = String(err); }
  await tick();
  check('Gibt es gar keine Zwischenablage: ebenso, ohne Fehler', threw === '' && el.code.selectionEnd === mine.length && el.copied.textContent !== '', [threw, el.copied.textContent]);
  delete navigator.clipboard; if (clip && !('clipboard' in navigator)) Object.defineProperty(Navigator.prototype, 'clipboard', clip);
  el.name.value = 'Ich'; el.name.dispatchEvent(new Event('change')); await tick();
  check('Ein neuer Name gibt einen neuen Code', el.code.value !== mine && S.decode(el.code.value).name === 'Ich' && rows()[0].textContent.includes('Ich'));
  g.menu.toggle(false); g.input.locked = true;
}

// ---- the duel: best of three
const kill = (k) => { k.inj.wound('torso', 9, 'cut', 0); step(40); };
const nextRound = () => { step(Math.ceil(3.2 * 60) + 20); g.standoff.cancel(); if (S.foe) quiet(S.foe); };
{
  const hud = $('shadow-hud'), friendKey = S.data.saved[0].key;
  g.settings.set('standoff', true);
  check('Vor dem Duell ist die Anzeige des Modus zu', !visible(hud));
  // chosen from the list
  g.input.locked = false; step(2); g.menu.toggle(true); await tick();
  [...S.el.list.querySelectorAll('.sh')][1].querySelector('button[data-act="fight"]').click();
  g.input.locked = true; g.started = true; step(3);
  check('„Duell“ in der Liste wählt den Schatten, schließt das Dōjō und beginnt', g.mode === 'shadow' && !g.menu.open && S.data.pick === builtin[0].key && stored().pick === builtin[0].key && S.foe?.shadow?.name === 'Musashi', [g.mode, S.data.pick]);
  check('Im Hof steht genau dieser eine Schatten', g.npcs.length === 1 && g.npcs[0] === S.foe && S.out.length === 1 && S.foe.weapon.def.key === 'katana' && S.foe.school === 'niten' && !!S.foe.offBlade);
  check('Das Duell beginnt mit der Eröffnung, wenn sie eingeschaltet ist', g.standoff.active && g.standoff.enemy === S.foe);
  g.standoff.cancel(); quiet(S.foe); step(5);
  check('Die Anzeige nennt Gegner, Runde und Stand', visible(hud) && hud.querySelector('.n').textContent === 'Musashi' && hud.querySelector('.r').textContent === 'Runde 1' && hud.querySelector('.s').textContent === 'Du 0 : 0' && !visible(hud.querySelector('em')), hud.textContent);
  check('Der Modus ist kein Sandkasten und kein Lauf', !g.sandbox && !g.isRun);
  // nothing is written to the page while nothing changes
  const seen = []; const mo = new MutationObserver((l) => seen.push(...l));
  mo.observe(hud, { subtree: true, childList: true, characterData: true, attributes: true }); mo.observe($('shadow'), { subtree: true, childList: true, characterData: true, attributes: true });
  P.iframeT = 99; step(240); await tick();
  seen.push(...mo.takeRecords()); mo.disconnect();
  check('240 Bilder Duell: nichts wird in die Seite geschrieben, solange sich nichts ändert', seen.length === 0, seen.length);
  // smoke at his feet comes from the pool that is already there
  check('Der Rauch zu seinen Füßen kommt aus dem vorhandenen Vorrat (keine neuen Dinge in der Szene)', g.scene.children.length <= baseScene + 2 && g.effects.sprites.count > 0, [g.scene.children.length, baseScene, g.effects.sprites.count]);

  const h0 = g.progress.honor;
  kill(S.foe);
  check('Runde 1 an den Spieler: 1 : 0', same(S.score, [1, 0]) && hud.querySelector('.s').textContent === 'Du 1 : 0' && !S.matchOver && $('callouts').textContent.includes('RUNDE AN DICH'), [S.score, $('callouts').textContent]);
  nextRound();
  check('Danach beginnt Runde 2 mit frischem Hof, der Stand bleibt', same(S.score, [1, 0]) && g.npcs.length === 1 && S.foe && !S.foe.dead && P.state === 'active' && hud.querySelector('.r').textContent === 'Runde 2' && g.kills === 0, [S.score, g.npcs.length]);
  P.inj.wound('torso', 9, 'cut', 0); step(40);
  check('Runde 2 an den Schatten: 1 : 1', same(S.score, [1, 1]) && !S.matchOver, S.score);
  nextRound();
  check('Runde 3 entscheidet', P.state === 'active' && !P.dead && hud.querySelector('.r').textContent === 'Runde 3' && same(S.score, [1, 1]));
  g.resetArena(); g.standoff.cancel(); quiet(S.foe); step(3);
  check('Den Hof von Hand zurückzusetzen wiederholt die Runde, der Stand bleibt', same(S.score, [1, 1]) && hud.querySelector('.r').textContent === 'Runde 3');
  const h1 = g.progress.honor;
  kill(S.foe); await tick();
  check('Sieg im dritten: 2 : 1, die Zeile zum Ergebnis steht da', S.matchOver && same(S.score, [2, 1]) && visible(hud.querySelector('em')) && hud.querySelector('.w').textContent === 'Sieg' && hud.querySelector('.h').textContent === '+40 Ehre', hud.textContent);
  check('… mit Ehre für den Sieg (40, dazu wie immer die für den Besiegten)', g.progress.honor - h1 === 60 && g.progress.honor - h0 === 100, [g.progress.honor - h1, g.progress.honor - h0]);
  check('… und der Stand gegen diesen Schatten ist gespeichert', same(S.data.score[builtin[0].key], [1, 0]) && same(stored().score[builtin[0].key], [1, 0]) && stored().paid.keys.includes(builtin[0].key));
  check('Die Karte im Hauptmenü nennt Gegner und Stand', card().querySelector('.rec').textContent === 'Gegner: Musashi · Du 1 : 0', card().querySelector('.rec').textContent);
  step(Math.ceil(5 * 60) + 20); g.standoff.cancel(); quiet(S.foe);
  check('Nach dem Duell beginnt ein neues bei 0 : 0', same(S.score, [0, 0]) && !S.matchOver && hud.querySelector('.r').textContent === 'Runde 1' && !visible(hud.querySelector('em')) && g.mode === 'shadow', S.score);
  // the same shadow again today: no honour for the match
  const h2 = g.progress.honor;
  kill(S.foe); nextRound(); kill(S.foe);
  check('Derselbe Schatten am selben Tag: kein zweites Mal Ehre für den Sieg', S.matchOver && g.progress.honor - h2 === 40 && hud.querySelector('.h').textContent === '' && same(S.data.score[builtin[0].key], [2, 0]), [g.progress.honor - h2, hud.textContent]);
  // another one: again
  S.fight(friendKey); g.input.locked = true; g.started = true; step(3); g.standoff.cancel(); quiet(S.foe);
  check('Ein anderer Schatten: neues Duell, sein Profil im Hof', same(S.score, [0, 0]) && S.foe.shadow.name === 'Hanzo' && S.foe.weapon.def.key === 'kanabo' && S.foe.style === S.styles.oni && hud.querySelector('.n').textContent === 'Hanzo');
  const h3 = g.progress.honor;
  kill(S.foe); nextRound(); kill(S.foe);
  check('… und für ihn gibt es heute wieder Ehre', g.progress.honor - h3 === 80, g.progress.honor - h3);
  // tomorrow
  S.data.paid.day = '2000-01-01';
  step(Math.ceil(5 * 60) + 20); g.standoff.cancel(); quiet(S.foe);
  const h4 = g.progress.honor;
  kill(S.foe); nextRound(); kill(S.foe);
  check('Am nächsten Tag zählt der Sieg wieder', g.progress.honor - h4 === 80 && S.data.paid.day !== '2000-01-01' && same(S.data.paid.keys, [friendKey]), [g.progress.honor - h4, S.data.paid]);
  // a match lost
  step(Math.ceil(5 * 60) + 20); g.standoff.cancel(); quiet(S.foe);
  const h5 = g.progress.honor;
  P.inj.wound('torso', 9, 'cut', 0); step(40); nextRound(); P.inj.wound('torso', 9, 'cut', 0); step(40); await tick();
  check('Zwei verlorene Runden: Niederlage, keine Ehre, der Stand zählt sie', S.matchOver && same(S.score, [0, 2]) && hud.querySelector('.w').textContent === 'Niederlage' && g.progress.honor === h5 && same(S.data.score[friendKey], [2, 1]), [S.score, hud.textContent, S.data.score[friendKey]]);
  step(Math.ceil(5 * 60) + 20); g.standoff.cancel(); quiet(S.foe);
  // both down at once
  S.foe.inj.wound('torso', 9, 'cut', 0); P.inj.wound('torso', 9, 'cut', 0); step(40);
  check('Fallen beide zugleich, zählt die Runde nicht', same(S.score, [0, 0]) && S.decided && !S.matchOver, S.score);
  nextRound();
  check('… und wird wiederholt', hud.querySelector('.r').textContent === 'Runde 1' && P.state === 'active' && !S.foe.dead);

  // English
  kill(S.foe); nextRound(); kill(S.foe);
  g.i18n.set('en'); g.input.locked = false; step(2); g.menu.toggle(true); await tick(); await tick();
  check('Englisch: im Abschnitt und in der Anzeige steht kein deutscher Text mehr', german($('shadow')).length === 0 && german(hud).length === 0 && german(card()).length === 0 && hud.querySelector('.w').textContent === 'Victory' && $('shadow').textContent.includes('loves'), [german($('shadow')), german(hud), german(card())]);
  check('Englisch: auch der Name auf dem Schild und die Meldungen', german($('labels')).length === 0 && german($('callouts')).length === 0, [german($('labels')), german($('callouts'))]);
  S.el.input.value = 'nix'; S.el.input.dispatchEvent(new Event('input')); await tick();
  check('Englisch: „Code ungültig“ auch', S.el.msg.textContent === 'Invalid code', S.el.msg.textContent);
  S.el.input.value = ''; S.el.input.dispatchEvent(new Event('input'));
  g.i18n.set('de'); g.menu.toggle(false); g.input.locked = true; await tick();

  // the own shadow
  S.fight('own'); g.input.locked = true; g.started = true; step(3); g.standoff.cancel(); quiet(S.foe);
  check('Gegen den eigenen Schatten: er trägt Waffe, Aussehen und Namen des Spielers', g.mode === 'shadow' && S.foe.shadow.name === 'Ich' && S.foe.weapon.def.key === S.own.weapon && S.foe.style === S.styles[g.skin] && same(S.foe.shadow.cuts, S.own.cuts), [S.foe.shadow.name, S.foe.weapon.def.key]);
  g.settings.set('standoff', false);
  g.resetArena(); step(5);
  check('Ohne die Eröffnung in den Einstellungen beginnt die Runde sofort', !g.standoff.active && !!S.foe);
  g.settings.set('standoff', true);
  // the card starts the mode now that someone is chosen
  $('btn-main').click(); step(2);
  card().click(); g.input.locked = true; g.started = true; step(3); g.standoff.cancel();
  check('Mit gewähltem Schatten startet die Karte den Modus direkt', g.mode === 'shadow' && !g.menu.open && !!S.foe, [g.mode, g.menu.open]);

  // a real fight against the strongest there can be: nothing breaks
  S.data.saved.push({ key: S.encode(MAXP), code: S.encode(MAXP), profile: MAXP, kind: 'saved' });
  S.fight(S.encode(MAXP)); g.input.locked = true; g.started = true; step(3); g.standoff.cancel();
  let bad = '';
  for (let i = 0; i < 900 && !bad; i++) {
    if (i % 7 === 0) { g.input.lmb = rnd() < 0.4; if (g.input.lmb) g.input.lmbPressed = true; g.input.rmb = rnd() < 0.3; if (rnd() < 0.3) K.add('KeyW'); else K.delete('KeyW'); }
    try { step(1); } catch (err) { bad = `Bild ${i}: ${err.stack || err}`; }
    if (!bad && i % 20 === 0) bad = sane();
    if (g.standoff.active) g.standoff.cancel();
  }
  K.clear(); g.input.lmb = g.input.rmb = false;
  check('900 Bilder Kampf gegen den stärksten Schatten: nichts bricht', bad === '' && g.mode === 'shadow', bad);
  S.remove(S.encode(MAXP));

  // leaving
  play('duel'); g.standoff.cancel(); step(30);
  check('Den Modus verlassen: Anzeige zu, kein Schatten im Hof, nichts in der Physik zurückgeblieben', !visible(hud) && S.out.length === 0 && S.foe === null && g.world.bodies.length === baseBodies && g.scene.children.length <= baseScene + 2, [g.world.bodies.length, baseBodies, g.scene.children.length, baseScene]);
  check('Im Duell danach gibt es die Eröffnung nicht doppelt und keinen Stand des Schatten-Modus', !g.standoff.active && g.npcs.length === 1 && !g.npcs[0].shadow);
}

// ---- nothing is built in the middle of play
{
  const draw = () => { g.composer.render = realRender; step(1); g.composer.render = () => {}; };
  play('duel'); g.standoff.cancel(); step(5); draw();
  const before = g.renderer.info.programs.length, tex0 = g.renderer.info.memory.textures;
  solo(null); fresh(0, 6);
  const skins = Object.keys(S.styles), t = [];
  skins.forEach((skin, i) => { const a = performance.now(); const k = quiet(S.spawn(clean({ name: 'Probe', skin, weapon: ['katana', 'yari', 'kanabo'][i % 3], school: i % 2 ? 'niten' : 'itto' }), V(-4.5 + i * 1.5, 0, 0).clone())); t.push(performance.now() - a); k.shadowEmit = 0; });
  step(30); draw();
  check('Jedes Aussehen eines Schattens ist vorab gebaut: kein neuer Shader im Spiel', skins.length === 7 && g.renderer.info.programs.length === before, [before, g.renderer.info.programs.length]);
  check('… und keine neue Textur', g.renderer.info.memory.textures <= tex0, [tex0, g.renderer.info.memory.textures]);
  check('Ein Schatten mehr ist kein Ruckler', Math.max(...t) < 6, t.map((v) => +v.toFixed(2)));
  play('duel'); g.standoff.cancel(); step(10);
}
check('Am Ende ist alles in Ordnung', sane() === '' && g.world.bodies.length === baseBodies, [sane(), g.world.bodies.length, baseBodies]);
