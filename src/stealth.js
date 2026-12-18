// Schleich-Modus: a camp at night. Kill its commander without the camp noticing — or fight your way through
// when it does. Guards stand at posts or walk their rounds; each has a cone of sight and ears, and goes from
// unaware over suspicious ("?") to alarmed ("!"). Only an alarmed guard fights: until then this file thinks
// for him (the `mind` hook in Brain.update) and writes his intent itself. A guard who has noticed nothing can
// be taken from behind with one silent blow (the `finisher` hook hands him to the finishing-blow machinery).
// After the commander falls the next night is harder: a ladder, with game.wave as the number of the night.
//
// For other features (a campaign): game.stealth.begin({ night, guards, commander, done }) sets up one
// infiltration without the ladder; the outcome is in `over`, `won`, `ghost` (and handed to `done`).
import * as THREE from 'three';
import { POSES, guardFor } from './combat.js';
import { TYPES } from './roster.js';
import { angleLerp, angleDiff, dampFactor, clamp, rand } from './physics.js';

const KEY = 'vibesamurai.stealth';
const MAX = 10;                 // guards and their commander at most
const MAX_BODIES = 12;
const UNAWARE = 0, SUSPICIOUS = 1, ALARMED = 2;
const TURN = 0, GO = 1, LOOK = 2;      // what a suspicious guard is doing
const SEG = 18;                 // slices of the cone drawn on the ground
const SUSPECT_AT = 0.4, GO_AT = 0.55, NOISE_CAP = 0.9;
const KILL_REACH = 2.3;
const STATUS = ['Verborgen', 'Bemerkt', 'Gejagt'];
const COL = [[0.45, 0.6, 1.0], [1.0, 0.72, 0.2], [1.0, 0.25, 0.16]];

const _p = new THREE.Vector3();
const _g = new THREE.Vector3();
const _h = new THREE.Vector3();
const _f = new THREE.Vector3();

const int = (v, lo, hi, def) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : def);
const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function read() {
  const d = { night: 0, ghost: 0 };
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* no storage, or not what was written: no record */ }
  if (!s || typeof s !== 'object') return d;
  d.night = int(s.night, 0, 999, 0);
  d.ghost = Math.min(d.night, int(s.ghost, 0, 999, 0));
  return d;
}

const makeRec = (i) => ({
  i, k: null, state: UNAWARE, meter: 0, phase: TURN, phT: 0, go: false, quietT: 0, lostT: 0, shoutT: 0, acc: 0,
  wary: false, gone: false, silent: false, boss: false, away: false, legT: 0, waitT: 0, seed: 0,
  poiX: 0, poiZ: 0, postX: 0, postZ: 0, postYaw: 0, sweep: 0.6,
  route: new Float32Array(8), nWp: 0, wp: 0, showR: 0, tag: null, aw: null, awCode: -1, awSym: 0,
});

export class Stealth {
  constructor(game) {
    this.game = game;
    this.key = 'stealth';
    this.modes = {
      stealth: {
        name: 'Schleichen', call: 'SCHLEICHEN', run: true, nemesis: 'manual', coop: false,
        card: { glyph: '忍', title: 'Schleichen', text: 'Nachts ins Lager: töte den Hauptmann, ohne dass es jemand merkt' },
      },
    };
    this.best = read();
    this.on = false;
    this.recs = [];
    for (let i = 0; i < MAX; i++) this.recs.push(makeRec(i));
    this.n = 0;                 // records in use this night
    this.bodies = new Float32Array(MAX_BODIES * 3);      // x, z, found (0 | 1)
    this.nBodies = 0;
    this.screens = [];          // paper screens: they hide what is behind them while they stand
    this.fly = [];              // the player's kunai in the air
    this.boss = null;
    this.night = 0;
    this.cleared = 0;           // nights done in this run
    this.phase = 'off';         // 'play' | 'won' | 'done' | 'off'
    this.wonT = 0;
    this.nightT = 0;
    this.alarms = 0;
    this.newBest = false;
    this.advancing = false;
    this.arming = false;
    this.inside = true;           // begin({ inside: true }) runs one camp inside the mode being played (the journey asks for this)
    this.host = false;            // ... and such a camp is in the yard right now
    this.plan = null;
    this.over = false; this.won = false; this.ghost = false; this.result = null;
    this.range = 7.5; this.half = 0.85; this.ear = 8;
    this.tick = 0;
    this.stepT = 0; this.wasAir = false; this.nSmokes = 0; this.pSmoke = false;
    this.prevWeather = null;
    this.msgT = 0;
    this.hudSt = -1; this.hudQ = -1; this.hudCode = -1; this.hudSneak = null;
    this.bossType = {};
    for (const key of ['samurai', 'daimyo', 'oni']) if (TYPES[key]) this.bossType[key] = { ...TYPES[key], name: 'Hauptmann' };

    // the cones of sight: one instanced fan on the ground, modelled once
    const geo = new THREE.BufferGeometry();
    const nv = 1 + (SEG + 1) * 2;
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    const col = new Float32Array(nv * 4), idx = [];
    col.set([1, 1, 1, 0.06], 0);
    for (let s = 0; s <= SEG; s++) {
      col.set([1, 1, 1, 0.3], (1 + s) * 4);
      col.set([1, 1, 1, 1], (1 + SEG + 1 + s) * 4);
      if (s === SEG) break;
      const a = 1 + s, b = 1 + SEG + 1 + s;
      idx.push(0, a + 1, a, a, a + 1, b, a + 1, b + 1, b);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    geo.setIndex(idx);
    geo.userData.shared = true;
    this.coneMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.13, vertexColors: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const cones = this.cones = new THREE.InstancedMesh(geo, this.coneMat, MAX);
    cones.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cones.setColorAt(0, new THREE.Color(1, 1, 1));
    cones.instanceColor.setUsage(THREE.DynamicDrawUsage);
    cones.frustumCulled = false;
    cones.renderOrder = 2;
    cones.count = 0;
    this.shape(this.half);
  }

  // ------------------------------------------------------------------ for other features
  /**
   * One infiltration with given numbers, without the ladder. `night` sets how sharp the guards are (1 …),
   * `guards` how many (or a list of { type, x, z, yaw, route: [[x, z], …] }), `commander` his kind ('samurai',
   * 'daimyo', 'oni', 'nemesis'; or { type, x, z, yaw }; false: none, the night is won when no guard is left).
   * `start` ({ x, z }) is where the player comes in. `done({ won, ghost, night, kills, time, alarms })` is called
   * once it is decided. Switches to the mode if need be. The plan stays for a new try until the mode is left
   * or picked again from the main menu.
   */
  begin(opts = {}) {
    const g = this.game;
    this.plan = {
      night: int(Number.isFinite(opts.level) ? opts.level : opts.night, 1, 99, 1),
      guards: Array.isArray(opts.guards) ? opts.guards : Number.isFinite(opts.guards) ? int(opts.guards, 0, MAX - 1, 5) : null,
      commander: opts.commander === undefined ? null : opts.commander,
      start: opts.start && Number.isFinite(opts.start.x) && Number.isFinite(opts.start.z) ? { x: opts.start.x, z: opts.start.z } : null,
      done: typeof opts.done === 'function' ? opts.done : null,
    };
    if (opts.inside === true && g.mode !== 'stealth') {
      // one camp inside another mode: the mode stays, the yard is taken as it is (the caller has just reset it),
      // and the camp is gone with the next reset of the yard
      const plan = this.plan;
      if (this.on) this.leave();
      this.plan = plan;
      this.host = true;
      this.enter();
      this.spawn();
      return this;
    }
    this.arming = true;
    if (g.mode !== 'stealth') g.setMode('stealth'); else g.resetArena();
    return this;
  }

  /** Guards (not the commander) still on their feet. */
  get left() { let n = 0; for (let i = 0; i < this.n; i++) if (!this.recs[i].gone && !this.recs[i].boss) n++; return n; }
  /** Is anyone after the player right now? */
  get alarm() { for (let i = 0; i < this.n; i++) if (!this.recs[i].gone && this.recs[i].state === ALARMED) return true; return false; }
  /** The record kept for a fighter of the camp, if he is one. */
  of(k) { return k?.stRec || null; }

  // ------------------------------------------------------------------ hooks: page
  ui() {
    const el = this.el = document.createElement('div');
    el.id = 'stealth';
    el.innerHTML = '<div class="row"><i>忍</i><b class="st"></b><span class="track"><u></u></span><span class="ct"></span>'
      + '<button class="sn" type="button"><kbd>X</kbd> <span>Schleichen</span></button></div><em class="msg"><b></b><span></span></em>';
    this.hEl = { st: el.querySelector('.st'), fill: el.querySelector('u'), ct: el.querySelector('.ct'), sn: el.querySelector('.sn'), msg: el.querySelector('.msg'), mt: el.querySelector('.msg b'), md: el.querySelector('.msg span') };
    this.hEl.sn.addEventListener('pointerdown', (e) => { e.preventDefault(); if (this.on && this.game.input.locked) this.setSneak(!this.game.player.sneak); });
    document.body.appendChild(el);          // (not inside #hud: it has to lie above the name tags, and on a touch screen above the look area)
    const help = document.getElementById('help');
    if (help) {
      const line = document.createElement('div');
      line.innerHTML = 'Schleichen: <kbd>X</kbd> ducken · <kbd>LMB</kbd> im Rücken einer Wache: <b>lautloser Todesstoß</b> · <kbd>Q</kbd> Kunai lenkt ab';
      help.appendChild(line);
    }
  }

  prewarm(group) {
    const c = this.cones, e = c.instanceMatrix.array;
    e.fill(0, 0, 16);
    e[0] = e[5] = e[10] = 0.05; e[15] = 1; e[13] = -5;
    c.instanceMatrix.needsUpdate = true;
    c.count = 1;
    group.add(c);
  }

  wipe() {
    this.best = { night: 0, ghost: 0 };
    try { localStorage.removeItem(KEY); } catch { /* no storage: nothing was kept anyway */ }
  }

  record() {
    const b = this.best;
    if (!b.night) return 'Noch kein Rekord';
    return `Rekord: Nacht ${b.night}${b.ghost ? ` · ungesehen: Nacht ${b.ghost}` : ''}`;
  }

  // ------------------------------------------------------------------ hooks: mode
  enter() {
    const g = this.game;
    this.on = true;
    this.prevWeather = g.weather.key;
    this.dark();
    g.scene.add(this.cones);
    this.cones.count = 0;
    this.el?.classList.add('show');
    this.hudSt = -1; this.hudQ = -1; this.hudCode = -1; this.hudSneak = null;
  }

  leave() {
    const g = this.game;
    this.on = false;
    this.clear();
    this.plan = null; this.arming = false; this.advancing = false; this.host = false;
    this.phase = 'off';
    this.night = 0; this.cleared = 0;
    this.cones.removeFromParent();
    this.el?.classList.remove('show');
    this.say('', '', 0);
    if (this.prevWeather && g.weather.key !== this.prevWeather) { g.weather.set(this.prevWeather); if (g.ui?.weather) g.ui.weather.textContent = g.weather.name; }
    this.prevWeather = null;
  }

  reset() {
    if (this.host) { this.leave(); return; }        // (a camp inside another mode ends with the yard it stood in)
    this.clear();
    if (!this.on) return;
    if (this.arming) this.arming = false;
    else if (!this.game.started) this.plan = null;        // picked anew from the main menu: the ladder again
    if (!this.advancing) { this.night = 0; this.cleared = 0; this.newBest = false; }
  }

  spawn() {
    const g = this.game, plan = this.plan;
    if (!this.on) return;
    this.night = plan ? plan.night : this.night + 1;
    this.advancing = false;
    if (!this.host) g.wave = this.night;
    const L = this.night;
    this.range = Math.min(11, 7 + 0.5 * L);
    this.half = Math.min(1.15, 0.8 + 0.05 * L);
    this.ear = Math.min(13, 7.5 + 0.5 * L);
    this.shape(this.half);
    this.phase = 'play';
    this.over = false; this.won = false; this.ghost = true; this.result = null;
    this.alarms = 0; this.nightT = 0;
    this.stepT = 0; this.wasAir = false; this.nSmokes = 0; this.pSmoke = false;
    this.dark();
    this.place();
    this.say(`Nacht ${L}`, this.boss ? 'Töte den Hauptmann. Bleib ungesehen.' : 'Keine Wache darf übrig bleiben.', 4.5);
    g.audio.taiko(0.7);
  }

  run(dt) {
    if (!this.on) return;
    if (this.phase === 'play') {
      this.nightT += dt;
      const b = this.boss;
      if (b ? (b.dead || b.counted || b.disposed) : this.n > 0 && this.left === 0) this.victory();
    } else if (this.phase === 'won') {
      this.wonT -= dt;
      if (this.wonT <= 0) this.next();
    }
  }

  endRun(now) {
    if (!this.over) this.decide(false);
    const b = this.best;
    const line = `Gefallen in Nacht ${this.night} · ${now.kills} getötet · ${fmtTime(now.time)}`;
    if (this.plan) return line;
    return line + (this.newBest ? '  —  neuer Rekord!' : b.night ? `  —  Rekord: Nacht ${b.night}` : '');
  }

  keys(p) {
    if (!this.on || !p.has('KeyX')) return false;
    const P = this.game.player;
    if (P.state === 'active' && !P.sprinting && !P.airborne) this.setSneak(!P.sneak);
    return false;
  }

  // ------------------------------------------------------------------ hooks: the guards
  /** Brain.update asks: a guard who is not alarmed does not fight. He walks his round, turns, goes to look. */
  mind(brain, dt) {
    if (!this.on) return false;
    const k = brain.k, r = k.stRec;
    if (!r || r.state === ALARMED || r.gone || k.brokenT > 0 || !k.weapon.attached) return false;
    const it = k.intent, me = k.core.position, t = this.game.time;
    brain.runner.cancel();
    brain.target = null; brain.tele = null; brain.blockT = 0; brain.comboLeft = 0;
    brain.wasLost = true;                    // (caught unawares: the first cut that lands takes his guard apart)
    k.attackPhase = null; k.atk = null; k.aimT = 0;
    it.mode = 'guard'; it.power = 1;
    if (r.state === UNAWARE) {
      k.relaxed = true;
      brain.runner.rest(dt, it, POSES.carry, 5);
      if (r.nWp) {
        if (r.waitT > 0) {
          r.waitT -= dt;
          it.move.set(0, 0, 0);
          it.yaw += Math.sin(t * 0.9 + r.seed) * 0.7 * dt;
        } else {
          const j = r.wp * 2;
          r.legT += dt;
          if (this.walk(r, it, me, r.route[j], r.route[j + 1], 1.5, dt) < 0.7 || r.legT > 14) { r.wp = (r.wp + 1) % r.nWp; r.waitT = 1.2 + Math.random() * 2.4; r.legT = 0; }
        }
      } else {
        const d = Math.hypot(r.postX - me.x, r.postZ - me.z);
        if (d > 1.2) r.away = true; else if (d < 0.5) { r.away = false; r.legT = 0; }
        if (r.away) {
          r.legT += dt;
          this.walk(r, it, me, r.postX, r.postZ, 1.7, dt);
          if (r.legT > 10) { r.postX = me.x; r.postZ = me.z; r.away = false; r.legT = 0; }      // cannot get back: this is his post now
        } else {
          it.move.set(0, 0, 0);
          it.yaw = angleLerp(it.yaw, r.postYaw + Math.sin(t * 0.42 + r.seed) * r.sweep, dampFactor(2.5, dt));
        }
      }
      return true;
    }
    // suspicious: turn to it, go and look, peer about, then back to the round
    k.relaxed = false;
    brain.runner.rest(dt, it, guardFor(k.weapon.def), 5);
    r.phT += dt;
    const dx = r.poiX - me.x, dz = r.poiZ - me.z;
    if (r.phase === TURN) {
      it.move.set(0, 0, 0);
      if (dx * dx + dz * dz > 0.04) it.yaw = angleLerp(it.yaw, Math.atan2(-dx, -dz), dampFactor(4.5, dt));
      if (r.phT > 0.9 && r.go) { r.phase = GO; r.phT = 0; }
      else if (r.meter < 0.3) this.relax(r);
    } else if (r.phase === GO) {
      if (this.walk(r, it, me, r.poiX, r.poiZ, 2.4, dt) < 1.3 || r.phT > 9) { r.phase = LOOK; r.phT = 0; }
    } else {
      it.move.set(0, 0, 0);
      it.yaw += Math.sin(r.phT * 2.1 + r.seed) * 1.5 * dt;
      if (r.phT > 3.6) { r.meter = Math.min(r.meter, 0.3); this.relax(r); }
    }
    return true;
  }

  /** The finishing blow asks: a guard who has noticed nothing, within reach, his back to the player. */
  finisher(k) {
    if (!this.on || !k.isPlayer || this.phase === 'off' || k.state !== 'active' || !k.weapon.attached) return undefined;
    const me = k.core.position;
    let best = null, bd = KILL_REACH;
    for (let i = 0; i < this.n; i++) {
      const r = this.recs[i], v = r.k;
      if (r.gone || r.state !== UNAWARE || !v || v.state !== 'active' || v.dead || v.disposed) continue;
      const vp = v.core.position, dx = me.x - vp.x, dz = me.z - vp.z, d = Math.hypot(dx, dz);
      if (d >= bd || Math.abs(me.y - vp.y) > 1.2) continue;
      const yaw = v.intent.yaw;
      if (-Math.sin(yaw) * dx - Math.cos(yaw) * dz > -0.25 * d) continue;       // (not from the front or the side)
      bd = d; best = v;
    }
    return best || undefined;
  }

  /** Who has noticed nothing is not frightened by it either. */
  unshaken(k) {
    return this.on && !!k.stRec && k.stRec.state !== ALARMED;
  }

  /** A throat cut from behind makes no sound. */
  hush(k, kind) {
    return this.on && !!k.stRec && k.stRec.silent && (kind === 'death' || kind === 'scream');
  }

  hit(k, attacker, sev) {
    if (!this.on || this.phase === 'off') return;
    const r = k.stRec;
    if (!r || r.gone || r.silent) return;
    const p = k.parts.torso.position;
    if (r.state !== ALARMED) this.raise(r, true);
    this.noise(p.x, p.z, 6, 0.35, k);
    if (sev > 0.35) this.noise(p.x, p.z, 10, 0.5, k);         // he screams
  }

  /** Steel on steel carries far. */
  guard(D) {
    if (!this.on || this.phase === 'off') return;
    const p = D.parts.torso.position;
    this.noise(p.x, p.z, 11, 0.55, null);
  }

  // ------------------------------------------------------------------ every frame
  update(dt, liveDt) {
    if (!this.on) return;
    if (this.host && dt > 0) this.run(dt);             // (inside another mode nobody else keeps its clock)
    const g = this.game, P = g.player;
    if (this.msgT > 0) { this.msgT -= liveDt; if (this.msgT <= 0) this.say('', '', 0); }
    if (dt > 0 && this.phase !== 'off') {
      if (g.weather.key !== 'night') this.dark();
      this.tick++;
      const up = P.state === 'active' && !P.dead;
      if (P.sneak && (!up || P.sprinting)) this.setSneak(false);
      const pp = P.getPos(_p);
      this.pSmoke = g.smokes.length > 0 && g.inSmoke(pp.x, pp.z);
      this.listen(dt, P, pp, up);
      // the blow that is on its way to an unaware guard: he does not hear it coming
      const fin = g.ctl.finisher, vr = fin && !fin.done ? fin.victim?.stRec : null;
      if (vr && !vr.gone && vr.state === UNAWARE) vr.silent = true;
      const seen = !P.dead;
      for (let i = 0; i < this.n; i++) {
        const r = this.recs[i];
        if (r.gone) continue;
        if (r.silent && !r.k.dead && (!fin || fin.victim !== r.k)) { r.silent = false; this.raise(r, true); }     // the blow never came
        if (r.shoutT > 0) { r.shoutT -= dt; if (r.shoutT <= 0) this.shout(r); }
        r.acc += dt;
        if ((this.tick + i) % 3 === 0) { this.sense(r, r.acc, P, pp, seen); r.acc = 0; }
      }
    }
    this.draw(liveDt);
    this.hud();
  }

  /** What the player's feet, his kunai and his smoke give away. */
  listen(dt, P, pp, up) {
    const g = this.game;
    if (up) {
      const v = P.core.velocity, sp = Math.hypot(v.x, v.z);
      this.stepT -= dt;
      if (!P.airborne && this.stepT <= 0 && sp > 2.2 && !P.sneak) {
        this.stepT = 0.35;
        if (P.sprinting) this.noise(pp.x, pp.z, 8, 0.2, null); else this.noise(pp.x, pp.z, 4, 0.14, null);
      }
      if (this.wasAir && !P.airborne) this.noise(pp.x, pp.z, P.sneak ? 3 : 6.5, 0.4, null);
      this.wasAir = !!P.airborne;
    } else this.wasAir = false;
    // a kunai that comes down somewhere: whoever hears it goes to look
    // (the game takes a thrown thing away the moment it strikes: so the ones in flight are remembered, and where
    // one of them was last is where it came down)
    const ks = g.kunais, fly = this.fly;
    for (let i = 0; i < ks.length; i++) {
      const w = ks[i];
      if (w.stHeard || w.thrower !== P || w.dead) continue;
      w.stHeard = true;
      if (fly.length < 16) fly.push(w);
    }
    for (let i = fly.length - 1; i >= 0; i--) {
      const w = fly[i], b = w.body;
      if (!w.dead && g.time - w.born < 9 && Math.abs(b.velocity.x) + Math.abs(b.velocity.y) + Math.abs(b.velocity.z) > 6) continue;
      fly[i] = fly[fly.length - 1]; fly.pop();
      this.noise(b.position.x, b.position.z, 8, 0.6, null);
    }
    const ns = g.smokes.length;
    if (ns > this.nSmokes) { const s = g.smokes[ns - 1]; this.noise(s.x, s.z, 6, 0.3, null); }
    this.nSmokes = ns;
  }

  /** One guard looks and listens (every third frame; `dt` is the time since his last turn). */
  sense(r, dt, P, pp, seen) {
    const k = r.k, g = this.game;
    if (k.disposed) { r.gone = true; return; }
    if (k.dead || k.counted) { this.fell(r); return; }
    if (r.silent) return;
    if (k.state !== 'active' || k.staggerT > 0 || k.heldBy) { if (r.state !== ALARMED) this.raise(r, true); return; }
    const me = k.core.position, dx = pp.x - me.x, dz = pp.z - me.z, d = Math.hypot(dx, dz);
    const smoke = this.pSmoke || (g.smokes.length > 0 && g.inSmoke(me.x, me.z));
    if (r.state === ALARMED) {
      // he keeps after the player as long as he knows where he is
      if (seen && d < 15 && !(smoke && d > 1.5) && !this.blocked(me.x, me.z, pp.x, pp.z)) { r.lostT = 0; r.poiX = pp.x; r.poiZ = pp.z; }
      else r.lostT += dt;
      if (r.lostT > 9 && !k.brain.attacking) this.search(r);
      return;
    }
    let R = this.range * (P.sprinting ? 1.35 : P.sneak ? 0.5 : 1) * (r.wary ? 1.2 : 1) * (r.state === SUSPICIOUS ? 1.15 : 1);
    if (smoke) R = Math.min(R, 1.5);
    let sees = false;
    if (seen && d < R && Math.abs(pp.y - me.y) < 3) {
      const yaw = k.intent.yaw;
      sees = d < 0.9 || (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) > Math.cos(this.half) * d;
      if (sees && this.blocked(me.x, me.z, pp.x, pp.z)) sees = false;
    }
    if (sees) {
      const u = d / R;
      r.meter += dt * (r.state === SUSPICIOUS ? 1.3 : 1) / (0.45 + 1.95 * u);
      r.quietT = 0;
      if (r.meter >= 1) { this.raise(r, true); return; }
      if (r.state === UNAWARE) { if (r.meter >= SUSPECT_AT) this.suspect(r, pp.x, pp.z, false); }
      else {
        r.poiX = pp.x; r.poiZ = pp.z;
        if (r.meter >= GO_AT) r.go = true;
        if (r.phase === LOOK) { r.phase = TURN; r.phT = 0; }
      }
      return;
    }
    r.quietT += dt;
    if (r.quietT > 1.5 && r.phase !== GO) r.meter = Math.max(0, r.meter - (r.state === UNAWARE ? 0.12 : 0.1) * dt);
    // a comrade lying there
    const B = this.bodies;
    for (let b = 0; b < this.nBodies; b++) {
      const j = b * 3;
      if (B[j + 2]) continue;
      const bx = B[j] - me.x, bz = B[j + 1] - me.z, bd = Math.hypot(bx, bz);
      if (bd > 7 || bd < 0.01) continue;
      const yaw = k.intent.yaw;
      if (bd > 1.6 && (-Math.sin(yaw) * bx - Math.cos(yaw) * bz) < Math.cos(this.half) * bd) continue;
      if (smoke || this.blocked(me.x, me.z, B[j], B[j + 1])) continue;
      B[j + 2] = 1;
      r.wary = true;
      r.meter = Math.max(r.meter, 0.8);
      this.suspect(r, B[j], B[j + 1], true);
      g.callout('EINE LEICHE!', k.getHeadPos(_h), 'parry');
      break;
    }
  }

  // ------------------------------------------------------------------ what guards do
  /** Something was heard at this spot, `r` metres far, worth `amount` of suspicion at its loudest. Never alarms by itself. */
  noise(x, z, radius, amount, src) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    for (let i = 0; i < this.n; i++) {
      const r = this.recs[i], k = r.k;
      if (r.gone || r.state === ALARMED || r.silent || k === src || k.state !== 'active') continue;
      const me = k.core.position, d = Math.hypot(x - me.x, z - me.z);
      if (d > radius) continue;
      r.meter = Math.min(NOISE_CAP, Math.max(r.meter, 0) + amount * (1 - 0.5 * d / radius));
      r.quietT = 0;
      if (r.meter >= SUSPECT_AT) this.suspect(r, x, z, true);
    }
  }

  suspect(r, x, z, go) {
    const a = this.game.arena;
    if (!a.solidAt(x, z) || Math.hypot(x, z) > 12.5) go = false;      // (he will not walk off the rock after a sound)
    if (r.state === SUSPICIOUS) {
      if (r.phase !== GO || go) { r.poiX = x; r.poiZ = z; }
      if (go) r.go = true;
      if (r.phase === LOOK) { r.phase = TURN; r.phT = 0; }
      return;
    }
    r.state = SUSPICIOUS; r.phase = TURN; r.phT = 0; r.go = !!go || r.meter >= GO_AT;
    this.game.audio.tick?.();              // (a small sound: someone has pricked up his ears)
    r.poiX = x; r.poiZ = z;
    r.k.relaxed = false;
  }

  relax(r) {
    r.state = UNAWARE; r.phase = TURN; r.phT = 0; r.go = false; r.legT = 0; r.away = true;
  }

  /** He has seen enough: from now on the Brain fights. A moment later he shouts, and whoever hears it comes too. */
  raise(r, shout) {
    if (r.state === ALARMED || r.gone) return;
    const k = r.k, b = k.brain;
    r.state = ALARMED; r.meter = 1; r.lostT = 0; r.silent = false;
    k.relaxed = false;
    b.target = this.game.player; b.targetT = 0.5;
    b.cooldown = Math.max(b.cooldown, rand(0.35, 0.8));
    this.alarms++;
    this.ghost = false;
    if (shout) r.shoutT = 0.55;
  }

  shout(r) {
    const k = r.k, g = this.game;
    if (r.gone || k.dead || k.state !== 'active' || r.state !== ALARMED) return;
    const me = k.core.position;
    g.callout('ALARM!', k.getHeadPos(_h), 'crit');
    g.cryOut(k, 'kiai', 1);
    g.audio.taiko?.(0.8);
    for (let i = 0; i < this.n; i++) {
      const o = this.recs[i];
      if (o === r || o.gone || o.state === ALARMED || o.silent || o.k.state !== 'active') continue;
      const q = o.k.core.position;
      if (Math.hypot(q.x - me.x, q.z - me.z) < this.ear) this.raise(o, false);
    }
  }

  /** Lost him: back to looking, where he was seen last. */
  search(r) {
    const b = r.k.brain;
    b.runner.cancel(); b.target = null; b.comboLeft = 0;
    r.state = SUSPICIOUS; r.phase = GO; r.phT = 0; r.go = true; r.meter = 0.85; r.quietT = 0; r.wary = true;
    if (!this.game.arena.solidAt(r.poiX, r.poiZ) || Math.hypot(r.poiX, r.poiZ) > 12.5) { r.phase = LOOK; }
  }

  /** A guard is dead (or out of it for good): where he lies is something to find, his fall something to hear. */
  fell(r) {
    const k = r.k;
    r.gone = true;
    if (r.tag && r.aw) r.aw.remove();
    r.tag = null; r.aw = null;
    const p = k.parts.torso.position;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z) || k.fell) return;
    if (this.nBodies < MAX_BODIES) { const j = this.nBodies++ * 3; this.bodies[j] = p.x; this.bodies[j + 1] = p.z; this.bodies[j + 2] = 0; }
    if (r.silent) this.noise(p.x, p.z, 3, 0.42, k); else this.noise(p.x, p.z, 9, 0.6, k);
  }

  /** Is the line between two points broken by something solid? */
  blocked(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    if (l2 < 0.01) return false;
    const obs = this.game.arena.obstacles;
    for (let i = 0; i < obs.length; i++) {
      const o = obs[i];
      if (cuts(ax, az, dx, dz, l2, o[0], o[1], o[2] * 0.85)) return true;
    }
    const sc = this.screens;
    for (let i = 0; i < sc.length; i++) {
      const it = sc[i];
      if (!it.broken && it.body && cuts(ax, az, dx, dz, l2, it.body.position.x, it.body.position.z, 0.7)) return true;
    }
    return false;
  }

  /** Walk towards a spot, round whatever stands in the way. Returns how far it still is. */
  walk(r, it, me, tx, tz, speed, dt) {
    let dx = tx - me.x, dz = tz - me.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) { it.move.set(0, 0, 0); return d; }
    dx /= d; dz /= d;
    let mx = dx * speed, mz = dz * speed;
    const obs = this.game.arena.obstacles;
    for (let i = 0; i < obs.length; i++) {
      const o = obs[i], ax = me.x - o[0], az = me.z - o[1], da = Math.hypot(ax, az), reach = o[2] + 1;
      if (da >= reach || da < 0.001 || ax * dx + az * dz > 0) continue;
      const push = (reach - da) * speed, side = (-az * dx + ax * dz) >= 0 ? 1 : -1;
      mx += (ax / da) * push + (-az / da) * side * push;
      mz += (az / da) * push + (ax / da) * side * push;
    }
    const rr = Math.hypot(me.x, me.z);
    if (rr > 12) { mx -= (me.x / rr) * (rr - 12) * 3; mz -= (me.z / rr) * (rr - 12) * 3; }
    const m = Math.hypot(mx, mz);
    if (m > speed) { mx *= speed / m; mz *= speed / m; }
    it.move.set(mx, 0, mz);
    if (m > 0.2) it.yaw = angleLerp(it.yaw, Math.atan2(-mx, -mz), dampFactor(5, dt));
    return d;
  }

  // ------------------------------------------------------------------ the night
  victory() {
    const g = this.game, L = this.night, plan = this.plan;
    this.phase = 'won';
    this.wonT = 3.4;
    this.cleared++;
    const ghost = this.alarms === 0;
    const before = g.progress.honor;
    g.progress.earn(40 + 20 * L + (ghost ? 60 + 20 * L : 0));
    const got = g.progress.honor - before;
    if (!plan) {
      const b = this.best;
      if (L > b.night) { b.night = L; this.newBest = true; }
      if (ghost && L > b.ghost) { b.ghost = L; this.newBest = true; }
      try { localStorage.setItem(KEY, JSON.stringify(b)); } catch { /* no storage: lasts for this visit only */ }
    }
    this.decide(true);
    g.callout(this.boss ? 'HAUPTMANN GEFALLEN' : 'LAGER GEFALLEN', null, 'parry');
    this.say(`Nacht ${L} geschafft`, `${fmtTime(this.nightT)} · ${g.kills} getötet · ${ghost ? 'ungesehen' : `${this.alarms}× Alarm`}${got > 0 ? ` · +${got} Ehre` : ''}`, 6);
  }

  /** The outcome is known: note it, tell whoever asked. */
  decide(won) {
    if (this.over) return;
    const g = this.game;
    this.over = true; this.won = won; this.ghost = won && this.alarms === 0;
    this.result = { won, ghost: this.ghost, night: this.night, kills: g.kills, time: Math.floor(this.nightT), alarms: this.alarms };
    const done = this.plan?.done;
    if (done) { try { done(this.result); } catch (err) { console.warn('stealth: done()', err); } }
  }

  next() {
    const g = this.game;
    if (this.plan) { this.phase = 'done'; return; }
    const kills = g.kills, t = g.runT;
    this.advancing = true;
    g.resetArena();
    g.kills = kills; g.runT = t;
  }

  /** Room to stand: nothing solid, not on the podium, not at an open edge, inside the camp. */
  free(x, z) {
    const g = this.game, a = g.arena;
    return Math.hypot(x, z) < 11.6 && a.solidAt(x, z) && !a.nearEdge(x, z, 2.6) && g.spotFree(x, z) && g.groundAt(x, z, 10) < 0.05;
  }

  /** The way between two spots is free to walk. */
  clearWay(ax, az, bx, bz, sx = 0, sz = 0, keep = 0) {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8));
    for (let i = 1; i < n; i++) {
      const u = i / n, x = ax + (bx - ax) * u, z = az + (bz - az) * u;
      if (!this.free(x, z) || (keep > 0 && Math.hypot(x - sx, z - sz) < keep)) return false;      // (… and nowhere too near to (sx, sz))
    }
    return true;
  }

  /** A free spot at or near a point (into `out`); false when there is none. */
  near(x, z, out) {
    if (this.free(x, z)) { out.set(x, 0, z); return true; }
    for (let ring = 1; ring <= 5; ring++) for (let i = 0; i < 10; i++) {
      const a = i * 0.628 + ring, px = x + Math.sin(a) * ring * 0.8, pz = z + Math.cos(a) * ring * 0.8;
      if (this.free(px, pz)) { out.set(px, 0, pz); return true; }
    }
    return false;
  }

  /** Fill the camp: the player at the edge, the commander at the far side, guards at posts and on their rounds. */
  place() {
    const g = this.game, P = g.player, plan = this.plan, L = this.night;
    this.screens.length = 0;
    for (const it of g.arena.breakables.items) if (it.kind === 'screen') this.screens.push(it);
    // the player comes in at the edge, sword sheathed
    let sx = 0, sz = 9.9;
    if (plan?.start && this.near(plan.start.x, plan.start.z, _g)) { sx = _g.x; sz = _g.z; }
    else for (let i = 0; i < 24; i++) {
      const a = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.22, x = Math.sin(a) * 9.9, z = Math.cos(a) * 9.9;
      if (this.free(x, z)) { sx = x; sz = z; break; }
    }
    const sl = Math.hypot(sx, sz) || 1, yaw = Math.atan2(sx, sz);
    P.resetTo(_g.set(sx, 0, sz), yaw);
    g.ctl.yaw = yaw; g.ctl.faceYaw = yaw; g.ctl.pitch = -0.2;
    g.ctl.calmT = 99;
    this.setSneak(false);
    const ux = -sx / sl, uz = -sz / sl;              // into the camp
    const farFrom = (x, z, d) => Math.hypot(x - sx, z - sz) >= d;
    // (nobody stands, and no round leads, where the player could be seen the moment he comes in)
    const keepPost = Math.max(9.6, this.range + 1.2), keepWay = Math.max(8.6, this.range + 1.5);
    const apart = (x, z, d) => { for (let i = 0; i < this.n; i++) { const r = this.recs[i]; if (Math.hypot(r.postX - x, r.postZ - z) < d) return false; } return true; };

    // ---- the commander
    let cx = ux * 9, cz = uz * 9;
    const want = plan ? plan.commander : null;
    if (want !== false) {
      let type = L >= 6 ? 'oni' : L >= 3 ? 'daimyo' : 'samurai', entry = null, cyaw = Math.atan2(ux, uz) + rand(-0.5, 0.5);
      if (want && typeof want === 'object') {
        if (TYPES[want.type]) type = want.type;
        if (Number.isFinite(want.x) && Number.isFinite(want.z)) { cx = want.x; cz = want.z; }
        if (Number.isFinite(want.yaw)) cyaw = want.yaw;
      } else if (typeof want === 'string' && TYPES[want]) type = want;
      if (want === 'nemesis' || (!plan && L >= 3)) {
        const e = g.nemesis?.take?.();
        if (e && TYPES[e.type] && !TYPES[e.type].mounted) entry = e;
      }
      if (this.near(cx, cz, _g)) { cx = _g.x; cz = _g.z; }
      const r = this.add(type, cx, cz, cyaw, true, entry);
      if (r) { r.sweep = 0.45; this.boss = r.k; r.k.postureMax *= 1 + 0.06 * L; }
    }

    // ---- the guards
    if (plan && Array.isArray(plan.guards)) {
      for (const s of plan.guards) {
        if (this.n >= MAX || !s || !Number.isFinite(s.x) || !Number.isFinite(s.z)) continue;
        const r = this.add(TYPES[s.type] && !TYPES[s.type].mounted ? s.type : 'ashigaru', s.x, s.z, Number.isFinite(s.yaw) ? s.yaw : 0, false, null);
        if (r && Array.isArray(s.route)) for (const w of s.route) if (r.nWp < 4 && Array.isArray(w) && Number.isFinite(w[0]) && Number.isFinite(w[1])) { r.route[r.nWp * 2] = w[0]; r.route[r.nWp * 2 + 1] = w[1]; r.nWp++; }
      }
      return;
    }
    const total = plan && plan.guards !== null ? plan.guards : Math.min(8, 4 + L);
    const patrols = Math.min(total, L < 2 ? 1 : L < 5 ? 2 : 3);
    const close = this.boss ? Math.min(total - patrols, L < 2 ? 1 : 2) : 0;
    let archers = 0;
    const roll = (post) => {
      const q = Math.random();
      if (post && L >= 2 && archers < (L >= 4 ? 2 : 1) && q < 0.3) { archers++; return 'archer'; }
      if (L >= 3 && q < 0.2 + 0.04 * L) return 'samurai';
      return q < 0.6 ? 'ronin' : 'ashigaru';
    };
    // his own men stand near him, one to each side, looking out
    for (let i = 0; i < close; i++) {
      const s = i ? -1 : 1, x = cx + uz * s * 2.6 - ux * 1.1, z = cz - ux * s * 2.6 - uz * 1.1;
      if (!this.near(x, z, _g) || !apart(_g.x, _g.z, 1.6)) continue;
      this.add(roll(false), _g.x, _g.z, Math.atan2(ux, uz) + s * rand(0.5, 1.3), false, null);
    }
    // posts spread over the camp, each looking his own way (never straight at where the player comes in)
    for (let i = total - patrols - close; i > 0; i--) {
      for (let t = 0; t < 90; t++) {
        const a = Math.random() * Math.PI * 2, rr = rand(2.5, 10.5), x = Math.sin(a) * rr, z = Math.cos(a) * rr;
        if (!this.free(x, z) || !farFrom(x, z, keepPost) || !apart(x, z, 3.4)) continue;
        let py = Math.random() * Math.PI * 2;
        if (-Math.sin(py) * (sx - x) - Math.cos(py) * (sz - z) > 0) py += Math.PI;
        this.add(roll(true), x, z, py, false, null);
        break;
      }
    }
    // rounds: three or four spots with a free way between them
    for (let i = 0; i < patrols; i++) {
      const r0 = this.n < MAX ? this.recs[this.n] : null;
      if (!r0) break;
      const R = r0.route;
      let nw = 0;
      for (let t = 0; t < 220 && nw < 4; t++) {
        const a = Math.random() * Math.PI * 2, rr = rand(2, 10.5), x = Math.sin(a) * rr, z = Math.cos(a) * rr;
        if (!this.free(x, z) || !farFrom(x, z, keepWay)) continue;
        if (nw === 0) { if (!apart(x, z, 2.5) || !farFrom(x, z, keepPost + 0.2)) continue; }      // (where he starts: far enough that the player still stands at ease)
        else {
          const px = R[nw * 2 - 2], pz = R[nw * 2 - 1], d = Math.hypot(x - px, z - pz);
          if (d < 4 || d > 11 || !this.clearWay(px, pz, x, z, sx, sz, keepWay)) continue;
          if (nw >= 2 && !this.clearWay(x, z, R[0], R[1], sx, sz, keepWay)) continue;      // (the way back to the first one, too)
        }
        R[nw * 2] = x; R[nw * 2 + 1] = z; nw++;
        if (nw === 3 && Math.random() < 0.5) break;
      }
      if (nw < 2) continue;
      const x0 = R[0], z0 = R[1], x1 = R[2], z1 = R[3];
      const r = this.add(roll(false), x0, z0, Math.atan2(-(x1 - x0), -(z1 - z0)), false, null);
      if (r) { r.nWp = nw; r.wp = 1; }
    }
    // sharper with every night
    for (let i = 0; i < this.n; i++) {
      const b = this.recs[i].k.brain;
      b.aggr *= 1 + 0.03 * (L - 1);
      b.blockSkill = Math.min(0.9, b.blockSkill + 0.02 * (L - 1));
    }
  }

  /** One man of the camp. Returns his record. */
  add(type, x, z, yaw, boss, entry) {
    const g = this.game;
    if (this.n >= MAX) return null;
    const pos = new THREE.Vector3(x, 0, z);
    const k = entry ? g.nemesis.spawn(entry, pos) : g.spawnFighter(1, type, pos, boss ? this.bossType[type] : undefined);
    if (!k) return null;
    const r = this.recs[this.n++], route = r.route, i = r.i;
    Object.assign(r, makeRecBlank);
    r.i = i; r.route = route;
    r.k = k; r.boss = boss; r.seed = Math.random() * 6.28;
    r.postX = x; r.postZ = z; r.postYaw = yaw;
    r.showR = this.range;
    k.stRec = r;
    k.relaxed = true;
    k.intent.yaw = yaw;
    k.brain.target = null;
    k.brain.wasLost = true;
    return r;
  }

  /** Everything of the night is dropped (the fighters themselves are the game's to take away). */
  clear() {
    for (let i = 0; i < this.n; i++) {
      const r = this.recs[i];
      if (r.aw) r.aw.remove();
      if (r.k) r.k.stRec = null;
      r.k = null; r.tag = null; r.aw = null; r.gone = true;
    }
    this.n = 0;
    this.nBodies = 0;
    this.screens.length = 0;
    this.fly.length = 0;
    this.boss = null;
    this.cones.count = 0;
    this.setSneak(false);
  }

  setSneak(on) {
    const P = this.game.player;
    P.sneak = on ? 1 : 0;
  }

  /** Night, whatever it was before (the mode is built for it). */
  dark() {
    const g = this.game;
    if (g.weather.key === 'night') return;
    g.weather.set('night');
    if (g.ui?.weather) g.ui.weather.textContent = g.weather.name;
  }

  // ------------------------------------------------------------------ what is shown
  /** The fan of the cone for a half angle (the same model, moved: nothing new is made). */
  shape(half) {
    if (this.shaped === half) return;
    this.shaped = half;
    const pos = this.cones.geometry.attributes.position, a = pos.array;
    a[0] = a[1] = a[2] = 0;
    for (let s = 0; s <= SEG; s++) {
      const ang = -half + (2 * half * s) / SEG, x = Math.sin(ang), z = -Math.cos(ang);
      let j = (1 + s) * 3;
      a[j] = x * 0.93; a[j + 1] = 0; a[j + 2] = z * 0.93;
      j = (1 + SEG + 1 + s) * 3;
      a[j] = x; a[j + 1] = 0; a[j + 2] = z;
    }
    pos.needsUpdate = true;
  }

  /** The cones on the ground and the marks over the heads. */
  draw(liveDt) {
    const c = this.cones, e = c.instanceMatrix.array, col = c.instanceColor.array, P = this.game.player;
    const mul = (P.sprinting ? 1.35 : P.sneak ? 0.5 : 1), ease = liveDt > 0 ? dampFactor(7, liveDt) : 0;
    let n = 0;
    for (let i = 0; i < this.n; i++) {
      const r = this.recs[i], k = r.k;
      if (r.gone) continue;
      // the mark on his name tag: only written when it changes
      const el = k.labelEl || null;
      if (el !== r.tag) {
        r.tag = el; r.aw = null; r.awCode = -1; r.awSym = 0;
        if (el) { const aw = r.aw = document.createElement('div'); aw.className = 'st-aw'; aw.innerHTML = '<b></b><u></u>'; el.appendChild(aw); if (r.boss) el.classList.add('st-boss'); }
      }
      if (r.aw) {
        const q = r.state === ALARMED ? 8 : Math.round(clamp(r.meter, 0, 1) * 8), code = r.state * 16 + q;
        if (code !== r.awCode) {
          r.awCode = code;
          r.aw.className = `st-aw s${r.state} m${q}`;
          const sym = r.state === ALARMED ? 2 : r.state === SUSPICIOUS || q > 0 ? 1 : 0;
          if (sym !== r.awSym) { r.awSym = sym; r.aw.firstChild.textContent = sym === 2 ? '!' : sym === 1 ? '?' : ''; }
        }
      }
      if (r.state === ALARMED || k.state !== 'active' || r.silent) continue;
      let R = this.range * mul * (r.wary ? 1.2 : 1) * (r.state === SUSPICIOUS ? 1.15 : 1);
      if (this.pSmoke) R = 1.5;
      r.showR += (R - r.showR) * ease;
      const p = k.core.position, yaw = k.intent.yaw, cs = Math.cos(yaw) * r.showR, sn = Math.sin(yaw) * r.showR, j = n * 16;
      e[j] = cs; e[j + 1] = 0; e[j + 2] = -sn; e[j + 3] = 0;
      e[j + 4] = 0; e[j + 5] = 1; e[j + 6] = 0; e[j + 7] = 0;
      e[j + 8] = sn; e[j + 9] = 0; e[j + 10] = cs; e[j + 11] = 0;
      e[j + 12] = p.x; e[j + 13] = (k.groundY || 0) + 0.06; e[j + 14] = p.z; e[j + 15] = 1;
      const a = COL[r.state], b = COL[r.state + 1], u = r.state === UNAWARE ? clamp(r.meter / SUSPECT_AT, 0, 1) : clamp((r.meter - SUSPECT_AT) / (1 - SUSPECT_AT), 0, 1), m = n * 3;
      col[m] = a[0] + (b[0] - a[0]) * u; col[m + 1] = a[1] + (b[1] - a[1]) * u; col[m + 2] = a[2] + (b[2] - a[2]) * u;
      n++;
    }
    c.count = n;
    if (n) { c.instanceMatrix.needsUpdate = true; c.instanceColor.needsUpdate = true; }
  }

  /** The player's own state: hidden, noticed, hunted; how many guards are left; whether the alarm is up. */
  hud() {
    const h = this.hEl;
    if (!h) return;
    let max = 0, alarm = 0, left = 0, susp = false;
    for (let i = 0; i < this.n; i++) {
      const r = this.recs[i];
      if (r.gone) continue;
      if (!r.boss) left++;
      if (r.state === ALARMED) alarm++;
      else { if (r.meter > max) max = r.meter; if (r.state === SUSPICIOUS) susp = true; }
    }
    const st = alarm ? 2 : susp || max > 0.05 ? 1 : 0;
    if (st !== this.hudSt) { this.hudSt = st; this.el.dataset.st = st; h.st.textContent = STATUS[st]; }
    const q = alarm ? 20 : Math.round(clamp(max, 0, 1) * 20);
    if (q !== this.hudQ) { this.hudQ = q; h.fill.style.width = q * 5 + '%'; }
    const code = this.night * 1000 + left * 10 + (alarm ? 1 : 0);
    if (code !== this.hudCode) { this.hudCode = code; h.ct.textContent = `Nacht ${this.night} · Wachen: ${left} · Alarm: ${alarm ? 'ja' : 'nein'}`; }
    const sneak = !!this.game.player.sneak;
    if (sneak !== this.hudSneak) { this.hudSneak = sneak; h.sn.classList.toggle('on', sneak); }
  }

  /** A line under the display for a few seconds (the night begins, the night is won). */
  say(title, detail, t) {
    const h = this.hEl;
    this.msgT = t;
    if (!h) return;
    if (h.mt.textContent !== title) h.mt.textContent = title;
    if (h.md.textContent !== detail) h.md.textContent = detail;
    h.msg.classList.toggle('show', t > 0);
  }
}

// (what a record is set back to when a new man gets it; the route and the index are its own)
const makeRecBlank = (() => { const r = makeRec(0); delete r.route; delete r.i; return r; })();

/** Does the segment from (ax, az) along (dx, dz) pass through the circle — which neither end stands in? */
function cuts(ax, az, dx, dz, l2, ox, oz, r) {
  const fx = ox - ax, fz = oz - az;
  const u = (fx * dx + fz * dz) / l2;
  if (u <= 0 || u >= 1) return false;
  const px = fx - dx * u, pz = fz - dz * u;
  return px * px + pz * pz < r * r;
}
