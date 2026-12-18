// Schlacht: a pitched battle. Two lines face each other across the place, the player is one man in his;
// a short stillness, a war cry, and the lines close. Nobody fights to the last man: a side that has lost
// too many, or its commander, wavers and then breaks, and whoever breaks runs for his end of the field.
// A won battle is followed by a bigger one (the mode's ladder, a scored run).
//
//   game.battle.begin({ size, enemyTypes, commander, number, onEnd })
//                                     ONE battle with these parameters, in whatever mode is being played
//                                     (size: men a side, or { own, foe }; enemyTypes: roster keys the enemy
//                                     line is made of; commander: a roster key, or false for none)
//   game.battle.outcome               null while it is undecided, then 'won' or 'lost'
//   game.battle.onEnd                 called with the outcome once
//   game.battle.on / phase            a battle is in the field / 'muster' | 'fight' | 'rout' | 'won' | 'lost'
//   game.battle.strength / morale     [own, foe]: men still fighting, and 0..1
//
// This many fighters at once is what the game's performance work is for (see Samurai.buildLod, the sleeping
// props in physics.js, Game.labelMax / corpseCap): while a battle is in the field every fighter but the
// player is drawn as a few skinned meshes, only the nearest wear name tags, and the dead are cleared sooner.
import * as THREE from 'three';
import { TYPES } from './roster.js';
import { MAPS } from './maps.js';
import { POSES } from './combat.js';
import { buildParts } from './figure.js';
import { makeBannerTexture } from './arena.js';
import { rand, clamp, dampFactor, angleLerp } from './physics.js';

const KEY = 'vibesamurai.battle';
const SIZES = [8, 8, 10, 12, 12, 14];      // men a side, by graphics level (perf.js LEVELS)
const NARROW_MAX = 10;                     // ... and on a map with no room for riders (the bridge) never more
const MUSTER_T = 2.6;                      // the stillness before the cry
const WAVER = 0.45, BREAK = 0.22;          // morale at which a side wavers / breaks
const NEXT_T = 5;                          // after a victory, until the next line stands
const LOST_T = 7;
const ROUT_MAX = 14;                       // nobody is still running after this
const COL = 1.6, ROW = 1.7;                // room between men in a line, and between the ranks
const ORDERS = ['attack', 'hold', 'follow'];
const ORDER_NAME = { attack: 'Angriff', hold: 'Stellung halten', follow: 'Zu mir' };
const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

const BLUE = 0x20406a, RED = 0x8a1418;
// what the two sides wear: the player's in blue, the enemy's in red, each man with his side's flag on his back
const OWN = {
  spear: { cloth: 0x1c2a44, hakama: 0x14161c, armor: 0x20406a, lace: 0xe6e1d6, head: 'jingasa', prot: 0.38, sashimono: BLUE, saya: false },
  blade: { cloth: 0x1c2233, hakama: 0x15161c, armor: 0x1c2c4a, lace: 0xc9b25a, head: 'kabuto', crest: 'moon', sode: true, suneate: true, prot: 0.6, sashimono: BLUE },
  archer: { cloth: 0x24344e, hakama: 0x1a1c22, lace: 0xe6e1d6, head: 'jingasa', prot: 0.2, saya: false },
  commander: { cloth: 0x16203a, hakama: 0x101218, armor: 0x24467a, lace: 0xe8c860, trim: 0xe8c860, head: 'kabuto', crest: 'kuwagata', menpo: 0x101010, sode: true, suneate: true, prot: 0.72 },
};
const FOE = {
  spear: TYPES.ashigaru.styles[0],
  blade: { ...TYPES.samurai.styles[1], sashimono: RED },
  archer: TYPES.archer.styles[0],
  commander: { cloth: 0x2a1010, hakama: 0x140a0a, armor: 0x7a1a1a, lace: 0xe8c860, trim: 0xe8c860, head: 'kabuto', crest: 'kuwagata', menpo: 0x101010, sode: true, suneate: true, prot: 0.72 },
};
const role = (base, more) => ({ ...TYPES[base], ...more });
const ROLES = [
  {
    spear: role('ashigaru', { key: 'b-spear', weapons: ['yari'], styles: [OWN.spear], courage: 0.4 }),
    blade: role('samurai', { key: 'b-blade', styles: [OWN.blade] }),
    archer: role('archer', { key: 'b-archer', styles: [OWN.archer] }),
    commander: role('samurai', { key: 'b-taisho', name: 'Taishō', weapons: ['katana'], styles: [OWN.commander], rank: 4, courage: 1, posture: 1.8 }),
  },
  {
    spear: role('ashigaru', { key: 'b-spear', weapons: ['yari'], styles: [FOE.spear] }),
    blade: role('samurai', { key: 'b-blade', styles: [FOE.blade] }),
    archer: role('archer', { key: 'b-archer', styles: [FOE.archer] }),
    commander: role('samurai', { key: 'b-taisho', name: 'Taishō', weapons: ['katana', 'nodachi'], styles: [FOE.commander], rank: 4, courage: 1, posture: 1.8, heavy: 0.2 }),
    rider: TYPES.rider,
    oni: TYPES.oni,
    gunner: TYPES.gunner,
  },
];

const _me = new THREE.Vector3();
const _p = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** A stored record, or null: whatever is in the storage, only whole numbers that make sense come out of it. */
function read() {
  try {
    const r = JSON.parse(localStorage.getItem(KEY));
    if (!r || typeof r !== 'object') return null;
    const n = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
    const wave = n(r.wave), kills = n(r.kills), time = n(r.time);
    if (wave === null || wave < 1 || kills === null) return null;
    return { wave: Math.min(wave, 9999), kills: Math.min(kills, 99999), time: time ?? 0 };
  } catch { return null; }
}

/**
 * What a man who has lost heart does instead of thinking (it takes the place of Brain.update on him): he runs for
 * his end of the field, weapon down, and nothing else.
 */
function routUpdate(dt) {
  const k = this.k, it = k.intent;
  this.runner.cancel();
  k.attackPhase = null; k.atk = null; k.aimT = 0; this.tele = null; this.target = null; this.blockT = 0; this.comboLeft = 0;
  if (k.state !== 'active') { it.move.set(0, 0, 0); return; }
  it.mode = 'guard'; it.bladeDir = null; it.edgeHint = null; it.edgeExact = false; it.power = 1;
  this.runner.rest(dt, it, POSES.carry, 6);
  const me = k.getPos(_me), to = k.routTo;
  const dx = to.x - me.x, dz = to.z - me.z, d = Math.hypot(dx, dz) || 1;
  const sp = d > 0.5 ? 4.7 * (k.weapon?.def.moveMul ?? 1) : 0;
  this.steer((dx / d) * sp, (dz / d) * sp, me, null);
  if (sp > 0 && k.mountH <= 0) it.yaw = angleLerp(it.yaw, Math.atan2(-it.move.x, -it.move.z), dampFactor(6, dt));
  else if (sp > 0) it.yaw = angleLerp(it.yaw, Math.atan2(-dx, -dz), dampFactor(3, dt));
}

export class Battle {
  constructor(game) {
    this.game = game;
    this.key = 'battle';
    this.modes = {
      battle: {
        name: 'Schlacht', call: 'SCHLACHT', run: true, coop: true, nemesis: true,
        card: { glyph: '戦', title: 'Schlacht', text: 'Zwei Schlachtreihen, du stehst in einer. Wer den Anführer oder zu viele Männer verliert, bricht und flieht.' },
      },
    };
    this.on = false;
    this.phase = null;
    this.outcome = null;
    this.onEnd = null;
    this.ladder = false;          // battle after battle (the mode), or just the one (begin called from elsewhere)
    this.number = 0;
    this.t = 0;
    this.tick = 0;
    this.order = 'attack';
    this.strength = [0, 0];
    this.start = [0, 0];          // men on each side when the lines closed
    this.morale = [1, 1];
    this.wavered = [false, false];
    this.broken = -1;             // the side that broke
    this.leader = [null, null];
    this.leaderDown = [false, false];
    this.fled = 0;
    this.queue = [];              // men still to arrive (a few each frame, not all in one)
    this.size = [0, 0];
    this.slots = [[], []];
    this.backZ = 10;
    this.flags = [];              // standards planted behind the lines
    this.inside = true;           // begin() runs one battle in whatever mode is being played (the journey asks for this)
    this.kept = null;             // the game's settings as they were before the battle changed them
    this.hudText = '';
    this.resText = '';
    this.honor = 0;
    this.lostT = 0;
    this.standards = SIDE_LOOK.map((look) => makeStandard(look));
  }

  // ------------------------------------------------------------------ once
  ui() {
    const hud = this.hud = document.createElement('div');
    hud.id = 'battle-hud';
    hud.innerHTML = '<div class="bt-row"><b class="bt-n own">0</b><span class="bt-bar own" title="Moral"><i></i></span>'
      + '<em class="bt-name">Schlacht 1</em>'
      + '<span class="bt-bar foe" title="Moral"><i></i></span><b class="bt-n foe">0</b></div>'
      + '<div class="bt-order"><span class="bt-o">Befehl: Angriff</span><kbd>J</kbd></div>'
      + '<div class="bt-res"></div>';
    document.body.appendChild(hud);
    const $ = (sel) => hud.querySelector(sel);
    this.el = { n: [$('.bt-n.own'), $('.bt-n.foe')], bar: [$('.bt-bar.own i'), $('.bt-bar.foe i')], box: [$('.bt-bar.own'), $('.bt-bar.foe')], name: $('.bt-name'), order: $('.bt-o'), res: $('.bt-res') };
  }

  prewarm(group) {
    // every outfit and standard of the two sides, modelled and compiled now (the game adds each as it is drawn from afar)
    for (const st of [...Object.values(OWN), ...Object.values(FOE)]) { const { parts } = buildParts(st); for (const n in parts) group.add(parts[n]); }
    for (const s of this.standards) group.add(s.clone());
  }

  wipe() { try { localStorage.removeItem(KEY); } catch { /* no storage */ } }

  record() {
    const r = read();
    return r ? `Rekord: Schlacht ${r.wave} · ${r.kills} besiegt · ${fmtTime(r.time)}` : 'Noch kein Rekord';
  }

  // ------------------------------------------------------------------ the mode
  enter() { this.order = 'attack'; }

  leave() { this.clear(); }

  /** The arena is being emptied (any mode): nothing of a battle outlives it. */
  reset() { this.clear(); this.number = 0; }

  /** The mode's own yard: the first battle of the ladder. */
  spawn(first) {
    if (!first) return;
    this.number = 0;
    this.ladder = true;
    this.begin({ ladder: true });
  }

  endRun(now) {
    const best = read(), score = (r) => r.wave * 1000 + r.kills;
    const mine = { wave: Math.max(1, now.wave), kills: now.kills, time: now.time };
    const record = !best || score(mine) > score(best);
    if (record) { try { localStorage.setItem(KEY, JSON.stringify(mine)); } catch { /* no storage: no record */ } }
    const line = (r) => `Schlacht ${r.wave} · ${r.kills} besiegt · ${fmtTime(r.time)}`;
    return line(mine) + (record ? '  —  neuer Rekord!' : `  —  Rekord: ${line(best)}`);
  }

  /** How many of a side may be mid-attack at once: a third of those still standing. */
  tokens(team) {
    if (!this.on) return undefined;
    const n = clamp(Math.ceil(this.strength[team] / 3), 2, 5);
    return team === 1 ? Math.max(1, n + (this.game.diff.tokens || 0)) : n;
  }

  keys(pressed) {
    if (this.on && pressed.has('KeyJ') && !this.game.defense.active) this.setOrder(ORDERS[(ORDERS.indexOf(this.order) + 1) % ORDERS.length], true);
    return false;
  }

  // ------------------------------------------------------------------ one battle
  /** How many men a side this machine is given (see SIZES). */
  sizeFor() {
    const g = this.game, n = SIZES[clamp(g.quality?.level ?? 3, 0, SIZES.length - 1)];
    return MAPS[g.map].swap?.rider ? Math.min(n, NARROW_MAX) : n;
  }

  begin(opts = {}) {
    const g = this.game;
    const again = this.on && opts.ladder;        // the ladder's next battle: the player's line stays in the field
    if (!again) this.clear();
    this.on = true;
    this.ladder = !!opts.ladder;
    this.number = opts.number ?? this.number + 1;
    this.opts = opts;
    this.outcome = null;
    this.onEnd = opts.onEnd || null;
    this.phase = 'muster';
    this.t = 0; this.tick = 0; this.lostT = 0;
    this.broken = -1; this.fled = 0; this.honor = 0;
    this.wavered[0] = this.wavered[1] = false;
    this.morale[0] = this.morale[1] = 1;
    this.leaderDown[0] = this.leaderDown[1] = false;
    this.leader[1] = null;
    if (this.ladder) g.wave = this.number;
    // what a crowd needs from the game (given back in clear)
    if (!this.kept) {
      this.kept = { lodDist: g.lodDist, labelMax: g.labelMax, corpseCap: g.corpseCap, corpseRest: g.corpseRest };
      g.lodDist = 0; g.labelMax = 7; g.corpseCap = 6; g.corpseRest = 2;
    }
    const base = this.sizeFor(), b = this.number;
    const size = typeof opts.size === 'number' ? { own: opts.size, foe: opts.size } : opts.size || {};
    this.size[0] = clamp(Math.round(size.own ?? base), 1, 16);
    this.size[1] = clamp(Math.round(size.foe ?? base + (this.ladder ? Math.min(2, Math.floor((b - 1) / 2)) : 0)), 1, 18);
    this.layout();
    this.queue.length = 0;
    this.muster(0);
    this.muster(1);
    if (!again) this.plant();
    if (!again && this.ladder) {
      // the player takes his place in the middle of the front rank
      const s = this.slots[0][0];
      g.player.resetTo(_p.set(s.x, 0, s.z), 0);
      g.ctl.reset(); g.ctl.yaw = 0; g.ctl.faceYaw = 0;
    }
    g.callout(`SCHLACHT ${this.number}`, null, 'crit');
    g.audio.taiko(0.7);
    this.hud?.classList.add('show');
    this.tally();
    this.draw();
    return this;
  }

  /** Where the lines stand: the map says how much room there is, rank behind rank from the front back to its end. */
  layout() {
    const g = this.game, A = g.arena;
    let far = 0;
    while (far < 40 && A.inside(0, far + 0.5, 2.4) && A.inside(0, -far - 0.5, 2.4)) far += 0.5;
    this.backZ = far;
    const front = clamp(far * 0.5, 4.5, 9);
    for (let team = 0; team < 2; team++) {
      const sign = team === 0 ? 1 : -1, list = this.slots[team], want = Math.max(this.size[team] + 4, 8);
      list.length = 0;
      for (let r = 0; r < 12 && list.length < want; r++) {
        const z = sign * (front + r * ROW);
        if (!A.inside(0, z, 1.2)) break;
        const off = r % 2 ? COL / 2 : 0;
        for (let c = 0; c < 7 && list.length < want; c++) {
          // from the middle outwards
          const x = (c === 0 ? 0 : Math.ceil(c / 2) * (c % 2 ? 1 : -1) * COL) + off;
          if (!A.inside(x, z, 0.9) || !A.solidAt(x, z) || A.nearEdge(x, z, 1.2) || !g.spotFree(x, z)) continue;
          if (team === 0 && r > 0 && r < 3 && Math.abs(x) < 1.3) continue;      // (nobody right behind the player: that is where the camera is)
          list.push({ x, z, row: r });
        }
      }
      if (!list.length) list.push({ x: 0, z: sign * 3, row: 0 });
    }
  }

  /** Who a side's line is made of, front to back. */
  roster(team) {
    const n = this.size[team] - (team === 0 ? 1 : 0), b = this.number, o = this.opts || {}, R = ROLES[team], list = [];
    if (n <= 0) return list;
    if (team === 1 && Array.isArray(o.enemyTypes) && o.enemyTypes.length) {
      const cmd = o.commander === false ? null : TYPES[o.commander] || R.commander;
      for (let i = 0; i < n - (cmd ? 1 : 0); i++) { const t = TYPES[o.enemyTypes[i % o.enemyTypes.length]] || R.spear; list.push([t.ranged ? 'archer' : t.key, t]); }
      list.sort((a, c) => (a[1].ranged ? 1 : 0) - (c[1].ranged ? 1 : 0));
      if (cmd) list.splice(Math.min(list.length, Math.ceil(n / 2)), 0, ['commander', cmd]);
      return list;
    }
    const cmd = team === 1 && o.commander === false ? 0 : 1;
    const archers = n >= 5 ? Math.max(1, Math.round(n * 0.17)) : 0;
    let blades = Math.round(n * (team === 0 ? 0.25 : Math.min(0.42, 0.2 + 0.04 * (b - 1))));
    const riders = team === 1 && !MAPS[this.game.map].swap?.rider ? (b >= 6 ? 2 : b >= 3 ? 1 : 0) : 0;
    const oni = team === 1 && b >= 4 ? 1 : 0;
    blades = Math.max(0, Math.min(blades, n - cmd - archers - riders - oni - 2));
    const spears = Math.max(0, n - cmd - archers - riders - oni - blades);
    for (let i = 0; i < spears; i++) list.push(['spear', R.spear]);
    for (let i = 0; i < oni; i++) list.push(['oni', R.oni]);
    for (let i = 0; i < blades; i++) list.push(['blade', R.blade]);
    if (cmd) list.splice(Math.min(list.length, spears + oni + Math.floor(blades / 2)), 0, ['commander', (team === 1 && TYPES[o.commander]) || R.commander]);
    for (let i = 0; i < riders; i++) list.push(['rider', R.rider]);
    for (let i = 0; i < archers; i++) list.push(['archer', team === 1 && b >= 5 && i === 0 ? R.gunner : R.archer]);
    return list.slice(0, n);
  }

  /** Call a side to its line: who is still there goes back to his place, who is missing arrives. */
  muster(team) {
    const g = this.game, want = this.roster(team), slots = this.slots[team];
    const have = [];
    for (const k of g.npcs) {
      if (k.bSide !== team || k.dead || k.counted || k.disposed || k.bRout) continue;
      // whoever came out of the last battle badly hurt leaves the field (a fresh man takes his place); the rest are bound up
      if (k.severed.size || k.inj.vitality < 0.6 || !k.weapon?.attached) { this.sendOff(k, team); continue; }
      k.inj.treat();
      have.push(k);
    }
    let at = team === 0 ? 1 : 0;          // (the player's own place is the first of his line)
    for (const [name, type] of want) {
      const slot = slots[at++ % slots.length];
      const i = have.findIndex((k) => k.bRole === name);
      if (i >= 0) { const k = have.splice(i, 1)[0]; this.place(k, slot); continue; }
      this.queue.push({ team, name, type, slot });
    }
    for (const k of have) this.place(k, slots[at++ % slots.length]);       // (more than the line asks for: they stay all the same)
  }

  /** A man's place in the line: he holds it until the lines close. */
  place(k, slot) {
    const post = k.brain.post || (k.brain.post = new THREE.Vector3());
    post.set(slot.x, 0, slot.z);
    k.brain.leash = 0.05; k.brain.follow = false;
    k.brain.target = null; k.brain.targetT = 0;
  }

  /** One man arrives at his place. */
  arrive(q) {
    const g = this.game, team = q.team, yaw = team === 0 ? 0 : Math.PI;
    const k = g.spawnFighter(team, q.type.key, _p.set(q.slot.x, 0, q.slot.z).clone(), q.type);
    k.bSide = team; k.bRole = q.name;
    k.intent.yaw = yaw;
    if (k.state === 'active') { k.core.quaternion.setFromAxisAngle(UP, yaw); k.yawActual = yaw; }
    this.place(k, q.slot);
    if (team === 1 && this.ladder) {
      // every battle they are a little quicker to strike, better at guarding and harder to shake
      const w = this.number - 1;
      k.brain.aggr *= 1 + 0.04 * w;
      k.brain.blockSkill = Math.min(0.9, k.brain.blockSkill + 0.02 * w);
      k.postureMax *= 1 + 0.05 * w;
    }
    if (q.name === 'commander') {
      this.leader[team] = k;
      this.leaderDown[team] = false;
      k.parts.torso.add(k.bStandard = this.standards[team].clone());
    }
    return k;
  }

  /** The standards behind each line. */
  plant() {
    const g = this.game;
    for (let team = 0; team < 2; team++) {
      const slots = this.slots[team], last = slots[Math.min(slots.length - 1, this.size[team] + 1)], sign = team === 0 ? 1 : -1;
      for (const side of [-1, 1]) {
        const s = this.standards[team].clone();
        const z = clamp(Math.abs(last.z) + 1.3, 0, this.backZ + 1.2) * sign;
        _p.set(side * 2.4, 0, z);
        g.arena.keepIn(_p, 1.1);
        s.position.set(_p.x, -0.25, _p.z);
        s.scale.setScalar(1.55);
        s.rotation.y = team === 0 ? Math.PI : 0;
        g.scene.add(s);
        this.flags.push(s);
      }
    }
  }

  /** Take the battle out of the field (not the fighters: whoever resets the arena removes them). */
  clear() {
    const g = this.game;
    for (const f of this.flags) g.scene.remove(f);
    this.flags.length = 0;
    this.queue.length = 0;
    if (this.kept) { Object.assign(g, this.kept); this.kept = null; }
    this.on = false; this.phase = null; this.ladder = false;
    this.leader[0] = this.leader[1] = null;
    this.strength[0] = this.strength[1] = 0;
    this.hud?.classList.remove('show');
    this.say('');
  }

  // ------------------------------------------------------------------ orders
  setOrder(order, say) {
    this.order = order;
    if (this.phase === 'fight' || this.phase === 'rout') for (const k of this.game.npcs) if (k.bSide === 0 && !k.bRout && !k.human && k.brain) this.obey(k);
    if (say) this.game.callout('BEFEHL: ' + ORDER_NAME[order].toUpperCase(), null, 'small');
    this.draw();
  }

  /** One man of the player's line does what was ordered. */
  obey(k) {
    const b = k.brain;
    if (this.order === 'attack') { b.post = null; return; }
    if (!b.post) b.post = new THREE.Vector3();
    if (this.order === 'hold') { k.getPos(b.post).setY(0); b.leash = 5; b.follow = false; } else { b.leash = 6.5; b.follow = true; }
    b.targetT = 0;
  }

  // ------------------------------------------------------------------ every frame
  update(dt) {
    if (!this.on) return;
    const g = this.game;
    // the lines fill up a few men a frame (a whole line at once would be a frame that takes too long)
    if (this.queue.length && dt > 0) { for (let i = 0; i < 2 && this.queue.length; i++) this.arrive(this.queue.shift()); if (!this.queue.length) this.tally(); }
    if (dt <= 0) return;
    this.t += dt;
    if (this.phase === 'muster') {
      if (!this.queue.length) this.face(dt);
      if (this.queue.length) this.t = 0;
      else if (this.t > MUSTER_T) this.charge();
    }
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = 0.25;
    this.tally();
    if (this.phase === 'fight') this.judge();
    this.chase();
    if (this.phase === 'won' && this.ladder && this.t > NEXT_T && !g.runOver) {
      g.ctl.heals = Math.min(g.ctl.maxHeals, g.ctl.heals + 1);
      this.say('');
      this.begin({ ...this.opts, ladder: true, number: undefined });
    } else if (this.phase === 'lost' && this.ladder) {
      this.lostT += 0.25;
      if (this.lostT > LOST_T && !g.playerDownT) g.resetArena();
    }
    this.draw();
  }

  /** While the lines stand: every man turned towards the enemy. */
  face(dt) {
    const f = dampFactor(5, dt);
    for (const k of this.game.npcs) {
      if (k.bSide === undefined || k.state !== 'active' || !k.brain?.post || k.mountH > 0) continue;
      const p = k.core.position, post = k.brain.post;
      if (Math.abs(p.x - post.x) + Math.abs(p.z - post.z) < 1) k.intent.yaw = angleLerp(k.intent.yaw, k.bSide === 0 ? 0 : Math.PI, f);
    }
  }

  /** The cry, and the lines close. */
  charge() {
    const g = this.game;
    this.phase = 'fight';
    this.t = 0;
    let cries = 0;
    for (const k of g.npcs) {
      if (k.bSide === undefined || k.human || !k.brain) continue;
      if (k.bSide === 1) k.brain.post = null; else this.obey(k);
      k.brain.targetT = rand(0, 0.5);
      if (cries < 5 && g.cryOut(k, 'kiai', 0.6)) cries++;
    }
    this.tally();
    this.start[0] = Math.max(1, this.strength[0]); this.start[1] = Math.max(1, this.strength[1]);
    g.callout('ANGRIFF!', null, 'crit');
    g.audio.taiko(1);
  }

  /** Count who still fights on either side. */
  tally() {
    const g = this.game, s = this.strength, P = g.player;
    s[0] = P.dead || (P.state === 'ragdoll' && !P.inj.canStand) ? 0 : 1;
    s[1] = 0;
    for (const k of g.npcs) {
      if (k.disposed || k.dead || k.counted || k.armless || k.bRout || k.isStructure) continue;
      s[k.team === 0 ? 0 : 1]++;
    }
    for (let team = 0; team < 2; team++) {
      const l = this.leader[team];
      if (l && !this.leaderDown[team] && (l.dead || l.counted || l.disposed)) {
        this.leaderDown[team] = true;
        if (team === 0 && (this.phase === 'fight')) g.callout('EUER TAISHŌ IST GEFALLEN!', null, 'parry');
      }
    }
  }

  /** Morale of both sides, and what follows from it. */
  judge() {
    const g = this.game, s = this.strength, n0 = this.start;
    for (let team = 0; team < 2; team++) {
      const other = 1 - team;
      const loss = 1 - s[team] / n0[team];
      const edge = (s[team] - s[other]) / Math.max(n0[0], n0[1]);
      const m = clamp(1 - loss * 1.15 + edge * 0.35 - (this.leaderDown[team] ? 0.25 : 0), 0, 1);
      this.morale[team] += (m - this.morale[team]) * 0.3;
    }
    for (let team = 0; team < 2; team++) {
      const m = this.morale[team];
      if (m < WAVER) {
        // the faint-hearted give ground
        const first = !this.wavered[team];
        this.wavered[team] = true;
        if (first) g.callout(team === 1 ? 'DER FEIND WANKT!' : 'DEINE LINIE WANKT!', null, 'parry');
        for (const k of g.npcs) {
          if (k.team !== team || k.human || !k.brain || k.state !== 'active' || k.bRout || k.mountH > 0) continue;
          if ((k.kind?.courage ?? 0.7) < 0.5 && Math.random() < (first ? 0.6 : 0.08)) { k.brain.fearT = rand(3, 6); k.brain.runner.cancel(); }
        }
      }
    }
    // (both at once: the side in worse heart goes; nobody breaks in the first moments of the clash)
    const worse = this.morale[0] < this.morale[1] ? 0 : 1;
    if (this.t > 3 && (this.morale[worse] < BREAK || s[worse] <= 0)) this.rout(worse);
  }

  /** This man leaves the field by his own end of it (see routUpdate, chase). */
  sendOff(k, team) {
    k.bRout = true;
    k.routT = 0;
    k.routTo = this.game.arena.keepIn(k.getPos(new THREE.Vector3()).setY(0).setZ((team === 0 ? 1 : -1) * (this.backZ + 0.2)), 2.2);
    k.routTo.x *= 0.8;
    k.brain.update = routUpdate;
  }

  /** A side breaks: every man of it runs for his end of the field. */
  rout(team) {
    const g = this.game;
    this.phase = 'rout';
    this.broken = team;
    this.t = 0;
    this.morale[team] = 0;
    for (const k of g.npcs) {
      if (k.team !== team || k.human || k.dead || k.counted || k.disposed || !k.brain || k.nemesis || k.isStructure) continue;
      this.sendOff(k, team);
      k.brain.fearT = 99;
    }
    g.callout(team === 1 ? 'DER FEIND FLIEHT!' : 'DEINE LINIE BRICHT!', null, 'crit');
    g.audio.taiko(1);
    this.tally();
    if (team === 0) this.finish('lost');
  }

  /** The beaten leave the field; when the last of them is gone, it is won. */
  chase() {
    const g = this.game;
    let left = 0, gone = null;
    for (const k of g.npcs) {
      if (!k.bRout || k.disposed || k.dead || k.counted) continue;
      k.routT += 0.25;
      const p = k.getPos(_me), far = Math.hypot(p.x - k.routTo.x, p.z - k.routTo.z);
      if ((k.state === 'active' && far < 1.7 && k.routT > 2) || k.routT > ROUT_MAX) (gone ||= []).push(k); else left++;
    }
    if (gone) for (const k of gone) { g.effects.dust(k.getPos(_me), 10, 1.2); g.removeNpc(k); this.fled++; }
    if (this.phase === 'rout' && this.broken === 1 && !left && this.strength[1] <= 0) this.finish('won');
  }

  /** Decided. */
  finish(outcome) {
    if (this.outcome) return;
    const g = this.game;
    this.outcome = outcome;
    this.t = 0;
    if (outcome === 'won') {
      this.phase = 'won';
      this.honor = this.ladder ? 30 + 20 * this.number : 0;
      if (this.honor) g.progress.earn(this.honor);
      g.callout('SIEG!', null, 'crit');
      g.audio.sting?.('wave');
      this.say('Sieg', this.honor);
    } else {
      this.phase = 'lost';
      this.lostT = 0;
      if (this.ladder && !g.runOver) g.endRun();
      this.say('Niederlage');
    }
    const fn = this.onEnd;
    this.onEnd = null;
    fn?.(outcome, { number: this.number, strength: [this.strength[0], this.strength[1]], fled: this.fled });
  }

  // ------------------------------------------------------------------ what is shown
  draw() {
    const el = this.el;
    if (!el) return;
    const m0 = Math.round(this.morale[0] * 20) * 5, m1 = Math.round(this.morale[1] * 20) * 5;
    const text = `${this.number}|${this.strength[0]}|${this.strength[1]}|${m0}|${m1}|${this.order}`;
    if (text === this.hudText) return;
    this.hudText = text;
    el.name.textContent = `Schlacht ${this.number}`;
    el.n[0].textContent = String(this.strength[0]); el.n[1].textContent = String(this.strength[1]);
    el.bar[0].style.width = m0 + '%'; el.bar[1].style.width = m1 + '%';
    el.box[0].classList.toggle('low', m0 < WAVER * 100); el.box[1].classList.toggle('low', m1 < WAVER * 100);
    el.order.textContent = 'Befehl: ' + ORDER_NAME[this.order];
  }

  say(text, honor = 0) {
    const el = this.el, key = text + '|' + honor;
    if (!el || key === this.resText) return;
    this.resText = key;
    el.res.textContent = text ? text + (honor > 0 ? ` · +${honor} Ehre` : '') : '';
    el.res.classList.toggle('show', !!text);
  }
}

const SIDE_LOOK = [['#1c2c4a', '#e8e0cc'], ['#8a1418', '#e8e0cc']];
const POLE = new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.8 });

/** A standard: a pole with a long cloth in the side's colour. Carried on the commander's back, and planted behind the line. */
function makeStandard([color, crest]) {
  const g = new THREE.Group();
  const shared = (geo) => { geo.userData.shared = true; return geo; };
  const pole = new THREE.Mesh(shared(new THREE.CylinderGeometry(0.013, 0.017, 2.5, 6)), POLE);
  pole.position.set(0, 1.4, 0.17);
  const arm = new THREE.Mesh(shared(new THREE.CylinderGeometry(0.009, 0.009, 0.5, 5)), POLE);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(0.24, 2.56, 0.17);
  const cloth = shared(new THREE.PlaneGeometry(0.44, 1.5, 3, 10));
  const cp = cloth.attributes.position;
  for (let i = 0; i < cp.count; i++) { const x = cp.getX(i) + 0.22, y = cp.getY(i); cp.setZ(i, Math.sin(y * 3.1 + x * 4) * 0.03 * (0.3 + x * 2.4) + Math.sin(y * 6.3) * 0.008); }
  cloth.computeVertexNormals();
  const flag = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({ map: makeBannerTexture(color, crest), side: THREE.DoubleSide, roughness: 0.95 }));
  flag.position.set(0.24, 1.8, 0.17);
  flag.castShadow = true;
  g.add(pole, arm, flag);
  return g;
}
