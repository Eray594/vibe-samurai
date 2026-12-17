// Schools (ryū): ways of fighting the player unlocks with honour in the dōjō. Exactly one is active; each changes
// how a fight goes and has its price. The default, Ittō-ryū, is the game as it is without this file.
//
//   game.schools.active              key of the school the player fights in ('itto' by default)
//   game.schools.list                every school: { key, name, short, glyph, desc, cost, weapons }
//   game.schools.owns(key) / buy(key) / choose(key)
//   game.schools.applyTo(fighter, key)
//       gives any fighter a school (null / 'itto' takes it away). For the player this is what choose() does. For an
//       opponent it is the passive profile: what a school does to a single cut (damage per cut, the chain losing
//       power, recovery, the lunge of a thrust, the cheaper deflected thrust, the left-hand blade and its cut) works
//       through the hooks swing / damage / guard / dodge. What lives in the player's controller does not reach an
//       opponent: wind-up times, the order of the combo, the charge, base values (deflection window, pace).
//   A school only works with its own weapons (`weapons`); with another one in hand nothing of it applies — except
//   the price of the spear school, which is paid with a sword.
//
// The second sword of Niten Ichi-ryū is carried, not simulated: a wakizashi model in the left fist, posed by the
// left arm (Samurai.leftHand is the hand's target). It has no body of its own in the physics. Its cut is played
// by the left arm and lands like the game's other assisted cuts: through game.bodyHit with a made-up contact, so
// guard, dodge and armour count as for any cut.
import * as THREE from 'three';
import { MOVESETS } from './combat.js';
import { WEAPONS, buildWeaponModel } from './weapons.js';
import { clamp, dampFactor, smooth } from './physics.js';

const KEY = 'vibesamurai.schools';
const L = (x, y, f) => new THREE.Vector3(x, y, -f);
const D = (x, y, f) => new THREE.Vector3(x, y, -f).normalize();

export const SCHOOLS = [
  { key: 'itto', name: 'Ittō-ryū', short: 'Ittō', glyph: '一', cost: 0, weapons: [],
    desc: 'Ein Schwert, ein Hieb: der Kampf, wie du ihn kennst. Kein Gewinn, kein Preis' },
  { key: 'muso', name: 'Musō Shinden-ryū', short: 'Musō', glyph: '居', cost: 300, weapons: ['katana', 'wakizashi', 'nodachi'],
    desc: 'Gewinn: Iai lädt schneller; der erste Hieb aus der Ruhe und der Hieb nach perfektem Ausweichen kommen schneller und schneiden tiefer. Preis: jeder weitere Hieb einer Kette verliert an Kraft' },
  { key: 'hozoin', name: 'Hōzōin-ryū', short: 'Hōzōin', glyph: '槍', cost: 400, weapons: ['yari', 'naginata'],
    desc: 'Gewinn: Stiche reichen weiter, sind schneller zurück und kosten abgewehrt weniger Haltung; eigene Folge Stich, Feger, Stich. Preis: Feger mit der Stange treffen schwächer, Hiebe mit Schwertern sind langsamer' },
  { key: 'niten', name: 'Niten Ichi-ryū', short: 'Niten', glyph: '二', cost: 550, weapons: ['katana', 'wakizashi'],
    desc: 'Gewinn: ein Wakizashi in der linken Hand. Die Deckung hält beide Seiten, das Abwehrfenster ist weiter, jedem Hieb folgt ein schneller Schnitt der Linken. Preis: jeder Hieb hat weniger Wucht, kein aufgeladener schwerer Hieb' },
  { key: 'jigen', name: 'Jigen-ryū', short: 'Jigen', glyph: '剛', cost: 700, weapons: ['nodachi', 'kanabo'],
    desc: 'Gewinn: der schwere Hieb lädt schneller, jeder Hieb drückt härter auf die Haltung. Preis: du gehst langsamer und brauchst nach jedem Hieb länger zurück in die Deckung' },
];
const BY = Object.create(null);
for (const s of SCHOOLS) BY[s.key] = s;

// ---- the numbers of each school, in one place (tests/suites/48-schools.js measures them against the default)
export const TUNE = {
  muso: { iai: 0.7, calm: 1.5, first: 1.3, firstWind: 0.62, draw: 1.2, dodge: 1.35, dodgeFor: 1.2, fade: 0.16, floor: 0.55 },
  hozoin: { recover: 0.68, sweep: 0.85, lunge: 4.6, refund: 0.35, stagger: 0.55, swordWind: 1.22, swordRecover: 1.15 },
  niten: { cut: 0.78, posture: 0.8, deflect: 1.3, off: 0.42, offPosture: 0.35, offSpeed: 10, offReach: 1.75 },
  jigen: { charge: 0.27, posture: 1.25, recover: 1.15, pace: 0.9 },
};
const SPEAR_SETS = {
  yari: { ...MOVESETS.yari, combo: ['tsuki', 'yokoR', 'tsuki', 'ashi', 'tsukiLow'] },
  naginata: { ...MOVESETS.naginata, combo: ['tsuki', 'yokoL', 'tsuki', 'ashi', 'shomen'] },
};

// ---- where the left hand carries the short sword (character-local, like POSES in combat.js)
const pose = (hand, dir, rate = 12) => ({ hand, dir, rate });
const OFF = {
  stance: [
    pose(L(-0.25, 0.05, 0.3), D(0.12, -0.3, 1)),            // gedan: both points low
    pose(L(-0.3, 0.13, 0.32), D(0.45, 0.36, 1)),            // chūdan: out to the left, its point closing on the long blade: a wedge
    pose(L(-0.18, 0.26, 0.48), D(0.14, 0.28, 1)),           // jōdan: the long sword overhead, the short one held out in front
  ],
  cross: pose(L(-0.16, 0.34, 0.46), D(0.8, 0.56, 0.12), 26),     // guard: crossed over the long blade
  crossL: pose(L(-0.24, 0.28, 0.44), D(0.85, 0.42, 0.2), 26),    // guard on the left: a second bar under the first
  ward: pose(L(-0.27, 0.24, 0.2), D(0.28, 0.78, 0.55), 14),      // while the long sword cuts: held back in front of the chest
  carry: pose(L(-0.31, 0.0, 0.0), D(-0.14, -0.42, -1), 9),       // running: trailing low
  rest: pose(L(-0.33, -0.1, -0.03), D(-0.08, -0.82, -0.56), 7),  // long sword sheathed: hanging by the thigh
  broken: pose(L(-0.32, -0.04, 0.2), D(-0.4, -0.8, 0.3), 7),
  air: pose(L(-0.36, 0.3, 0.08), D(-0.35, 0.8, 0.3), 10),
};
// the left hand's own cuts, taken in turn
const offCut = (wind, windDir, end, endDir) => ({ wind, windDir, end, endDir, edge: end.clone().addScaledVector(endDir, 0.3).sub(wind.clone().addScaledVector(windDir, 0.3)).normalize() });
const OFF_CUTS = [
  offCut(L(-0.31, 0.5, 0.06), D(-0.35, 0.9, -0.3), L(0.0, 0.1, 0.52), D(0.55, -0.3, 1)),         // from the left shoulder down across
  offCut(L(-0.4, 0.3, 0.1), D(-0.85, 0.12, 0.4), L(0.03, 0.27, 0.5), D(0.85, 0.02, 0.6)),         // level, left to right
];
const OFF_WIND = 0.07, OFF_STRIKE = 0.11, OFF_HOLD = 0.07;
const FIST = new THREE.Vector3(0, -0.325, -0.008);      // the closed hand, in the forearm's own space (see figure.js)
const GRIP = 0.075;                                       // how far below the guard the fist closes round the hilt
const EDGE_REST = new THREE.Vector3(0, -0.75, -0.66).normalize();

// scratch
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0), FWD_LOCAL = new THREE.Vector3(0, 0, -1);

export class Schools {
  constructor(game) {
    this.game = game;
    this.key = 'schools';
    this.list = SCHOOLS;
    this.owned = new Set();
    this.active = 'itto';
    this.others = [];            // opponents that were given a school
    this.offHit = null;          // the fighter whose left-hand cut is landing right now
    this.eased = null;           // a spear fighter whose thrust was just deflected
    this.easedFrom = 0;          // ... and the posture he had before it
    this.seenDef = null;
    this.load();
    if (game.player) this.applyTo(game.player, this.active, true);
  }

  // ------------------------------------------------------------------ what is kept
  load() {
    this.owned.clear(); this.active = 'itto';
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { s = null; }      // no storage, or something else in it: the default school
    if (!s || typeof s !== 'object') return;
    if (Array.isArray(s.owned)) for (const k of s.owned) if (typeof k === 'string' && BY[k] && BY[k].cost > 0) this.owned.add(k);
    if (typeof s.active === 'string' && this.owns(s.active)) this.active = s.active;
  }
  store() { try { localStorage.setItem(KEY, JSON.stringify({ owned: [...this.owned], active: this.active })); } catch { /* no storage: lasts for this visit only */ } }

  owns(key) { const s = BY[key]; return !!s && (s.cost === 0 || this.owned.has(key)); }

  /** Pay for a school with honour; it is chosen at once. */
  buy(key) {
    const s = BY[key], P = this.game.progress;
    if (!s || this.owns(key) || P.honor < s.cost) return false;
    P.honor -= s.cost;
    P.store();
    this.owned.add(key);
    this.game.audio.taiko?.(0.6);
    this.choose(key);
    return true;
  }

  /** Fight in a school that is owned. In the middle of a run this run's upgrades stay. */
  choose(key) {
    if (!this.owns(key)) return false;
    if (key === this.active) { this.store(); this.refresh(); return true; }
    this.active = key;
    this.store();
    this.applyTo(this.game.player, key);
    this.game.callout(BY[key].name.toUpperCase(), null, 'parry');
    this.game.audio.tick?.();
    this.refresh();
    return true;
  }

  wipe() {
    this.owned.clear();
    this.active = 'itto';
    try { localStorage.removeItem(KEY); } catch { /* no storage */ }
    if (this.game.player) this.applyTo(this.game.player, 'itto', true);      // (the base values are rebuilt by the wipe itself right after)
    this.refresh();
  }

  // ------------------------------------------------------------------ a fighter and his school
  /** The school a fighter is in, if the weapon in his hand is one of its own. */
  on(k) {
    const s = k.school ? BY[k.school] : null;
    return s && k.weapon && s.weapons.includes(k.weapon.def.key) ? s : null;
  }

  applyTo(k, key, quiet = false) {
    if (!k) return;
    const s = BY[key];
    k.school = s && s.cost > 0 ? s.key : null;
    if (k.sch) { k.sch.n = 0; k.sch.last = -9; k.sch.dodge = -9; }
    if (k.isPlayer) {
      this.seenDef = k.weapon?.def ?? null;
      this.dress(k);
      if (!quiet) this.game.perks?.rebase();
      else this.base();
      this.label();
    } else {
      const i = this.others.indexOf(k);
      if (k.school && i < 0) this.others.push(k);
      else if (!k.school && i >= 0) this.others.splice(i, 1);
      k.schoolDef = k.weapon?.def ?? null;
      this.dress(k);
    }
  }

  /** The left-hand blade: there when the school is the two swords and the weapon fits, gone otherwise. */
  dress(k) {
    const want = this.on(k)?.key === 'niten';
    if (want && !k.offBlade) {
      const model = k.offModel || (k.offModel = buildWeaponModel(WEAPONS.wakizashi));
      model.quaternion.setFromUnitVectors(UP, FWD_LOCAL);
      model.position.copy(FIST).addScaledVector(FWD_LOCAL, GRIP);
      const p = OFF.stance[1];
      k.offBlade = { model, hand: p.hand.clone(), dir: p.dir.clone(), edge: EDGE_REST.clone(), h0: new THREE.Vector3(), d0: new THREE.Vector3(), t: -1, v: 0, hit: false, strike: false };
      k.leftHand = k.offBlade.hand;
    } else if (!want && k.offBlade) {
      k.offBlade.model.removeFromParent();
      k.offBlade = null;
      k.leftHand = null;
      k.shadowOn = undefined;
    }
  }

  /** The player's base values were rebuilt: what his school adds and takes. */
  base() {
    const g = this.game, P = g.player;
    if (!P) return;
    P.bothSides = false;
    const s = this.on(P);
    if (!s || !g.perk) return;
    if (s.key === 'muso') g.perk.iai *= TUNE.muso.iai;
    else if (s.key === 'niten') { g.perk.deflect *= TUNE.niten.deflect; P.bothSides = true; }
    else if (s.key === 'jigen') P.speedMul *= TUNE.jigen.pace;
  }

  // ------------------------------------------------------------------ hooks: the single cut
  moveset(k, def) {
    return k.school === 'hozoin' ? SPEAR_SETS[def.key] : undefined;
  }

  /** A human fighter began a cut. */
  attack(k, a, ctl) {
    if (k.school) this.shape(k, a, ctl);
  }

  /** What the school makes of one cut. `ctl` is the controller of a human fighter (an opponent has none). */
  shape(k, a, ctl) {
    a.shaped = true;
    const key = k.school, def = k.weapon.def;
    if (key === 'hozoin') {
      const T = TUNE.hozoin;
      if (def.type === 'polearm') { if (a.thrust) { a.recoverDur *= T.recover; a.lunge = true; } else a.dmgMul = T.sweep; }
      else if (def.type === 'sword') { a.windDur *= T.swordWind; a.recoverDur *= T.swordRecover; }
      return;
    }
    if (!this.on(k)) return;
    if (key === 'muso') {
      const T = TUNE.muso, now = this.game.time;
      const st = k.sch || (k.sch = { n: 0, last: -9, dodge: -9 });
      if (ctl ? ctl.comboT > T.calm : now - st.last > T.calm + 0.6) st.n = 0;
      st.n++; st.last = now;
      let m;
      if (now - st.dodge < T.dodgeFor) { m = T.dodge; st.dodge = -9; st.n = 1; }             // out of the perfect dodge
      else if (st.n === 1) { m = a.name === 'iai' ? T.draw : T.first; a.windDur *= T.firstWind; }      // out of the calm
      else m = Math.max(T.floor, 1 - T.fade * (st.n - 1));                                    // and every cut after it is weaker
      a.dmgMul = m;
      if (ctl) k.postureMul *= m;
    } else if (key === 'niten') {
      const T = TUNE.niten;
      a.dmgMul = T.cut;
      a.noCharge = true;
      if (ctl) k.postureMul *= T.posture;
      a.off = !a.pass && !a.thrust && !a.spin && !(ctl && ctl.finisher);
    } else if (key === 'jigen') {
      const T = TUNE.jigen;
      a.chargeTime = T.charge;
      a.recoverDur *= T.recover;
      if (ctl) k.postureMul *= T.posture;
    }
  }

  swing(k) {
    if (!k.school) return;
    const a = (k.isPlayer ? this.game.ctl.runner.a : k.brain?.runner?.a) || k.atk;
    if (!a) return;
    if (!a.shaped && !k.isPlayer && !k.human) this.shape(k, a, null);
    if (a.lunge && k.state === 'active' && !k.airborne && !k.hang) {
      // the thrust is carried in by the whole body — unless he already stands as close as a spear wants him
      const tgt = k.isPlayer ? this.game.ctl.aim : k.brain?.target;
      let far = true;
      if (tgt && tgt.state === 'active' && !tgt.disposed) { const tp = tgt.core.position, kp = k.core.position; far = Math.hypot(tp.x - kp.x, tp.z - kp.z) > k.weapon.def.reach * 0.62; }
      if (far) {
        const f = k.forward(_v), v = k.core.velocity, along = v.x * f.x + v.z * f.z, add = clamp(TUNE.hozoin.lunge - along, 0, TUNE.hozoin.lunge);
        v.x += f.x * add; v.z += f.z * add;
      }
    }
  }

  damage(raw, k, attacker) {
    if (!attacker || !attacker.school) return raw;
    if (this.offHit === attacker) return raw * TUNE.niten.off;
    const a = attacker.atk, w = attacker.weapon;
    if (a && a.dmgMul && w && w.attached && w.contactT === this.game.time) return raw * a.dmgMul;
    return raw;
  }

  guard(D0, A, how) {
    if (how !== 'deflect' || A.school !== 'hozoin' || !A.atk?.thrust || A.weapon?.def.type !== 'polearm') return;
    // a deflected thrust is drawn back quicker than a cut that was beaten aside: it costs less posture and less time
    this.eased = A; this.easedFrom = A.posture;
  }

  dodge(k, perfect) {
    if (perfect && k.school === 'muso') (k.sch || (k.sch = { n: 0, last: -9, dodge: -9 })).dodge = this.game.time;
  }

  reset() {
    this.offHit = null; this.eased = null;
    this.others.length = 0;           // (the yard was emptied: they are gone, and their blades with them)
    const P = this.game.player;
    if (P?.sch) { P.sch.n = 0; P.sch.last = -9; P.sch.dodge = -9; }
    if (P?.offBlade) P.offBlade.t = -1;
  }

  // ------------------------------------------------------------------ every frame
  update(dt) {
    if (this.eased) {
      const A = this.eased; this.eased = null;
      if (A.state === 'active' && A.brokenT <= 0 && !A.disposed) {
        A.staggerT *= TUNE.hozoin.stagger;
        if (A.posture > this.easedFrom) A.posture -= (A.posture - this.easedFrom) * TUNE.hozoin.refund;
      }
    }
    const g = this.game, P = g.player;
    if (P.school) {
      const def = P.weapon?.def ?? null;
      if (def !== this.seenDef) {
        // another weapon in hand: the school may apply now, or no longer
        this.seenDef = def;
        this.dress(P);
        g.perks.rebase();
        this.label();
        if (g.menu?.open) this.refresh();
      }
      if (P.offBlade) this.carry(P, g.ctl, dt);
    }
    const o = this.others;
    for (let i = o.length - 1; i >= 0; i--) {
      const k = o[i];
      if (k.disposed) { o.splice(i, 1); continue; }
      const def = k.weapon?.def ?? null;
      if (def !== k.schoolDef) { k.schoolDef = def; this.dress(k); }
      if (k.offBlade) this.carry(k, k.ctl || null, dt);
    }
  }

  /** Pose the left hand and the short sword in it; start and land its cut. */
  carry(k, ctl, dt) {
    const ob = k.offBlade, m = ob.model, arm = k.parts.fArmL;
    if (m.parent !== arm) { arm.add(m); k.shadowOn = undefined; }        // (a new outfit rebuilds the arm)
    const show = !k.offHanded;                                           // sword arm lost: the left hand has the long sword now
    if (m.visible !== show) m.visible = show;
    if (k.state !== 'active') { ob.t = -1; return; }                     // down: it stays in the fist as it was
    const a = k.atk;
    if (a && a.off && !a.offDone && a.phase === 'recover') {
      a.offDone = true;
      if (show && !k.severed.has('fArmL') && k.inj.parts.armL < 1 && k.brokenT <= 0) { ob.t = 0; ob.v ^= 1; ob.hit = false; ob.strike = false; }
    }
    let edge = EDGE_REST, rate = 12;
    if (ob.t >= 0) {
      const c = OFF_CUTS[ob.v];
      ob.t += dt;
      edge = c.edge; rate = 30;
      if (ob.t < OFF_WIND) {
        const f = dampFactor(46, dt);
        ob.hand.lerp(c.wind, f); ob.dir.lerp(c.windDir, f).normalize();
      } else if (ob.t < OFF_WIND + OFF_STRIKE) {
        if (!ob.strike) { ob.strike = true; ob.h0.copy(ob.hand); ob.d0.copy(ob.dir); if (k.isPlayer) this.game.audio.whooshBurst?.(0.3); }
        const x = (ob.t - OFF_WIND) / OFF_STRIKE, u = 0.45 * smooth(x) + 0.55 * x * Math.sqrt(x);
        ob.hand.lerpVectors(ob.h0, c.end, u);
        ob.dir.lerpVectors(ob.d0, c.endDir, u).normalize();
        if (!ob.hit && x >= 0.5) { ob.hit = true; this.leftCut(k, ctl, c); }
      } else if (ob.t >= OFF_WIND + OFF_STRIKE + OFF_HOLD) ob.t = -1;
    }
    if (ob.t < 0) {
      const p = this.poseFor(k, ctl), f = dampFactor(p.rate, dt);
      ob.hand.lerp(p.hand, f); ob.dir.lerp(p.dir, f).normalize();
      rate = p.rate;
    }
    // the blade: its direction and edge in the fighter's own frame → the world → the forearm that carries it
    ob.edge.lerp(edge, dampFactor(rate, dt));
    _y.copy(ob.dir);
    _x.copy(ob.edge).addScaledVector(_y, -ob.edge.dot(_y));
    if (_x.lengthSq() < 1e-5) _x.set(1, 0, 0).addScaledVector(_y, -_y.x);
    _x.normalize();
    _z.crossVectors(_x, _y);
    _q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)).premultiply(k.yawQuat(_q2));
    m.quaternion.copy(_q2.copy(arm.quaternion).invert()).multiply(_q);
    m.position.set(0, GRIP, 0).applyQuaternion(m.quaternion).add(FIST);
  }

  poseFor(k, ctl) {
    if (k.brokenT > 0) return OFF.broken;
    if (k.bound) return OFF.ward;
    if (k.airborne) return OFF.air;
    if (k.intent.mode === 'parry') return ctl && ctl.blockSide < 0 ? OFF.crossL : OFF.cross;
    if (k.attackPhase) return OFF.ward;
    if (k.relaxed) return OFF.rest;
    if (k.sprinting || k.slideT > 0) return OFF.carry;
    if (ctl) {
      if (ctl.mode === 'iai') return OFF.rest;
      if (ctl.mode === 'hold') return OFF.ward;
      return OFF.stance[ctl.stance] || OFF.stance[1];
    }
    return OFF.stance[1];
  }

  /** The left hand's cut arrives: whoever the long sword was aimed at and stands within the short one's reach takes it. */
  leftCut(k, ctl, c) {
    const g = this.game, w = k.weapon;
    if (!w?.attached || g.time < w.blockedUntil) return;
    const f = k.forward(_v);
    let tgt = ctl ? ctl.aim : k.brain?.target;
    if (ctl && !ctl.valid(tgt)) tgt = ctl.pickAim(f.x, f.z);
    if (!tgt || tgt.disposed || tgt.dead || tgt.state !== 'active' || tgt.isStructure || !tgt.core) return;
    const tp = tgt.core.position, kp = k.core.position, dx = tp.x - kp.x, dz = tp.z - kp.z, d = Math.hypot(dx, dz) || 1e-3;
    if (d > TUNE.niten.offReach || (dx * f.x + dz * f.z) / d < 0.3 || Math.abs(tp.y - kp.y) > 1.2) return;
    // the way the short blade travels (world), kept square to the long sword so that it counts as a cut, not as a thrust of that one
    const rel = new THREE.Vector3().copy(c.edge).applyQuaternion(k.yawQuat(_q2));
    const axis = _w.set(0, 1, 0).applyQuaternion(_q.set(w.body.quaternion.x, w.body.quaternion.y, w.body.quaternion.z, w.body.quaternion.w));
    rel.addScaledVector(axis, -rel.dot(axis));
    if (rel.lengthSq() < 1e-4) rel.crossVectors(axis, UP);
    rel.normalize().multiplyScalar(TUNE.niten.offSpeed);
    const point = tgt.parts.torso.position.clone();
    point.y += 0.22;
    const it = k.intent, mode = it.mode, heavy = k.swingHeavy, pm = k.postureMul, live = k.liveT;
    it.mode = 'swing'; k.swingHeavy = false; k.postureMul = TUNE.niten.offPosture; k.liveT = Math.max(k.liveT, 0.1);
    this.offHit = k;
    try {
      g.bodyHit(w, tgt.core.hs, { other: tgt.core, shape: tgt.core.shapes[1], wshape: { hsPart: 'blade' }, point, rel, speed: TUNE.niten.offSpeed });
    } finally {
      this.offHit = null;
      it.mode = mode; k.swingHeavy = heavy; k.postureMul = pm; k.liveT = live;
    }
  }

  // ------------------------------------------------------------------ the page
  ui() {
    const menu = this.game.menu?.el, shop = menu?.querySelector('#shop');
    if (shop) {
      const box = this.box = document.createElement('div');
      box.id = 'schools';
      const h = document.createElement('h2');
      h.innerHTML = 'Schule <span id="school-now"></span>';
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = 'Eine Schule ändert, wie du kämpfst, und jede hat ihren Preis. Du kämpfst immer in genau einer.';
      shop.after(h, hint, box);
      this.now = h.querySelector('span');
      box.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-school]');
        if (!b) return;
        const key = b.dataset.school;
        if (this.owns(key) ? this.choose(key) : this.buy(key)) this.game.menu.refresh();
      });
    }
    const stance = document.getElementById('stance');
    if (stance) {
      const el = this.hud = document.createElement('span');
      el.id = 'school-label';
      stance.appendChild(el);
    }
    this.label();
    this.refresh();
  }

  /** The dōjō menu was refreshed (honour may have changed). */
  menu() { this.refresh(); }

  refresh() {
    if (!this.box) return;
    const P = this.game.progress, def = this.game.player?.weapon?.def;
    let html = '';
    for (const s of SCHOOLS) {
      const own = this.owns(s.key), on = s.key === this.active;
      const fits = !s.weapons.length || (def && s.weapons.includes(def.key));
      html += `<div class="item school${own ? ' own' : ''}${on ? ' on' : ''}"><i>${s.glyph}</i><div><b>${s.name}</b><span>${s.desc}</span>`
        + (s.weapons.length ? `<span class="for">Waffen: ${s.weapons.map((w) => WEAPONS[w].name).join(' · ')}</span>` : '')
        + (on && !fits ? '<span class="unfit">Wirkt mit der Waffe in deiner Hand nicht</span>' : '')
        + `</div><button data-school="${s.key}" ${on || (!own && P.honor < s.cost) ? 'disabled' : ''}>${on ? 'Gewählt' : own ? 'Wählen' : s.cost + ' Ehre'}</button></div>`;
    }
    if (html !== this.lastHtml) { this.box.innerHTML = html; this.lastHtml = html; }
    const now = '· ' + BY[this.active].name;
    if (this.now && now !== this.lastNow) { this.now.textContent = now; this.lastNow = now; }
  }

  /** The school's sign next to the stance in the HUD, its name as the tooltip (nothing for the default one; dimmed while the weapon does not fit). */
  label() {
    const el = this.hud;
    if (!el) return;
    const s = BY[this.active], P = this.game.player;
    const text = s.cost > 0 ? ` · ${s.glyph}` : '';             // (the sign alone: with the name the line would wrap whenever the stance text is long)
    if (text !== this.lastLabel) { el.textContent = text; this.lastLabel = text; }
    const off = s.cost > 0 && !this.on(P);
    const tip = s.cost === 0 ? '' : off ? 'Die Schule wirkt mit dieser Waffe nicht' : s.name;
    if (off !== this.lastOff || tip !== this.lastTip) {
      el.classList.toggle('off', off);
      el.title = tip;
      this.lastOff = off; this.lastTip = tip;
    }
  }

  prewarm(group) {
    group.add(buildWeaponModel(WEAPONS.wakizashi));         // (the same model and steel as every wakizashi: nothing new to build)
  }
}
