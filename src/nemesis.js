// Opponents with a memory. Whoever cuts the player down in a scored run is remembered: a name, what the
// player did to him in that fight (a scar, a missing arm), how often he won, and what he has seen of the
// player's cuts. In a later run he comes back, a little stronger each time, guarding best against what the
// player does most. Cut him down and he goes to the list of the defeated.
import * as THREE from 'three';
import { TYPES } from './roster.js';
import { WEAPONS } from './weapons.js';
import { ATTACKS } from './combat.js';
import { GOALS } from './goals.js';
import { SHOULDER } from './figure.js';
import { SEVER_CHAIN } from './samurai.js';

const KEY = 'vibesamurai.nemesis';
const _q = new THREE.Quaternion();
const _z = new THREE.Vector3(0, 0, 1);
const MAX_ALIVE = 5, MAX_DEAD = 12, MAX_LEVEL = 5;
const MIN_KNOW = 12;            // cuts he must have seen before he reads anything into them
const KNOWN = 0.25, RARE = 0.08;  // share of the player's cuts above which he expects one, below which it surprises him
const SCORED = { survival: true, chaos: true, defense: true };      // (not the daily run: that one is the same for everyone)

const NAMES = ['Kagetora', 'Masamune', 'Jūbei', 'Genzō', 'Hanzō', 'Tessai', 'Kojirō', 'Raiden', 'Shingen', 'Kenshin', 'Yoritomo', 'Ujiyasu',
  'Nobutsuna', 'Sōun', 'Dōsan', 'Motonari', 'Katsuie', 'Toshiie', 'Naomasa', 'Tadakatsu', 'Yasumasa', 'Kiyomasa', 'Yukimura', 'Kanbei',
  'Hanbei', 'Sakon', 'Gorō', 'Jinpachi', 'Seikai', 'Saizō', 'Sasuke', 'Rokurō', 'Bokuden', 'Ittōsai', 'Munenori', 'Gennosuke', 'Tenzen', 'Kyōshirō'];
// what he is called after: the worst the player did to him, or else how he won. [text, how much it outranks another]
const EPI = {
  arm: ['der Einarmige', 5], scar: ['der Narbige', 4], limp: ['der Hinkende', 3], marked: ['der Gezeichnete', 2], tough: ['der Zähe', 1],
  clean: ['der Unberührte', 0], patient: ['der Geduldige', 0], shadow: ['der Schatten', 0], butcher: ['der Schlächter', 0],
  proud: ['der Hochmütige', 0], hawk: ['das Falkenauge', 0], storm: ['der Sturmreiter', 0],
};
const CLEAN_BY_TYPE = { oni: 'butcher', daimyo: 'proud', archer: 'hawk', gunner: 'hawk', rider: 'storm' };
const MARKS = new Set(['head', 'torso', 'armR', 'armL', 'leg', 'uArmR', 'uArmL', 'fArmR', 'fArmL']);
const isCut = (m) => /^[uf]Arm[RL]$/.test(m);              // 'uArmR' …: the arm is off (as opposed to 'armR': a wound on it)
// (a name goes into the page in places this file does not write, the name tag for one: letters only)
const cleanName = (s) => (typeof s === 'string' ? s.replace(/[^\p{L}\p{M} '-]/gu, '').trim().slice(0, 24) : '');
const ZBIT = { head: 1, torso: 2, armR: 4, armL: 8, legR: 16, legL: 32 };
const CLASS = ['thrust', 'sweep', 'heavy'];
const CLASS_NAME = { thrust: 'Stöße', sweep: 'Feger', heavy: 'schwere Hiebe' };

GOALS.push(
  { key: 'nemesis', name: 'Abgerechnet', desc: 'Besiege einen Erzfeind', stat: 'nemesis', need: 1, honor: 80 },
  { key: 'nemesis3', name: 'Keine offenen Rechnungen', desc: 'Besiege 3 Erzfeinde', stat: 'nemesis', need: 3, honor: 200 },
);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const int = (v, lo, hi, def) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : def);
const share = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const noHabits = () => ({ names: {}, thrust: 0, sweep: 0, heavy: 0, total: 0 });

/** What he knows of the player's cuts, as read from storage: only what is really a share between 0 and 1. */
function cleanKnow(k) {
  if (!k || typeof k !== 'object' || !(k.n > 0)) return null;
  const cuts = {};
  if (k.cuts && typeof k.cuts === 'object') for (const n in ATTACKS) if (k.cuts[n] > 0) cuts[n] = share(k.cuts[n]);
  return { n: int(k.n, 0, 1e6, 0), cuts, thrust: share(k.thrust), sweep: share(k.sweep), heavy: share(k.heavy) };
}

/** One remembered opponent as read from storage, or null when it is not one. */
function cleanEntry(e, dead) {
  if (!e || typeof e !== 'object' || !cleanName(e.name) || !TYPES[e.type]) return null;
  const base = TYPES[e.type], w = WEAPONS[e.weapon];
  const out = {
    id: int(e.id, 0, 1e9, 0), name: cleanName(e.name), epi: EPI[e.epi] ? e.epi : 'clean', type: e.type,
    weapon: w && !w.thrown ? e.weapon : base.weapons[0], style: int(e.style, 0, base.styles.length - 1, 0),
    level: int(e.level, 1, MAX_LEVEL, 1), kills: int(e.kills, 0, 999, 0), met: int(e.met, 0, 9999, 0),
    born: int(e.born, 0, 1e9, 0), seen: int(e.seen, 0, 1e9, 0), marks: [], know: cleanKnow(e.know),
  };
  let cut = false;
  if (Array.isArray(e.marks)) for (const m of e.marks) {
    if (!MARKS.has(m) || out.marks.includes(m) || (isCut(m) && cut)) continue;      // (never both arms: he could not hold a sword)
    if (isCut(m)) cut = true;
    out.marks.push(m);
  }
  if (dead) out.how = typeof e.how === 'string' ? e.how.slice(0, 40) : '';
  return out;
}

/** Everything kept between visits. Whatever is missing or broken in storage is simply not there. */
function read() {
  const d = { runs: 0, next: 1, alive: [], dead: [], habits: noHabits() };
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* no storage, or not what was written: start empty */ }
  if (!s || typeof s !== 'object') return d;
  d.runs = int(s.runs, 0, 1e9, 0);
  d.next = int(s.next, 1, 1e9, 1);
  if (Array.isArray(s.alive)) for (const e of s.alive) { const c = cleanEntry(e, false); if (c && d.alive.length < MAX_ALIVE) d.alive.push(c); }
  if (Array.isArray(s.dead)) for (const e of s.dead) { const c = cleanEntry(e, true); if (c && d.dead.length < MAX_DEAD) d.dead.push(c); }
  const h = s.habits;
  if (h && typeof h === 'object') {
    if (h.names && typeof h.names === 'object') for (const n in ATTACKS) if (h.names[n] > 0 && Number.isFinite(h.names[n])) d.habits.names[n] = h.names[n];
    for (const c of CLASS) if (h[c] > 0 && Number.isFinite(h[c])) d.habits[c] = h[c];
    let sum = 0;
    for (const n in d.habits.names) sum += d.habits.names[n];
    d.habits.total = sum;                                    // (the sum of what is there, whatever the stored total says)
    for (const c of CLASS) d.habits[c] = Math.min(d.habits[c], sum);
  }
  return d;
}

export class Nemesis {
  constructor(game) {
    this.game = game;
    this.key = 'nemesis';
    this.data = read();
    this.out = [];              // nemeses in the yard right now
    this.armed = false;         // one is due in this run
    this.came = false;
    this.dueWave = 2;           // wave modes: the wave he arrives in
    this.dueT = 30;             // modes without waves: seconds into the run
    this.delay = 2.5;           // seconds between "due" and his arrival (the wave's own callout comes first)
    this.comeT = -1;
    this.last = null;           // who wounded the player last in this run
    this.lastT = 0;
    this.settled = false;
    this.dirty = false;         // cuts counted since the last save
    this.bannerT = 0;
    this.hurt = new WeakMap();  // fighter → where the player has wounded him (bits, see ZBIT)
    // the marks a nemesis carries: modelled once, shown by prewarm, shared by every one of them
    const geo = (g) => { g.userData.shared = true; return g; };
    this.geo = { wrap: geo(new THREE.TorusGeometry(1, 0.2, 6, 18)), cap: geo(new THREE.SphereGeometry(1, 12, 8)) };
    this.mat = { wrap: new THREE.MeshStandardMaterial({ color: 0xc9c0ab, roughness: 0.95 }) };
  }

  // ------------------------------------------------------------------ for other features
  /** The living nemeses (do not change the list; `spawn` and the run's end do). */
  get list() { return this.data.alive; }
  get defeated() { return this.data.dead; }

  /** The one who should come back next: the most wins over the player, the highest level, the longest away. Null when there is none. */
  take() {
    const d = this.data;
    let best = null, bs = -Infinity;
    for (const e of d.alive) {
      if (this.isOut(e)) continue;
      const s = e.kills * 3 + e.level + (d.runs - e.seen) * 2;
      if (s > bs) { bs = s; best = e; }
    }
    return best;
  }

  /** Put a remembered opponent into the yard (at `pos`, or wherever opponents arrive). Returns the fighter. */
  spawn(entry, pos = null) {
    const g = this.game;
    if (!entry || !TYPES[entry.type]) return null;
    const base = TYPES[entry.type];
    const type = { ...base, name: entry.name, weapons: [entry.weapon], styles: [base.styles[entry.style] || base.styles[0]] };
    if (base.mounted && g.defense?.active) type.mounted = false;        // no room to ride between the stakes
    const k = g.spawnFighter(1, entry.type, pos, type);
    k.nemesis = entry;
    k.nemTag = null;
    // stronger with every level, but only so far: harder to shake, quicker to strike, a better guard
    const L = entry.level;
    k.postureMax *= 1 + 0.1 * L;
    k.brain.aggr *= 1 + 0.05 * L;
    k.brain.blockSkill = Math.min(0.88, k.brain.blockSkill + 0.05 * L);
    this.mark(k, entry);
    this.out.push(k);
    entry.seen = this.data.runs;
    return k;
  }

  // ------------------------------------------------------------------ hooks
  ui() {
    const g = this.game, card = g.menu.el.querySelector('.card');
    const box = this.box = document.createElement('div');
    box.id = 'nemesis';
    box.innerHTML = '<h2>Erzfeinde <span id="nem-count"></span></h2>'
      + '<p class="hint">Wer dich in einem gewerteten Lauf fällt, merkt sich dein Gesicht und deine Hiebe. Er kehrt zurück.</p><div id="nem-list"></div>';
    card.insertBefore(box, card.querySelector('#menu-wipe')?.parentNode || null);
    const b = this.banner = document.createElement('div');
    b.id = 'nem-banner';
    b.innerHTML = '<small></small><b><i>仇</i><span class="n"></span><span class="e"></span></b><em></em><q></q>';
    this.bEl = { head: b.querySelector('small'), name: b.querySelector('.n'), epi: b.querySelector('.e'), meta: b.querySelector('em'), say: b.querySelector('q') };
    document.body.appendChild(b);
    this.refresh();
  }

  prewarm(group) {
    for (const g of [this.geo.wrap, this.geo.cap]) {
      const mesh = new THREE.Mesh(g, this.mat.wrap);
      mesh.scale.setScalar(0.05); mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  wipe() {
    this.data = { runs: 0, next: 1, alive: [], dead: [], habits: noHabits() };
    this.dirty = false;
    try { localStorage.removeItem(KEY); } catch { /* no storage: nothing was kept anyway */ }
    for (const k of this.out) { k.nemesis = null; }       // (whoever is in the yard right now is just an opponent again)
    this.armed = false;
    this.refresh();
  }

  reset() {
    const g = this.game;
    // whoever lay beaten when the yard was cleared stays beaten
    for (const k of this.out) if (k.nemDown && k.nemesis) this.defeat(k);
    this.out.length = 0;
    this.last = null;
    this.settled = false;
    this.came = false;
    this.comeT = -1;
    this.hide();
    if (this.dirty) this.save();
    this.armed = this.data.alive.length > 0 && this.returnsIn(g.mode);
    if (this.armed) { this.dueWave = Math.random() < 0.5 ? 2 : 3; this.dueT = 25 + Math.random() * 20; }
  }

  update(dt, liveDt) {
    if (this.bannerT > 0) { this.bannerT -= liveDt; if (this.bannerT <= 0) this.hide(); }
    const out = this.out;
    for (let i = out.length - 1; i >= 0; i--) {
      const k = out[i];
      if (k.labelEl !== k.nemTag) this.tag(k);
      if (k.nemDown && k.nemesis) { if (k.dead || k.disposed) this.defeat(k); else if (!k.counted) k.nemDown = false; }      // (down, but he got up again)
      if (k.disposed) out.splice(i, 1);
    }
    if (!this.armed || this.came || dt <= 0) return;
    const g = this.game;
    if (this.comeT < 0) {
      if (g.runOver || !this.due()) return;
      this.comeT = this.delay;
    }
    this.comeT -= dt;
    if (this.comeT > 0 || g.runOver || !this.due()) return;
    this.come();
  }

  hit(k, attacker, sev, zone) {
    if (k.isPlayer) {
      if (attacker && attacker.team === 1 && attacker.brain && !attacker.human && !attacker.isStructure) { this.last = attacker; this.lastT = this.game.time; }
    } else if (attacker && attacker.isPlayer && sev > 0.05 && k.team === 1) this.hurt.set(k, (this.hurt.get(k) | 0) | (ZBIT[zone] | 0));
  }

  swing(k, heavy) {
    if (!k.isPlayer || !this.records(this.game.mode)) return;
    const name = this.game.ctl.runner.a?.name, def = ATTACKS[name];
    if (!def) return;
    const h = this.data.habits;
    h.names[name] = (h.names[name] || 0) + 1;
    h.total++;
    if (def.thrust) h.thrust++;
    if (def.low) h.sweep++;
    if (heavy) h.heavy++;
    this.dirty = true;
  }

  /** The Brain asks how likely he is to get his guard up against what is coming. */
  block(p, k, tgt) {
    const e = k.nemesis;
    if (!e || !tgt || !tgt.isPlayer) return p;
    const f = this.familiar(e, tgt.atk);
    if (f < 0) return p;
    if (f >= KNOWN) return p + (0.92 - p) * Math.min(0.75, 0.35 + 0.08 * e.level);
    if (f < RARE) return p * 0.55;
    return p;
  }

  /** A heavy blow on his guard: one who expects them is braced, one who never saw one from this player is not. */
  guard(D, A, how) {
    const e = D.nemesis;
    if (!e || how !== 'block' || !A.isPlayer || !A.swingHeavy) return;
    const kn = e.know;
    if (!kn || kn.n < MIN_KNOW) return;
    if (kn.heavy >= KNOWN) D.posture = Math.max(0, D.posture - 0.1 * D.postureMax);
    else if (kn.heavy < RARE) D.posture = Math.min(D.postureMax * 0.98, D.posture + 0.08 * D.postureMax);
  }

  kill(k) {
    if (!k.nemesis) return;
    if (k.dead || k.armless) this.defeat(k);
    else k.nemDown = true;          // down and counted, but he may yet get up: decided when he dies, rises or the yard is cleared
  }

  down() {
    const g = this.game;
    if (this.settled || !g.isRun || !this.records(g.mode)) return;
    this.settled = true;
    this.settle();
  }

  // ------------------------------------------------------------------ rules
  /** Runs in which deaths are remembered. A feature's mode asks for it with `nemesis: true` (or 'manual': remembered, but he only comes when the mode calls spawn). */
  records(mode) { return SCORED[mode] === true || !!this.game.modes[mode]?.nemesis; }
  returnsIn(mode) { return SCORED[mode] === true || this.game.modes[mode]?.nemesis === true; }
  isOut(e) { for (const k of this.out) if (k.nemesis === e && !k.disposed) return true; return false; }

  /** Far enough into the run for him to walk in (never in the first wave, never between two waves). */
  due() {
    const g = this.game;
    if (g.wave > 0) {
      if (g.wave < this.dueWave) return false;
      if (g.defense?.active) return g.defense.phase === 'wave';
      return !g.waves || !g.waveCleared;
    }
    return !g.defense?.active && !g.waves && g.runT > this.dueT;
  }

  /** How much of what the player does this cut is, as far as this one knows: 0..1, or -1 when he knows nothing yet. */
  familiar(e, atk) {
    const kn = e.know;
    if (!kn || kn.n < MIN_KNOW || !atk || !ATTACKS[atk.name]) return -1;
    const s = kn.cuts[atk.name] || 0;
    return atk.thrust ? Math.max(s, kn.thrust) : atk.low ? Math.max(s, kn.sweep) : s;
  }

  /** The player's cuts so far as shares: what a nemesis takes away from a meeting. */
  snapshot() {
    const h = this.data.habits;
    if (h.total < 1) return null;
    const cuts = {};
    for (const n in h.names) { const s = h.names[n] / h.total; if (s >= 0.02) cuts[n] = Math.round(s * 100) / 100; }
    const r = (v) => Math.round(Math.min(1, v / h.total) * 100) / 100;
    return { n: Math.round(h.total), cuts, thrust: r(h.thrust), sweep: r(h.sweep), heavy: r(h.heavy) };
  }

  pickName() {
    const d = this.data;
    const used = (n) => d.alive.some((e) => e.name === n) || d.dead.some((e) => e.name === n);
    const free = NAMES.filter((n) => !used(n));
    const pool = free.length ? free : NAMES;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /** May this fighter be remembered at all: a real opponent of a known kind, not one who already has a name of his own. */
  fits(k) {
    return !!k && k.team === 1 && !!k.brain && !k.human && !k.isStructure && !k.boss && !k.disposed && !!TYPES[k.kind?.key];
  }

  /** A new entry for this fighter. */
  make(k, kills) {
    const d = this.data, base = TYPES[k.kind.key];
    const w = k.weapon?.def;
    return {
      id: d.next++, name: this.pickName(), epi: kills ? (this.game.player.inj.cause === 'Verblutet' ? 'patient' : CLEAN_BY_TYPE[base.key] || 'clean') : 'shadow',
      type: base.key, weapon: w && !w.thrown && WEAPONS[w.key] ? w.key : base.weapons[0], style: Math.max(0, base.styles.indexOf(k.style)),
      level: 1, kills, met: 0, born: d.runs, seen: d.runs, marks: [], know: null,
    };
  }

  /** What he takes away from this fight: the wounds the player gave him, and what he saw of the player's cuts. */
  absorb(e, k) {
    const bits = this.hurt.get(k) | 0, P = k.inj.parts, marks = e.marks;
    const add = (m) => { if (!marks.includes(m)) marks.push(m); };
    if (bits & ZBIT.head && P.head >= 0.15) add('head');
    if (bits & ZBIT.torso && P.torso >= 0.25) add('torso');
    for (const s of ['R', 'L']) {
      const zone = 'arm' + s;
      if (!(bits & ZBIT[zone])) continue;
      const cut = k.severed.has('uArm' + s) ? 'uArm' + s : k.severed.has('fArm' + s) ? 'fArm' + s : null;
      if (cut && !marks.some(isCut)) { const i = marks.indexOf(zone); if (i >= 0) marks.splice(i, 1); marks.push(cut); }
      else if (!cut && P[zone] >= 0.3 && !marks.some((m) => isCut(m) && m.endsWith(s))) add(zone);
    }
    if (bits & (ZBIT.legR | ZBIT.legL) && Math.max(P.legR, P.legL) >= 0.3) add('leg');
    const want = marks.some(isCut) ? 'arm' : marks.includes('head') ? 'scar' : marks.includes('leg') ? 'limp'
      : marks.includes('armR') || marks.includes('armL') ? 'marked' : marks.includes('torso') ? 'tough' : e.epi;
    if (EPI[want][1] > EPI[e.epi][1]) e.epi = want;
    e.met++;
    e.know = this.snapshot() || e.know;
  }

  /** The run is over: who did it, who saw it. */
  settle() {
    const g = this.game, d = this.data, P = g.player;
    const fell = P.dead || !P.inj.canStand;                    // (a lost shrine ends a defense with the player still standing)
    let killer = fell && this.last && (g.time - this.lastT < 45 || P.inj.cause === 'Verblutet') ? this.last : null;
    if (killer && (killer.dead || killer.counted || killer.armless || killer.disposed || !(killer.nemesis || this.fits(killer)))) killer = null;
    let shown = null, grew = false;
    if (killer) {
      let e = killer.nemesis;
      if (e) { e.kills++; if (e.level < MAX_LEVEL) { e.level++; } grew = true; }
      else { e = this.make(killer, 1); d.alive.push(e); killer.nemesis = e; killer.nemTag = null; this.out.push(killer); }
      this.absorb(e, killer);
      shown = e;
    }
    // those who came back and are still standing remember this meeting too
    for (const k of this.out) if (k !== killer && k.nemesis && !k.dead && !k.counted && !k.disposed) this.absorb(k.nemesis, k);
    // and one who merely saw it: the one the player wounded, else (nobody did it) the highest in rank
    let wit = null, ws = 0;
    for (const k of g.npcs) {
      if (k === killer || k.nemesis || k.dead || k.counted || k.state !== 'active' || !this.fits(k)) continue;
      const cut = this.hurt.get(k) | 0;
      if (killer && !cut) continue;
      const s = (cut ? 10 : 0) + (k.kind.rank ?? 1);
      if (s > ws) { ws = s; wit = k; }
    }
    if (wit) { const e = this.make(wit, 0); d.alive.push(e); this.absorb(e, wit); }
    // room for five: the ones with the fewest wins, the lowest level, the longest unseen go first
    const worth = (e) => e.kills * 4 + e.level * 2 - (d.runs - e.seen) * 0.5 + (e === shown ? 1000 : 0);
    while (d.alive.length > MAX_ALIVE) {
      let wi = 0;
      for (let i = 1; i < d.alive.length; i++) if (worth(d.alive[i]) < worth(d.alive[wi])) wi = i;
      const gone = d.alive.splice(wi, 1)[0];
      for (const k of this.out) if (k.nemesis === gone) k.nemesis = null;
    }
    d.runs++;
    // what the player did long ago counts for less than what he did lately
    const h = d.habits;
    if (h.total > 40) { for (const n in h.names) h.names[n] *= 0.6; for (const c of CLASS) h[c] *= 0.6; h.total *= 0.6; }
    this.save();
    this.refresh();
    if (!shown) return;
    if (grew) this.show('Dein Erzfeind wird stärker', shown, this.standing(shown), '');
    else this.show('Ein Erzfeind ist geboren', shown, 'Er wird sich an dich erinnern', '');
  }

  /** He walks in. */
  come() {
    const g = this.game;
    this.came = true;
    const e = this.take();
    if (!e) return;
    this.spawn(e, null);
    this.save();
    this.show('Ein Erzfeind kehrt zurück', e, this.standing(e), this.taunt(e));
    g.kanji('仇');
    g.audio.taiko(1);
  }

  /** The player beat him: to the trophies. */
  defeat(k) {
    const g = this.game, d = this.data, e = k.nemesis;
    k.nemesis = null; k.nemDown = false;
    const i = d.alive.indexOf(e);
    if (!e || i < 0) return;
    d.alive.splice(i, 1);
    d.dead.unshift({ ...e, know: null, how: k.inj.cause || 'Kampfunfähig' });
    if (d.dead.length > MAX_DEAD) d.dead.length = MAX_DEAD;
    this.save();
    const before = g.progress.honor;
    g.progress.earn(60 + 40 * e.level + 20 * Math.min(e.kills, 5));
    const won = g.progress.honor - before;
    g.ach.add('nemesis');
    g.callout('ERZFEIND BESIEGT!', null, 'parry');
    g.audio.taiko(1);
    this.show('Erzfeind besiegt', e, won > 0 ? `+${won} Ehre` : '', '');
    this.refresh();
  }

  // ------------------------------------------------------------------ what he looks like
  /** The marks of earlier fights on a figure: bandages over old wounds, one slanting over an eye, an arm that is not there. */
  mark(k, e) {
    const { geo, mat } = this, parts = k.parts;
    const put = (part, g, x, y, z, sx, sy, sz) => {
      const mesh = new THREE.Mesh(g, mat.wrap);
      mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); mesh.receiveShadow = true;
      parts[part].add(mesh);
      return mesh;
    };
    // a band wound round a limb or the body: radii across, half its height, tilt
    const band = (part, x, y, z, rx, rz, h, tilt = 0) => {
      const mesh = put(part, geo.wrap, x, y, z, rx, rz, h / 0.2);
      mesh.rotation.set(Math.PI / 2, 0, 0);
      if (tilt) mesh.quaternion.premultiply(_q.setFromAxisAngle(_z, tilt));
      return mesh;
    };
    for (const m of e.marks) {
      if (m === 'head') {
        band('head', 0, 0.182, 0.004, 0.11, 0.122, 0.014, 0.55);        // slanting over the eye the cut cost him
      } else if (m === 'torso') {
        band('torso', 0, 0.2, 0, 0.215, 0.15, 0.05);                  // wound tight round the belly
      } else if (m === 'armR' || m === 'armL') {
        band('uArm' + m[3], 0, -0.16, 0, 0.068, 0.068, 0.045);
      } else if (m === 'leg') {
        k.inj.parts.legL = Math.max(k.inj.parts.legL, 0.35);          // it never healed quite right: he favours it
      } else if (SEVER_CHAIN[m]) {
        const s = m[4], upper = m[0] === 'u';
        for (const n of SEVER_CHAIN[m]) { k.severed.add(n); parts[n].visible = false; }
        k.core.shapes.forEach((sh) => { if (k.severed.has(sh.hsPart)) sh.collisionFilterMask = 0; });
        if (upper) put('torso', geo.cap, (s === 'R' ? 1 : -1) * SHOULDER.x, SHOULDER.y, 0, 0.07, 0.07, 0.07);
        else { put('uArm' + s, geo.cap, 0, -0.29, 0, 0.058, 0.05, 0.058); band('uArm' + s, 0, -0.22, 0, 0.068, 0.068, 0.04); }
      }
    }
  }

  /** His name tag: the sign of a grudge, the name, and under it what he is called. */
  tag(k) {
    const el = k.nemTag = k.labelEl, e = k.nemesis;
    if (!el || !e) return;
    el.classList.add('nemesis');
    const nm = el.querySelector('.nm');
    if (nm) nm.innerHTML = `<b>仇</b>${esc(e.name)}<span>${esc(EPI[e.epi][0])}</span>`;
  }

  // ------------------------------------------------------------------ words
  standing(e) { return `Stufe ${e.level} · ${e.kills === 1 ? '1 Sieg über dich' : e.kills > 1 ? `${e.kills} Siege über dich` : 'noch kein Sieg über dich'}`; }

  taunt(e) {
    if (e.marks.some(isCut)) return 'Meinen Arm hast du. Heute hole ich mir deinen Kopf.';
    if (e.kills >= 2) return `${e.kills} Mal bist du durch meine Klinge gefallen.`;
    if (e.marks.includes('head')) return 'Diese Narbe trage ich von dir.';
    if (e.kills === 1) return 'Einmal lagst du schon vor mir im Staub.';
    return 'Ich habe dich fallen sehen. Heute bringe ich es zu Ende.';
  }

  /** One line on what he expects from the player, and what he does not. */
  learned(e) {
    const kn = e.know;
    if (!kn || kn.n < MIN_KNOW) return 'Hat dich noch nicht durchschaut';
    const known = [], rare = [];
    for (const n in kn.cuts) if (kn.cuts[n] >= KNOWN && !ATTACKS[n].thrust && !ATTACKS[n].low && !known.includes(ATTACKS[n].label)) known.push(ATTACKS[n].label);
    for (const c of CLASS) { if (kn[c] >= KNOWN) known.push(CLASS_NAME[c]); else if (kn[c] < RARE) rare.push(CLASS_NAME[c]); }
    const a = known.length ? `Kennt: ${known.join(' · ')}` : 'Kennt keinen Lieblingshieb';
    return rare.length ? `${a} · Rechnet nicht mit: ${rare.join(' · ')}` : a;
  }

  // ------------------------------------------------------------------ page
  save() {
    this.dirty = false;
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* no storage: lasts for this visit only */ }
  }

  /** The list in the dōjō (only written when something changed: a run ended, one fell, progress was wiped). */
  refresh() {
    if (!this.box) return;
    const d = this.data, T = (e) => `${esc(TYPES[e.type].name)} · ${esc(WEAPONS[e.weapon].name)}`;
    const who = (e) => `<b>${esc(e.name)} <span>${esc(EPI[e.epi][0])}</span></b>`;
    let html = '';
    for (const e of d.alive) html += `<div class="nem"><i>仇</i><div>${who(e)}<span>${T(e)} · ${this.standing(e)}</span><span class="kn">${esc(this.learned(e))}</span></div></div>`;
    for (const e of d.dead) html += `<div class="nem dead"><i>討</i><div>${who(e)}<span>${T(e)} · Stufe ${e.level} · besiegt${e.how ? ` · ${esc(e.how)}` : ''}</span></div></div>`;
    if (!html) html = '<p class="none">Noch hat dich niemand gefällt, an den du dich erinnern müsstest.</p>';
    this.box.querySelector('#nem-list').innerHTML = html;
    this.box.querySelector('#nem-count').textContent = d.alive.length || d.dead.length ? `· ${d.alive.length} am Leben · ${d.dead.length} besiegt` : '';
  }

  show(head, e, meta, say) {
    const b = this.bEl;
    if (!b) return;
    b.head.textContent = head; b.name.textContent = e.name; b.epi.textContent = EPI[e.epi][0]; b.meta.textContent = meta; b.say.textContent = say;
    this.banner.classList.add('show');
    this.bannerT = 5;
  }

  hide() {
    this.bannerT = 0;
    if (this.banner?.classList.contains('show')) this.banner.classList.remove('show');
  }
}

