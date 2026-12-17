// Koop: a second human fights at the player's side (team 0) in survival, defense, chaos and skirmish, and in
// any mode of a feature whose definition says `coop: true`. Not in the daily run (it must be the same for
// everyone), the duel, training, the tutorial; the two-player duel (versus) stays what it is.
//
//   joining   any button of a gamepad, or + (the key left of Enter; numpad +) for the arrow-key set
//   leaving   hold Start / + for a second, or the gamepad goes away
//   gamepad   stick move · A jump · B step (hold: run) · X / RB cut · LB guard · Y kick · LT iai · RT kunai
//             L3 slide · R3 next target · D-pad: up stance, down grab, left / right weapon
//             Back / Select: bandage — held next to the fallen partner: help him up
//   keys      arrows move · , cut · . guard · - step · Enter jump · # kick · Ä next target · Ö bandage / help up
//             (numpad: 1 cut, 2 guard, 3 step, 0 jump, 5 kick, 7 stance, 9 grab, 4 / 6 weapon, 8 target, − bandage)
//   player 1  holds E next to a fallen player 2 to help him up
//
// Rules: opponents go for both. A run only ends when both are down. Whoever is down (dead or unable to stand:
// the game's own notion of "the player is down") is helped up by the other standing next to him and holding the
// key for REVIVE_T seconds, rises by himself when a wave is over, and comes back after LOST_T seconds when he
// lies where nobody can reach him (the abyss). He returns weakened (blood at REVIVE_BLOOD). While both stand,
// one more opponent may attack at a time (the `tokens` hook). Player 2 shares what player 1 picks between the
// waves as far as it is a property of the fighter: sharper blade, posture, speed, armour, room for bandages.
//
// One camera, player 1's: it draws back and rises just far enough to keep both in the picture, up to CAM_MAX;
// a player 2 who stays out of it for AWAY_T seconds is fetched back to player 1's side.
//
// For other features: game.coop.active, game.coop.p2 (the fighter or null), game.coop.humans (the humans still
// standing; the same array every time, only changed when someone goes down or comes back).
import * as THREE from 'three';
import { clamp, dampFactor, rand, snapPrev } from './physics.js';
import { PlayerController } from './player.js';
import { SKINS } from './roster.js';
import { WEAPONS, WEAPON_ORDER, buildWeaponModel } from './weapons.js';
import { buildParts } from './figure.js';
import { ARENA_R } from './arena.js';
import { STAND_H } from './samurai.js';

const MODES = new Set(['survival', 'defense', 'chaos', 'skirmish']);
const REVIVE_T = 2.5;           // seconds of holding the key next to the fallen
const REVIVE_R = 2.1;           // how close
const REVIVE_BLOOD = 0.7;       // what he comes back with
const LOST_T = 8;               // out of reach: back by himself after this long
const LEAVE_T = 1;              // holding the join button this long is leaving
const CAM_BASE = 3.9, CAM_MAX = 9.5;      // how far behind its fighter the camera sits (alone / at most)
const CAM_FAR = CAM_MAX + 3;              // ... and from where on the other one counts as out of the picture
const CAM_LIFT = 0.1;                     // how much it rises per metre it draws back
const TAN_V = Math.tan(31 * Math.PI / 180);      // half the picture's height at one metre (the game's 62° lens)
const AWAY_T = 3;               // out of the picture this long: fetched back
const LOCK_IN = 6.5, LOCK_OUT = 9;        // the aim takes an opponent this close by itself, and lets go beyond
const WALL_LIMIT = ARENA_R + 0.9;
const RING_C = 2 * Math.PI * 15;
// around a fighter, seen from the camera: right, left, behind to either side, behind, in front
const SIDES = [-Math.PI / 2, Math.PI / 2, -Math.PI * 0.75, Math.PI * 0.75, Math.PI, -Math.PI / 4, Math.PI / 4, 0];

// gamepad button → what it means (the codes PlayerController reads, plus LMB / RMB and our own Target, Aid, Join)
const PAD = [[0, 'Space'], [1, 'ShiftLeft'], [2, 'LMB'], [5, 'LMB'], [4, 'RMB'], [3, 'KeyF'], [6, 'KeyB'], [7, 'KeyQ'], [10, 'KeyX'],
  [12, 'KeyL'], [13, 'KeyG'], [14, 'WeaponPrev'], [15, 'WeaponNext'], [11, 'Target'], [8, 'Aid'], [9, 'Join']];
const KEYS = [['ArrowUp', 'KeyW'], ['ArrowDown', 'KeyS'], ['ArrowLeft', 'KeyA'], ['ArrowRight', 'KeyD'],
  ['Enter', 'Space'], ['Numpad0', 'Space'], ['Minus', 'ShiftLeft'], ['Slash', 'ShiftLeft'], ['Numpad3', 'ShiftLeft'],
  ['Comma', 'LMB'], ['Numpad1', 'LMB'], ['Period', 'RMB'], ['Numpad2', 'RMB'], ['Backslash', 'KeyF'], ['Numpad5', 'KeyF'],
  ['Numpad7', 'KeyL'], ['Numpad9', 'KeyG'], ['Numpad4', 'WeaponPrev'], ['Numpad6', 'WeaponNext'],
  ['Quote', 'Target'], ['Numpad8', 'Target'], ['Semicolon', 'Aid'], ['NumpadSubtract', 'Aid'], ['BracketRight', 'Join'], ['NumpadAdd', 'Join']];

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _look = new THREE.Vector3();

/** Down the way the game means it for the player: dead, or on the ground and unable to get up. */
const isDown = (k) => k.dead || (k.state === 'ragdoll' && !k.inj.canStand);

/**
 * Player 2's hands: a gamepad, the right-hand side of the keyboard, or both — presented the way `Input` is, so the
 * same controller class steers a fighter with it. Nothing is made per frame: two sets take turns, one frame
 * object is handed out again and again. What was pressed stays pressed until `flush()` (a press during a
 * hit-stop is not lost). `sim` is a third source: codes held by a test (or anything else that wants to steer).
 */
export class CoopInput {
  constructor(keyboard) {
    this.kb = keyboard;
    this.keys = new Set();
    this.spare = new Set();
    this.sim = new Set();
    this.lmb = false; this.rmb = false;
    this.locked = true;
    this.connected = false;        // a gamepad is there
    this.padHeld = false;          // ... and one of its buttons is down
    this.padPressed = false;       // ... and went down since the last flush
    this.padSeen = false;
    this.scan = 0;
    this.polled = false;
    this.frame = { dx: 0, dy: 0, wheel: 0, pressed: new Set(), lmbPressed: false, rmbPressed: false, mmbPressed: false };
    addEventListener('gamepadconnected', () => { this.padSeen = true; });
  }

  down(code) { return this.keys.has(code); }

  /** The first gamepad that is connected. (Browsers only show one after a button on it was pressed; until then nothing is asked for.) */
  pad() {
    if (!this.padSeen) {
      if (--this.scan > 0) return null;
      this.scan = 90;                // (an event can be missed: look again about once a second)
    }
    const pads = navigator.getGamepads ? navigator.getGamepads() : null;
    if (pads) for (let i = 0; i < pads.length; i++) { const p = pads[i]; if (p && p.connected) { this.padSeen = true; return p; } }
    this.padSeen = false;
    return null;
  }

  /** Read the devices (once a frame). */
  poll() {
    if (this.polled) return;
    this.polled = true;
    const now = this.spare, f = this.frame;
    now.clear();
    const pad = this.pad();
    let any = false;
    if (pad) {
      const x = pad.axes[0] || 0, y = pad.axes[1] || 0;
      if (y < -0.35) now.add('KeyW');
      if (y > 0.35) now.add('KeyS');
      if (x < -0.35) now.add('KeyA');
      if (x > 0.35) now.add('KeyD');
      const bs = pad.buttons;
      for (let i = 0; i < bs.length; i++) { const b = bs[i]; if (b && (b.pressed || b.value > 0.5)) { any = true; break; } }
      if (any) for (let i = 0; i < PAD.length; i++) { const b = bs[PAD[i][0]]; if (b && (b.pressed || b.value > 0.5)) now.add(PAD[i][1]); }
    }
    this.connected = !!pad;
    if (any && !this.padHeld) this.padPressed = true;
    this.padHeld = any;
    const kb = this.kb.keys;
    if (kb.size) for (let i = 0; i < KEYS.length; i++) if (kb.has(KEYS[i][0])) now.add(KEYS[i][1]);
    if (this.sim.size) for (const c of this.sim) now.add(c);
    const old = this.keys;
    if (now.size) for (const c of now) if (!old.has(c)) f.pressed.add(c);
    const lmb = now.has('LMB'), rmb = now.has('RMB');
    if (lmb && !this.lmb) f.lmbPressed = true;
    if (rmb && !this.rmb) f.rmbPressed = true;
    this.lmb = lmb; this.rmb = rmb;
    this.spare = old; this.keys = now;
  }

  /** What was pressed has been dealt with. */
  flush() {
    const f = this.frame;
    if (f.pressed.size) f.pressed.clear();
    f.lmbPressed = f.rmbPressed = false;
    this.padPressed = false;
  }
}

export class Coop {
  constructor(game) {
    this.key = 'coop';
    this.game = game;
    this.input = new CoopInput(game.input);
    this.joined = false;           // a second player is with us (also while a mode is on that he cannot play in)
    this.via = null;               // 'pad' | 'keys': what he joined with
    this.p2 = null;                // his fighter, while there is one
    this.ctl2 = null;
    this.weapon2 = 'katana';
    this.humans = [game.player];
    this.mask = 1;
    this.down1 = false; this.down2 = false;
    this.both = false;             // both standing
    this.reviveT = 0; this.lostT = 0; this.bothT = 0;
    this.helper = null; this.fallen = null;
    this.holdT = 0; this.armed = false;
    this.dist = CAM_BASE; this.need = CAM_BASE; this.awayT = 0;
    this.anchor = null; this.swapT = 0;
    this.scanT = 0; this.pinT = 0; this.unarmedT = 0;
    this.rest = false; this.lastWave = 0; this.picks = 0;
    this.inTok = false;
    this.drove = false;
    this.hudT = 0;
    this.shown = ''; this.txt = { st: '', tl: '', bar: -1, ring: '', off: -1, x: -1, y: -1, broken: false, ringOn: false };
  }

  /** Player 2's fighter is in the yard. */
  get active() { return !!this.p2 && !this.p2.disposed; }

  /** May two play what is being played? (Not on a touch screen: there is no room for a second pair of hands.) */
  eligible() {
    const g = this.game;
    return (MODES.has(g.mode) || g.modes[g.mode]?.coop === true) && !g.touch?.active;
  }

  // ------------------------------------------------------------------ hooks: once
  ui() {
    const hud = document.getElementById('hud');
    const el = this.el = document.createElement('div');
    el.id = 'coop';
    el.innerHTML = '<div class="hint">Gamepad: Taste drücken – Spieler 2 tritt bei</div>'
      + '<div class="panel"><div class="nm">Spieler 2</div><div class="st">Unverletzt</div><div class="track"><i></i></div><div class="tl">Verbände 3</div></div>';
    hud.appendChild(el);
    this.elSt = el.querySelector('.st'); this.elTl = el.querySelector('.tl'); this.elBar = el.querySelector('i'); this.elTrack = el.querySelector('.track');
    const ring = this.ring = document.createElement('div');
    ring.id = 'coop-ring';
    ring.innerHTML = '<svg viewBox="0 0 36 36"><circle class="bg" cx="18" cy="18" r="15"/><circle class="fg" cx="18" cy="18" r="15"/></svg><span></span>';
    hud.appendChild(ring);
    this.ringFg = ring.querySelector('.fg'); this.ringTxt = ring.querySelector('span');
    this.ringFg.style.strokeDasharray = RING_C.toFixed(1);
    // the main menu says that it can be done, and how
    const note = document.createElement('p');
    note.id = 'coop-note';
    note.className = 'hint';
    note.innerHTML = '<span class="yes">Zu zweit: In Überleben, Verteidigung, Chaos und Gefecht tritt Spieler 2 jederzeit bei – mit einer Taste am Gamepad oder <b>+</b> für die Pfeiltasten.</span>'
      + '<span class="no">Zu zweit spielen braucht Tastatur oder Gamepad – am Telefon geht es nicht.</span>';
    const at = document.querySelector('#overlay .card .hint');
    if (at) at.after(note); else document.querySelector('#overlay .card')?.appendChild(note);
    // ... and the settings list what player 2's hands do
    const help = document.createElement('div');
    help.id = 'coop-help';
    help.innerHTML = '<h2>Zu zweit</h2>'
      + '<p class="hint">Spieler 2 tritt in Überleben, Verteidigung, Chaos und Gefecht bei: irgendeine Taste am Gamepad oder + (Pfeiltasten). Gehen: Start oder + eine Sekunde halten.</p>'
      + '<p class="hint">Gamepad: Stick laufen · A Sprung · B Schritt, gehalten Sprint · X / RB Hieb · LB Deckung · Y Tritt · LT Iai · RT Kunai · R3 nächstes Ziel · Steuerkreuz: Haltung, Griff, Waffe · Select Verband</p>'
      + '<p class="hint">Tasten: Pfeile laufen · , Hieb · . Deckung · - Schritt · Enter Sprung · # Tritt · Ä nächstes Ziel · Ö Verband</p>'
      + '<p class="hint">Wer am Boden liegt, dem hilft der andere auf: danebenstellen und E halten (Spieler 2: Select / Ö). Der Lauf endet erst, wenn beide liegen.</p>';
    const card = this.game.menu?.el?.querySelector('.card'), before = card && [...card.querySelectorAll('h2')].find((h) => h.textContent.startsWith('Dōjō'));
    if (before) card.insertBefore(help, before); else card?.appendChild(help);
  }

  /** Player 2 wears one of two outfits (whichever player 1 does not), with any weapon: all of it seen once before the first fight. */
  prewarm(group) {
    for (const key of ['samurai', 'ronin']) { const { parts } = buildParts(SKINS[key]); for (const n in parts) group.add(parts[n]); }
    for (const key of WEAPON_ORDER) group.add(buildWeaponModel(WEAPONS[key]));
  }

  // ------------------------------------------------------------------ coming and going
  join(via) {
    if (this.joined) return;
    const g = this.game;
    this.joined = true;
    this.via = via;
    this.armed = false; this.holdT = 0;
    g.callout('SPIELER 2 TRITT BEI', null, 'parry');
    g.audio.taiko?.(0.6);
    if (this.eligible()) this.spawn();
  }

  leave() {
    if (!this.joined) return;
    this.joined = false;
    this.via = null;
    this.remove();
    this.game.callout('SPIELER 2 GEHT', null, 'small');
  }

  /** A free place next to a fighter. */
  spot(out, k) {
    const g = this.game, p = k.getPos(_d), yaw = g.ctl.yaw;
    for (let i = 0; i < SIDES.length; i++) {
      const a = yaw + SIDES[i], x = p.x - Math.sin(a) * 1.5, z = p.z - Math.cos(a) * 1.5;
      if (Math.hypot(x, z) < 11.5 && g.spotFree(x, z) && g.arena.solidAt(x, z)) return out.set(x, 0, z);
    }
    const r = Math.hypot(p.x, p.z), s = r > 11.5 ? 11.5 / r : 1;
    return out.set(p.x * s, 0, p.z * s);
  }

  /** Put player 2's fighter into the yard, next to player 1. */
  spawn() {
    const g = this.game, P = g.player;
    if (this.active) return this.p2;
    const skin = this.skin2 = SKINS[g.skin === 'samurai' ? 'ronin' : 'samurai'];
    const k = new g.SamuraiClass(g, {
      team: 0, human: true, name: 'Spieler 2', style: skin, position: this.spot(new THREE.Vector3(), P), yaw: g.ctl.faceYaw,
      weapon: this.weapon2, armor: skin.prot, speedMul: skin.speed, posture: 1.25,
    });
    k.dodge = g.dodgeFor(skin);
    k.crawlStep = noCrawl;                 // (down, he lies where he fell, as player 1 does: the partner has to find him)
    const ctl = this.ctl2 = new PlayerController(g, k, this.input);
    ctl.fixedYaw = true;                   // the camera is player 1's: he steers by it, but does not turn it
    ctl.yaw = g.ctl.yaw; ctl.faceYaw = g.ctl.faceYaw; ctl.pitch = -0.12;
    k.ctl = ctl;
    // what the rest of the game expects of a mind
    k.brain = {
      runner: ctl.runner, tele: null, target: null, aggr: 1, blockSkill: 0, cooldown: 0, fearT: 0, recoilT: 0, comboLeft: 0, blockT: 0, fooledT: 0,
      attacking: false,                    // (he does not use up one of the turns the allies take at attacking)
      update: (dt) => this.drive(dt),
      onParried: () => { ctl.runner.cancel(); ctl.buffer = 0; },
      onHit: (sev) => { if (sev > 0.2 && ctl.runner.phase === 'wind') ctl.runner.cancel(); },
    };
    g.npcs.push(k);
    this.p2 = k;
    this.reviveT = this.lostT = this.bothT = this.awayT = 0;
    this.scanT = 0; this.pinT = 0; this.unarmedT = 0;
    this.picks = g.perks.picked.length;
    this.share();
    g.effects.dust(k.getPos(_a), 12);
    return k;
  }

  /** Take player 2's fighter out again, and everything that hangs on him. */
  remove() {
    const g = this.game, k = this.p2;
    this.p2 = null; this.ctl2 = null;
    this.reviveT = this.lostT = this.bothT = this.awayT = 0;
    this.helper = this.fallen = null;
    if (!k || k.disposed) return;
    if (k.holding) { k.holding.heldBy = null; k.holding = null; }
    if (k.bound && g.bind.active && g.bind.other(k)) g.bind.end(null);
    g.removeNpc(k);
  }

  // ------------------------------------------------------------------ hooks: the yard
  /** The yard was emptied (player 2's fighter with it): if he is still with us and may play this, he stands there again. */
  reset() {
    const k = this.p2;
    this.p2 = null; this.ctl2 = null;
    if (k && !k.disposed) this.game.removeNpc(k);
    this.reviveT = this.lostT = this.bothT = this.awayT = 0;
    this.helper = this.fallen = null;
    this.down1 = this.down2 = false;
    this.lastWave = 0;
    this.rest = true;                       // (a mode that opens with a pause between waves: that is not a wave that ended)
    if (this.joined && this.eligible()) this.spawn();
    this.people();
  }

  /** The player's base values were rebuilt: player 2's follow. */
  base() { if (this.active) this.share(); }

  /** What player 1 has picked between the waves, as far as it is a property of the fighter, is player 2's too. */
  share() {
    const g = this.game, P = g.player, q = this.p2, c = this.ctl2, s1 = SKINS[g.skin] || SKINS.ronin, s2 = this.skin2;
    if (!q || !c) return;
    q.postureMax = P.postureMax;
    q.regenMul = P.regenMul;
    q.speedMul = s2.speed * (P.speedMul / (s1.speed || 1));
    q.inj.armor = clamp(s2.prot + (P.inj.armor - s1.prot), 0, 0.9);
    const more = g.ctl.maxHeals - c.maxHeals;
    c.maxHeals = g.ctl.maxHeals;
    c.heals = clamp(c.heals + Math.max(0, more), 0, c.maxHeals);
  }

  /** While both stand, one more opponent may attack at a time. */
  tokens(team) {
    if (team !== 1 || !this.both || this.inTok) return undefined;
    this.inTok = true;
    const n = this.game.maxTokens(1);       // (what it would be without us; we do not answer while asked this way)
    this.inTok = false;
    return n + 1;
  }

  /** Player 2 is cut as player 1 is (opponents' blows are softened the same way), and cuts as he does. */
  damage(raw, k, attacker, zone, kind) {
    const q = this.p2, g = this.game;
    if (!q) return raw;
    if (k === q) { if (attacker && attacker.team === 1) raw *= (g.mode === 'chaos' ? 0.5 : 0.7) * g.diff.dmg; }
    else if (attacker === q) { raw *= g.perk.dmg; if (!k.isPlayer && !k.human && kind === 'cut') raw *= 0.85; }
    return raw;
  }

  /** Player 1 is down: does someone carry the fight on? (Then the run does not end and nothing restarts.) */
  stands() { return this.active && !isDown(this.p2); }

  // ------------------------------------------------------------------ player 2's turn (called as his fighter's mind)
  drive(dt) {
    const g = this.game, k = this.p2, ctl = this.ctl2, inp = this.input;
    if (!k || !ctl) return;
    inp.poll();
    this.drove = true;
    const f = inp.frame;
    if (k.state !== 'active') { ctl.lookOnly(f); ctl.lock = null; k.atk = null; return; }
    if (!k.weapon) k.setWeapon(this.weapon2);          // (player 1 took what he dropped when he died: he has his own kind again)
    if (f.pressed.has('WeaponPrev')) this.arm(-1);
    if (f.pressed.has('WeaponNext')) this.arm(1);
    ctl.yaw = g.ctl.yaw;
    this.aim(dt, f);
    ctl.update(dt, f);
    if (k.brokenT > 1.1) k.brokenT = 1.1;       // a human's guard is broken as briefly as player 1's
    // the man in hand does not stay there for ever
    if (k.holding) { k.heldT -= dt; if (k.heldT <= 0 || k.holding.state !== 'active') g.throwHeld(k, 0.35); }
    // his own weapon at his feet: he takes it up again without being asked (there is no key left for it)
    if (!k.weapon.attached) { this.unarmedT += dt; if (this.unarmedT > 0.8 && k.tryRegrab(1.5)) this.unarmedT = 0; } else this.unarmedT = 0;
  }

  arm(step) {
    const k = this.p2, i = (WEAPON_ORDER.indexOf(k.weapon.def.key) + step + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    this.weapon2 = WEAPON_ORDER[i];
    k.setWeapon(this.weapon2);
    this.ctl2.runner.cancel();
    this.game.audio.clank?.(0.3, 1.2);
  }

  /**
   * Player 2 has no mouse to look with: the aim finds the nearest opponent by itself once one is close, keeps to him,
   * and lets go when he runs (so that he can turn away). R3 / Ä takes the next one and keeps to that one for a while.
   */
  aim(dt, f) {
    const g = this.game, k = this.p2, ctl = this.ctl2;
    this.pinT -= dt;
    if (f.pressed.has('Target')) {
      const n = this.nearest(k, 14, ctl.lock);
      if (n) { ctl.lock = n; this.pinT = 6; g.audio.tick?.(); }
    }
    if (k.sprinting) { ctl.lock = null; this.scanT = 0.3; this.pinT = 0; return; }
    this.scanT -= dt;
    if (this.scanT > 0) return;
    this.scanT = 0.2;
    const lock = ctl.lock, me = k.getPos(_a);
    if (lock && ctl.valid(lock)) {
      const p = lock.getPos(_b), d = Math.hypot(p.x - me.x, p.z - me.z);
      if (this.pinT > 0 && d < 14) return;
      if (d > LOCK_OUT) { ctl.lock = null; return; }
      const n = this.nearest(k, d * 0.6, lock);          // someone much closer has come up: him first
      if (n) ctl.lock = n;
    } else ctl.lock = this.nearest(k, LOCK_IN, null);
  }

  /** The opponent on his feet closest to a fighter (not `except`), within `max`. */
  nearest(k, max, except) {
    const me = k.getPos(_c);
    let best = null, bd = max;
    const list = this.game.fighters;
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (f.team === k.team || f === except || f.disposed || f.dead || f.state !== 'active') continue;
      const p = f.getPos(_b), d = Math.hypot(p.x - me.x, p.z - me.z);
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  /** Player 2 dresses his wounds (player 1 does it with C). */
  heal() {
    const g = this.game, k = this.p2, c = this.ctl2;
    if (!k || k.state !== 'active' || k.dead) return;
    if (!k.inj.status().length) return;
    if (c.heals <= 0) { g.callout('Keine Verbände mehr', null, 'small'); return; }
    c.heals--;
    k.inj.treat();
    k.clearWounds();
    g.callout('WUNDEN VERSORGT', k.getHeadPos(_a), 'parry');
  }

  /** Back on his feet where he lay (or next to the helper when he lies out of reach), weakened, with a breath of peace. */
  revive(k, helper) {
    const g = this.game, own = k === g.player, ctl = own ? g.ctl : this.ctl2;
    if (!ctl || k.disposed) return;
    const at = k.getPos(_a);
    if (k.fell || at.y < -1.2 || !g.arena.solidAt(at.x, at.z)) this.spot(at, helper && !helper.disposed ? helper : g.player);
    const r = Math.hypot(at.x, at.z);
    if (r > 11.5) { at.x *= 11.5 / r; at.z *= 11.5 / r; }
    const heals = ctl.heals, smokes = ctl.smokes, stance = ctl.stance;
    if (!k.weapon) k.setWeapon(own ? 'katana' : this.weapon2);
    k.resetTo(at.setY(0), own ? ctl.faceYaw : g.ctl.faceYaw);
    k.poolN = 0;
    k.iframeT = 2;
    k.inj.blood = REVIVE_BLOOD;
    ctl.reset();
    ctl.heals = heals; ctl.smokes = smokes; ctl.stance = stance;        // (bandages used stay used)
    if (own) g.playerDownT = 0;
    this.reviveT = 0; this.lostT = 0;
    g.effects.dust(k.getPos(_b), 12);
    g.callout('WIEDER AUF DEN BEINEN', k.getHeadPos(_b), 'parry');
    g.audio.taiko?.(0.5);
  }

  /** Fetch player 2 back to player 1's side (he was out of the picture too long). */
  fetch() {
    const g = this.game, q = this.p2, P = g.player, b = q.core;
    g.effects.dust(q.getPos(_a), 14);
    const at = this.spot(_a, P);
    b.position.set(at.x, Math.max(STAND_H, P.state === 'active' ? P.core.position.y : STAND_H), at.z);
    b.velocity.set(0, 0, 0);
    snapPrev(b);
    q.dashT = 0; q.pivot = null;
    if (q.weapon?.attached) { q.prevTargetPos = null; q.computeWeaponTarget(0); q.weapon.teleport(q.weaponTarget.pos, q.weaponTarget.quat); }
    g.effects.dust(at.setY(STAND_H), 14);
    g.callout('ZURÜCK ZUM PARTNER', null, 'small');
  }

  /** Who of the humans still stands: the same array, changed only when that changes. */
  people() {
    const g = this.game, q = this.active ? this.p2 : null;
    const mask = (isDown(g.player) ? 0 : 1) | (q && !isDown(q) ? 2 : 0);
    this.both = mask === 3;
    if (mask === this.mask && (!(mask & 2) || this.humans[this.humans.length - 1] === q)) return;
    this.mask = mask;
    const h = this.humans;
    h.length = 0;
    if (mask & 1) h.push(g.player);
    if (mask & 2) h.push(q);
  }

  // ------------------------------------------------------------------ every frame
  update(dt, liveDt) {
    const g = this.game, inp = this.input, P = g.player;
    const live = liveDt > 0, can = this.eligible();
    if (live && (can || this.joined)) {
      inp.poll();
      if (!this.joined) {
        if (can && (inp.padPressed || inp.frame.pressed.has('Join'))) this.join(inp.padPressed ? 'pad' : 'keys');
      } else {
        // leaving: the join button held (after it was let go once), or the gamepad he came with is gone
        const held = inp.keys.has('Join');
        if (!held) { this.armed = true; this.holdT = 0; } else if (this.armed) this.holdT += liveDt;
        if (this.holdT >= LEAVE_T || (this.via === 'pad' && !inp.connected)) this.leave();
      }
    }
    if (this.p2 && (this.p2.disposed || !can || !this.joined)) this.remove();      // (someone else took him out of the yard, or the mode is not for two)
    else if (!this.p2 && this.joined && can && live) this.spawn();
    const q = this.p2;
    if (q) this.together(dt, liveDt, q, P);
    else if (this.txt.ringOn) this.showRing(false);
    this.people();
    this.hud(liveDt, can);
    if (this.drove || !live || !q) inp.flush();
    this.drove = false;
    inp.polled = false;
  }

  /** The two of them: who is down, who helps whom up, what a wave's end brings, who strayed. */
  together(dt, liveDt, q, P) {
    const g = this.game, c = this.ctl2, inp = this.input;
    // (a fallen human is not a corpse to be cleared away with the others)
    if (q.counted) { const i = g.corpses.indexOf(q); if (i >= 0) g.corpses.splice(i, 1); }
    const tag = q.labelEl;
    if (tag && !tag.coop) { tag.coop = true; tag.classList.add('p2'); }
    if (g.perks.picked.length !== this.picks) { this.picks = g.perks.picked.length; this.share(); }

    const d1 = isDown(P), d2 = isDown(q);
    if (d2 && !this.down2 && !d1) g.callout('SPIELER 2 AM BODEN', null, 'crit');
    if (d1 && !this.down1 && !d2) g.callout('SPIELER 1 AM BODEN', null, 'crit');
    this.down1 = d1; this.down2 = d2;

    // a wave is over: whoever lies gets up, and player 2 gets what player 1 gets
    const rest = (g.waves && g.waveCleared) || (g.defense.active && g.defense.phase === 'build');
    const next = g.wave > this.lastWave && this.lastWave > 0;
    if ((rest && !this.rest) || next) {
      if (rest && !this.rest && g.waves) c.heals = Math.min(c.maxHeals, c.heals + 1);
      if (d1 !== d2) this.revive(d1 ? P : q, d1 ? q : P);
    }
    this.rest = rest; this.lastWave = g.wave;

    // both down where no run is scored: player 1 is put back on his feet by the game, player 2 with him
    if (d1 && d2) this.bothT += liveDt;
    else { if (this.bothT > 5 && d2 && !g.isRun) this.revive(q, P); this.bothT = 0; }

    // one down, one standing: help him up
    const one = isDown(P) !== isDown(q);
    const fallen = one ? (isDown(q) ? q : P) : null, helper = one ? (fallen === q ? P : q) : null;
    if (fallen !== this.fallen) { this.reviveT = 0; this.lostT = 0; }
    this.fallen = fallen; this.helper = helper;
    if (fallen) {
      const fp = fallen.getPos(_a), hp = helper.getPos(_b);
      const lost = fallen.fell || fp.y < -1.2 || !g.arena.solidAt(fp.x, fp.z);
      const near = !lost && helper.state === 'active' && Math.hypot(fp.x - hp.x, fp.z - hp.z) < REVIVE_R && Math.abs(fp.y - hp.y) < 2.2;
      const hold = helper === P ? g.input.keys.has('KeyE') : inp.keys.has('Aid');
      if (near && hold) this.reviveT += dt; else this.reviveT = Math.max(0, this.reviveT - dt * 1.5);
      if (lost) this.lostT += dt; else this.lostT = 0;
      if (this.reviveT >= REVIVE_T || this.lostT >= LOST_T) this.revive(fallen, helper);
    }
    if (inp.frame.pressed.has('Aid') && !(fallen && helper === q)) this.heal();
    this.showRing(!!this.fallen, this.fallen, this.helper);

    // out of the picture for too long: back to player 1
    const stray = !d1 && q.state === 'active' && !q.hang && !q.heldBy && !q.bound && !q.holding && this.need >= CAM_FAR;
    this.awayT = stray ? this.awayT + liveDt : 0;
    if (this.awayT > AWAY_T) { this.awayT = 0; this.fetch(); }
  }

  // ------------------------------------------------------------------ what is shown
  hud(liveDt, can) {
    const q = this.p2, t = this.txt;
    const show = q ? 'on' : can && !this.joined && this.input.connected ? 'hint' : '';
    if (show !== this.shown) { this.shown = show; this.el.className = show; }
    if (!q) return;
    const c = this.ctl2;
    const bar = Math.round(clamp(q.posture / q.postureMax, 0, 1) * 50);
    if (bar !== t.bar) { t.bar = bar; this.elBar.style.width = bar * 2 + '%'; }
    const broken = q.brokenT > 0;
    if (broken !== t.broken) { t.broken = broken; this.elTrack.classList.toggle('broken', broken); }
    this.hudT -= liveDt;
    if (this.hudT > 0) return;
    this.hudT = 0.25;                       // (the wound line is put together from a list: four times a second is plenty)
    const lines = q.inj.status();
    const st = isDown(q) && !q.dead ? 'Am Boden' : !lines.length ? 'Unverletzt' : lines.length > 1 ? lines[0] + ' · ' + lines[1] : lines[0];
    if (st !== t.st) { t.st = st; this.elSt.textContent = st; this.elSt.classList.toggle('ok', !lines.length); }
    const tl = `Verbände ${c.heals}` + (q.weapon?.attached ? '' : ' · entwaffnet') + (c.lock ? ' · Ziel erfasst' : '');
    if (tl !== t.tl) { t.tl = tl; this.elTl.textContent = tl; }
  }

  /** The ring over whoever is down: where he lies (at the edge of the picture when he is outside it), and how far the helping has come. */
  showRing(on, fallen, helper) {
    const t = this.txt, ring = this.ring;
    if (on !== t.ringOn) { t.ringOn = on; ring.classList.toggle('show', on); }
    if (!on) return;
    const g = this.game;
    const text = helper === g.player ? 'E halten: aufhelfen' : 'Select / Ö halten: aufhelfen';
    if (text !== t.ring) { t.ring = text; this.ringTxt.textContent = text; }
    const off = Math.round(RING_C * (1 - clamp(this.reviveT / REVIVE_T, 0, 1)));
    if (off !== t.off) { t.off = off; this.ringFg.style.strokeDashoffset = off; }
    const p = fallen.getPos(_c);
    p.y += 0.9;
    p.project(g.camera);
    let nx = p.x, ny = p.y;
    if (p.z > 1) { nx = -nx; ny = -1; }                  // behind the camera: at the bottom edge, on his side
    // (kept clear of the bar at the top and of the panels at the bottom left, whatever the size of the window)
    const top = (g.barH || 100) + 40;
    const x = Math.round(clamp((nx * 0.5 + 0.5) * innerWidth, 100, innerWidth - 100));
    const y = Math.round(clamp((-ny * 0.5 + 0.5) * innerHeight, top, Math.max(top, innerHeight - 275)));
    if (x !== t.x || y !== t.y) { t.x = x; t.y = y; ring.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`; }
  }

  // ------------------------------------------------------------------ the camera
  /** Would a fighter at `op` (reaching `tall` above and below that point) be inside the picture with the camera `D` behind `T`? */
  fits(D, T, dir, right, op, tall) {
    const px = T.x - dir.x * D + right.x * 0.55, pz = T.z - dir.z * D + right.z * 0.55;
    const py = Math.max(0.3, T.y - dir.y * D + 0.4 + (D - CAM_BASE) * CAM_LIFT);
    let ax = T.x + dir.x * 6 + right.x * 0.3 - px, ay = T.y + dir.y * 6 - py, az = T.z + dir.z * 6 + right.z * 0.3 - pz;
    const al = Math.hypot(ax, ay, az) || 1;
    ax /= al; ay /= al; az /= al;
    const tv = TAN_V * 0.84, th = TAN_V * this.game.camera.aspect * 0.8;
    for (let i = 0; i < 2; i++) {
      const rx = op.x - px, ry = op.y + (i ? tall : -tall) - py, rz = op.z - pz;
      const depth = rx * ax + ry * ay + rz * az;
      if (depth < 1.5) return false;
      const lat = rx * right.x + rz * right.z;
      if (Math.abs(lat) > depth * th) return false;
      const v2 = rx * rx + ry * ry + rz * rz - depth * depth - lat * lat;
      if (v2 > depth * depth * tv * tv) return false;
    }
    return true;
  }

  /**
   * Player 1's camera (his mouse turns it, as always), drawn back and up just far enough to keep both in the picture.
   * It follows whoever of the two still stands. Without a player 2 it is the game's own camera again (once it has eased back).
   */
  camera(dt) {
    const g = this.game, P = g.player, q = this.active ? this.p2 : null;
    if (!q && this.dist <= CAM_BASE + 0.02) { this.dist = this.need = CAM_BASE; this.anchor = null; return false; }
    const anchor = q && isDown(P) && !isDown(q) ? q : P, other = q ? (anchor === P ? q : P) : null;
    if (anchor !== this.anchor) { if (this.anchor) this.swapT = 1.2; this.anchor = anchor; }
    this.swapT = Math.max(0, this.swapT - dt);
    const up = anchor.state === 'active';
    const tgt = _a.copy(up ? anchor.parts.torso.position : anchor.parts.pelvis.position);
    tgt.y += up ? 0.42 : 0.6;
    const T = g.camTarget;
    T.lerp(tgt, dampFactor(this.swapT > 0 ? 4 : up ? 14 : 5, dt));
    const yaw = g.ctl.yaw, pitch = g.ctl.pitch, cp = Math.cos(pitch);
    const dir = _b.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    const right = _c.set(Math.cos(yaw), 0, -Math.sin(yaw));
    // how far back the camera has to be for the other one to be inside the picture (with a margin): tried in steps
    // from where it sits alone, then narrowed down — a handful of sums, nothing made
    let need = CAM_BASE;
    if (other) {
      const op = other.getPos(_d), tall = other.state === 'active' ? 0.9 : 0.3;
      if (!this.fits(need, T, dir, right, op, tall)) {
        let lo = need, hi = need;
        do { lo = hi; hi += 0.75; } while (hi < CAM_FAR && !this.fits(hi, T, dir, right, op, tall));
        if (hi >= CAM_FAR) need = CAM_FAR;
        else {
          for (let i = 0; i < 4; i++) { const mid = (lo + hi) / 2; if (this.fits(mid, T, dir, right, op, tall)) hi = mid; else lo = mid; }
          need = hi;
        }
      }
    }
    this.need = need;
    need = Math.min(need, CAM_MAX);
    this.dist += (need - this.dist) * dampFactor(need > this.dist ? 3 : 1.6, dt);
    const cam = g.camera;
    const pos = cam.position.copy(T).addScaledVector(dir, -this.dist).addScaledVector(right, 0.55);
    pos.y = Math.max(0.3, pos.y + 0.4 + (this.dist - CAM_BASE) * CAM_LIFT);
    const r = Math.hypot(pos.x, pos.z);
    if (r > WALL_LIMIT) { pos.x *= WALL_LIMIT / r; pos.z *= WALL_LIMIT / r; }
    const obs = g.arena.obstacles;
    for (let i = 0; i < obs.length; i++) {
      const o = obs[i], dx = pos.x - o[0], dz = pos.z - o[1], d = Math.hypot(dx, dz);
      if (d < o[2] && d > 1e-4 && pos.y < 3.2) { pos.x = o[0] + dx / d * o[2]; pos.z = o[1] + dz / d * o[2]; }
    }
    g.defense.keepCamera(T, pos);
    const look = _look.copy(T).addScaledVector(dir, 6).addScaledVector(right, 0.3);
    if (g.shake > 0) {
      const s = g.shake * g.shake * 0.12;
      pos.x += rand(-s, s); pos.y += rand(-s, s); pos.z += rand(-s, s);
      g.shake = Math.max(0, g.shake - dt * 2.8);
    }
    cam.lookAt(look);
    const dz = P.inj.dizzy;
    if (dz > 0.02) cam.rotateZ(Math.sin(g.time * 1.3) * 0.06 * dz + Math.sin(g.time * 0.7) * 0.04 * dz);
    return true;
  }
}

/** A fallen human does not drag himself away the way the others do. */
function noCrawl() { this.crawling = false; }
