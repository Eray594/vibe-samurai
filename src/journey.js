// Rōnin-Reise: a campaign that ties the game together. A masterless samurai crosses a province place by
// place (journey-map.js draws the road from a seed); what he suffers in one fight he carries into the next.
//
//   The road      10–12 stages in three acts. Between places the road is on show and the next place is chosen
//                 with 1–3 (or a tap). The game stands still meanwhile (a hit-stop held for as long as a panel is up).
//   Places        duel · ambush · skirmish (waves) · shadow (shadow.js) · nemesis (nemesis.js) · daimyō (two phases)
//                 night camp (a stealth feature, if the game has one) · field battle (a battle feature, if it has one)
//                 shrine · smith · dōjō (no fight: a choice)
//   Wounds stay   after a place the player's injuries, blood and a lost arm are kept (`run.inj`) and put back after
//                 every reset of the yard (the `reset` hook runs after the player was restored). See `capture` / `fit`.
//   The save      `vibesamurai.journey`, written only when a place is entered or left; `vibesamurai.best.journey`.
//
// Rules that keep a run from ever being stuck (tested in tests/suites/55-journey.js):
//   - a place is won when no opponent is left standing; the player is then patched up enough to walk on
//     (bleeding stops, blood at least 0.45, the worse leg eased until it carries him)
//   - down (dead, or unable to stand: the game's own notion) ends the run, as in every scored mode
//   - no arm left to hold a weapon for ARMLESS_T seconds ends the run: he bleeds out
//   - what is carried on is always a fighter who can stand and hold a weapon (`fit`): a lost arm stays lost, but
//     never both, and never a leg (those only reach a next place when a second player carried the fight home)
//   - a reset in the middle of a place (Backspace, "restart") begins that place again as it was entered
//
// For other features: game.journey.trip (the run being played; null outside the mode), .road, .phase, .cur (the place
// being played), .start(seed) (a new run from a seed). (`run` itself is the seam's name for the mode's clock.)
import * as THREE from 'three';
import { TYPES } from './roster.js';
import { WEAPONS } from './weapons.js';
import { Injuries, ZONES } from './injury.js';
import { GOALS } from './goals.js';
import { PERKS } from './extras.js';
import { makeRoad, checkRoad, seedText, KINDS, ACTS, ROMAN } from './journey-map.js';

const KEY = 'vibesamurai.journey', BEST = 'vibesamurai.best.journey';
export const JOURNEY_VERSION = 1;
const ARMLESS_T = 5;            // seconds without an arm to hold a weapon before the run is over
const BREATH = 2.4;             // seconds between the last opponent falling and the road
const EXT_IDLE = 20;            // another feature's place: seconds with nobody left to fight and no word from it, then it counts as won
const WEATHER = ['dusk', 'rain', 'night'];
const HONOR_STAGE = 20, HONOR_END = 400;
const PRICE = { heal: 18, smoke: 12, treat: 28, sharp: 22, kunai: 40, temper: 45, offer: 35 };
const SHARP = 1.2, TEMPER = 1.15;
// who stands in the way, act by act
const POOL = [
  ['ashigaru', 'ashigaru', 'ronin'],
  ['ronin', 'ronin', 'samurai', 'ashigaru', 'archer'],
  ['samurai', 'samurai', 'ronin', 'oni', 'archer', 'gunner'],
];
const ELITE = [['samurai'], ['samurai', 'oni'], ['oni', 'samurai']];
const LORDS = ['Kuroda', 'Asakura', 'Matsunaga', 'Uesugi', 'Takeda', 'Ōtomo', 'Shimazu', 'Hōjō'];
const ARM_CUTS = ['uArmR', 'fArmR', 'uArmL', 'fArmL'];

GOALS.push(
  { key: 'journeyAct', name: 'Über die Grenze', desc: 'Erreiche auf der Rōnin-Reise den zweiten Akt', stat: 'journeyAct', need: 2, honor: 60 },
  { key: 'journey', name: 'Herr der Straße', desc: 'Vollende die Rōnin-Reise', stat: 'journey', need: 1, honor: 300 },
);

const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const int = (v, lo, hi) => Number.isFinite(v) && Math.floor(v) === v && v >= lo && v <= hi;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const optBits = (o) => (o.shadow ? 1 : 0) | (o.camp ? 2 : 0) | (o.battle ? 4 : 0) | (o.nemesis ? 8 : 0);
const bitsOpt = (b) => ({ shadow: !!(b & 1), camp: !!(b & 2), battle: !!(b & 4), nemesis: !!(b & 8) });
const mulberry = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const probe = new Injuries(0);

/**
 * Make a kept state of wounds one a run can go on with: { p: [six zones], blood, cut: [arm parts] }.
 * Never lethal, never unable to stand, never without an arm to hold a weapon. Changes it in place.
 */
export function fit(s) {
  const p = s.p;
  for (let i = 0; i < 6; i++) p[i] = clamp(Number.isFinite(p[i]) ? p[i] : 0, 0, 1.3);
  p[0] = Math.min(p[0], 0.9); p[1] = Math.min(p[1], 1.15);
  s.blood = clamp(Number.isFinite(s.blood) ? s.blood : 1, 0.45, 1);
  // one cut per arm at most, and never both arms gone: the left one is the one he keeps
  const cutR = s.cut.find((c) => c.endsWith('ArmR')), cutL = s.cut.find((c) => c.endsWith('ArmL'));
  s.cut = cutR ? [cutR] : cutL ? [cutL] : [];
  p[2] = cutR ? 1.3 : p[2]; p[3] = !cutR && cutL ? 1.3 : p[3];
  if (p[2] >= 1 && p[3] >= 1) { if (s.cut[0] === cutL && !cutR) p[2] = 0.9; else p[3] = 0.9; }
  // legs that carry him: the worse one is eased until he stands
  probe.reset();
  probe.blood = s.blood;
  for (let i = 0; i < 6; i++) probe.parts[ZONES[i]] = p[i];
  for (let n = 0; n < 60 && !probe.canStand; n++) { const z = probe.parts.legR >= probe.parts.legL ? 'legR' : 'legL'; probe.parts[z] = Math.max(0, probe.parts[z] - 0.05); }
  p[4] = probe.parts.legR; p[5] = probe.parts.legL;
  return s;
}

/** A run as read from storage, or null: anything missing, impossible or from another version is not a run. */
export function cleanRun(s) {
  if (!s || typeof s !== 'object' || s.v !== JOURNEY_VERSION) return null;
  if (!int(s.seed, 0, 0xffffffff) || !int(s.opt, 0, 15) || !int(s.mon, 0, 99999) || !int(s.kills, 0, 1e6)) return null;
  if (!(s.time >= 0 && s.time < 1e7) || !int(s.heals, 0, 9) || !int(s.smokes, 0, 2)) return null;
  const road = makeRoad(s.seed, bitsOpt(s.opt)), N = road.nodes.length;
  if (!int(s.at, -1, N - 1) || !int(s.node, -1, N - 1) || !Array.isArray(s.path) || s.path.length > N) return null;
  // the way so far must be a way: from the first row, step by step, ending where he stands; the place begun is one of the ways on
  for (let i = 0; i < s.path.length; i++) {
    const id = s.path[i];
    if (!int(id, 0, N - 1)) return null;
    if (i === 0 ? road.nodes[id].row !== 0 : !road.nodes[s.path[i - 1]].next.includes(id)) return null;
  }
  if ((s.path.length ? s.path[s.path.length - 1] : -1) !== s.at) return null;
  if (s.at >= 0 && !road.nodes[s.at].next.length) return null;                      // (beyond the daimyō there is nothing to resume)
  if (s.node >= 0 && !(s.at < 0 ? road.nodes[s.node].row === 0 : road.nodes[s.at].next.includes(s.node))) return null;
  const j = s.inj;
  if (!j || typeof j !== 'object' || !Array.isArray(j.p) || j.p.length !== 6 || !j.p.every((v) => Number.isFinite(v) && v >= 0 && v <= 1.3)) return null;
  if (!(j.blood > 0.15 && j.blood <= 1) || !Array.isArray(j.cut) || j.cut.length > 1 || !j.cut.every((c) => ARM_CUTS.includes(c))) return null;
  if (j.p[0] >= 1 || j.p[1] >= 1.25) return null;                                    // (a dead man)
  if (!Array.isArray(s.perks) || s.perks.length > 60 || !s.perks.every((n) => PERKS.some((p) => p.name === n))) return null;
  const w = WEAPONS[s.weapon];
  return {
    v: JOURNEY_VERSION, seed: s.seed, opt: s.opt, at: s.at, node: s.node, path: s.path.slice(), mon: s.mon, kills: s.kills, time: s.time,
    heals: s.heals, smokes: s.smokes, perks: s.perks.slice(), weapon: w && !w.thrown ? s.weapon : 'katana',
    school: typeof s.school === 'string' && s.school.length < 20 ? s.school : null,
    sharp: s.sharp ? 1 : 0, kunai: s.kunai ? 1 : 0, temper: s.temper ? 1 : 0,
    inj: fit({ p: j.p.slice(), blood: j.blood, cut: j.cut.slice() }), over: false, done: false,
  };
}

export class Journey {
  constructor(game) {
    this.game = game;
    this.key = 'journey';
    this.modes = {
      journey: {
        name: 'Rōnin-Reise', call: 'RŌNIN-REISE', run: true, nemesis: 'manual', coop: true,
        card: { glyph: '旅', title: 'Rōnin-Reise', text: 'Zieh als herrenloser Samurai durch die Provinz, Ort für Ort, bis vor den Daimyō. Wunden bleiben.', before: 'survival' },
      },
    };
    this.trip = null;           // the run being played (see `fresh` for its fields)
    this.road = null;
    this.phase = 'off';         // off | road | visit | perk | fight | ext | breath | end
    this.cur = null;            // the place being played
    this.panel = null;          // which panel is up: 'road' | 'visit' | 'end' | null
    this.opts = [];             // what 1–9 choose right now
    this.hold = false;          // a resumed run: the road is shown once more before the place begun is entered
    this.loot = 0;              // Mon taken in this place (the run's once the place is won)
    this.wavesLeft = 0; this.waveT = 0; this.waveN = 0; this.waveI = 0;
    this.boss = null; this.bossPhase = 0; this.guards = [];
    this.ext = null;            // a place played by another feature: { f, done, won, ghost, stale }
    this.extDone = false; this.paid = true; this.ghost = false;
    this.draw = null;           // the opponent a duel opens against, once the game runs
    this.t = 0; this.armT = 0; this.sureT = 0;
    this.endShown = false; this.endLine = '';
    this.weather0 = null;
    this.won = null;            // the place whose winning was already called out
    this.hudText = '';
    this.used = null;           // what was already taken at the place being visited
    this.asking = false;        // the offer of upgrades opens with the next frame
  }

  // ------------------------------------------------------------------ the run
  /** What of the rest of the game a road may lead through right now. */
  offers() {
    const g = this.game;
    return {
      shadow: typeof g.shadow?.spawn === 'function' && typeof g.shadow?.entries === 'function',
      // (only a feature that says it can run inside another mode: `inside: true`. One that switches to its own mode would end the journey.)
      camp: g.stealth?.inside === true && typeof g.stealth?.begin === 'function',
      battle: g.battle?.inside === true && typeof g.battle?.begin === 'function',
      nemesis: typeof g.nemesis?.take === 'function' && typeof g.nemesis?.spawn === 'function' && !!g.nemesis.take(),
    };
  }

  /** A new run, from a seed (or a rolled one). */
  fresh(seed) {
    const g = this.game;
    if (!Number.isFinite(seed)) seed = Math.floor(Math.random() * 0xffffffff);
    seed >>>= 0;
    const opt = this.offers(), w = g.player?.weapon?.def;
    this.road = makeRoad(seed, opt);
    this.trip = {
      v: JOURNEY_VERSION, seed, opt: optBits(opt), at: -1, node: -1, path: [], mon: 0, kills: 0, time: 0,
      heals: g.ctl?.maxHeals ?? 3, smokes: 2, perks: [], weapon: w && !w.thrown && WEAPONS[w.key] ? w.key : 'katana', school: null,
      sharp: 0, kunai: 0, temper: 0, inj: { p: [0, 0, 0, 0, 0, 0], blood: 1, cut: [] }, over: false, done: false,
    };
    this.hold = false; this.endShown = false;
    return this.trip;
  }

  load() {
    let s = null, raw = null;
    try { raw = localStorage.getItem(KEY); s = JSON.parse(raw || 'null'); } catch { s = null; }      // no storage, or not what was written
    const run = cleanRun(s);
    if (!run && raw !== null) this.forget();               // (broken, or from another version: gone, so it is not read again)
    return run;
  }

  /** Written when a place is entered or left, never in between. */
  save() {
    const r = this.trip;
    if (!r || r.over || r.done) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({
        v: r.v, seed: r.seed, opt: r.opt, at: r.at, node: r.node, path: r.path, mon: r.mon, kills: r.kills, time: Math.floor(r.time),
        heals: r.heals, smokes: r.smokes, perks: r.perks, weapon: r.weapon, school: r.school, sharp: r.sharp, kunai: r.kunai, temper: r.temper, inj: r.inj,
      }));
    } catch { /* no storage: the run lasts for this visit */ }
  }

  forget() { try { localStorage.removeItem(KEY); } catch { /* nothing was kept anyway */ } }

  get best() {
    let b = null;
    try { b = JSON.parse(localStorage.getItem(BEST) || 'null'); } catch { b = null; }
    if (!b || typeof b !== 'object' || !int(b.stage, 1, 12) || !int(b.stages, 10, 12)) return null;
    return { stage: Math.min(b.stage, b.stages), stages: b.stages, kills: int(b.kills, 0, 1e6) ? b.kills : 0, done: b.done === true, fast: b.done === true && b.fast > 0 && b.fast < 1e7 ? Math.floor(b.fast) : 0 };
  }

  /** Note how far this run came. Returns whether that is a record. */
  note(stage, done) {
    const r = this.trip, old = this.best, time = Math.floor(r.time);
    const now = { stage, stages: this.road.stages, kills: r.kills, done: done || !!old?.done, fast: done ? (old?.fast ? Math.min(old.fast, time) : time) : old?.fast || 0 };
    const better = !old || (done ? !old.done || time < old.fast : !old.done && stage / now.stages > old.stage / old.stages);
    if (!better) { now.stage = old.stage; now.stages = old.stages; now.kills = old.kills; }
    if (better || now.fast !== old?.fast) { try { localStorage.setItem(BEST, JSON.stringify(now)); } catch { /* no storage */ } }
    return better;
  }

  /** The stage the run stands at (1 …): the place begun, or the next one. */
  get stage() {
    const r = this.trip, R = this.road;
    if (!r || !R) return 0;
    const n = r.node >= 0 ? R.nodes[r.node].row : r.at >= 0 ? R.nodes[r.at].row + 1 : 0;
    return Math.min(R.stages, n + 1);
  }
  get act() {
    const r = this.trip, R = this.road;
    if (!r || !R) return 0;
    const row = Math.min(R.stages - 1, this.stage - 1);
    return row <= R.ends[0] ? 0 : row <= R.ends[1] ? 1 : 2;
  }

  /** The ways on from where the run stands. */
  choices() {
    const r = this.trip, R = this.road;
    if (this.hold && r.node >= 0) return [R.nodes[r.node]];
    return r.at < 0 ? R.rows[0] : R.nodes[r.at].next.map((id) => R.nodes[id]);
  }

  // ------------------------------------------------------------------ wounds stay
  /** Keep what the player is right now. `rest`: he has left a fight behind (bleeding has stopped, a little blood is back). */
  capture(rest) {
    const g = this.game, P = g.player, r = this.trip, inj = P.inj, s = r.inj;
    for (let i = 0; i < 6; i++) s.p[i] = inj.parts[ZONES[i]];
    s.blood = Math.min(1, inj.blood + (rest ? 0.1 : 0));
    s.cut.length = 0;
    for (const side of ['R', 'L']) { const c = P.severed.has('uArm' + side) ? 'uArm' + side : P.severed.has('fArm' + side) ? 'fArm' + side : null; if (c) s.cut.push(c); else if (s.p[side === 'R' ? 2 : 3] > 1.25) s.p[side === 'R' ? 2 : 3] = 1.25; }
    fit(s);
    r.heals = clamp(g.ctl.heals, 0, 9); r.smokes = clamp(g.ctl.smokes, 0, 2);
    r.perks = g.perks.taken.slice();
    const w = P.weapon?.def;
    if (w && !w.thrown && WEAPONS[w.key]) r.weapon = w.key;
    r.kills = g.kills; r.time = g.runT;
  }

  /** Put the run back onto the player (after the yard and he were reset to new). */
  apply() {
    const g = this.game, P = g.player, r = this.trip, inj = P.inj, s = fit(r.inj);      // (whatever wrote it: only a fighter who can go on is put back)
    for (let i = 0; i < 6; i++) inj.parts[ZONES[i]] = s.p[i];
    inj.blood = s.blood;
    for (const c of s.cut) {
      // (as samurai.js takes a limb away, without the limb flying off: it was lost places ago)
      for (const n of c[0] === 'u' ? ['uArm' + c[4], 'fArm' + c[4]] : [c]) { P.severed.add(n); P.parts[n].visible = false; }
      P.core.shapes.forEach((sh) => { if (P.severed.has(sh.hsPart)) sh.collisionFilterMask = 0; });
    }
    if (WEAPONS[r.weapon] && P.weapon.def.key !== r.weapon) {
      P.setWeapon(r.weapon);
      g.arena.showRack(r.weapon);
      document.querySelectorAll('#weapon-buttons button').forEach((b) => b.classList.toggle('active', b.dataset.weapon === r.weapon));
    }
    if (r.school && g.schools?.applyTo && P.school !== r.school && g.schools.list?.some((x) => x.key === r.school)) g.schools.applyTo(P, r.school);
    const picked = [];
    for (const name of r.perks) { const p = PERKS.find((x) => x.name === name); if (p) picked.push(p); }
    g.perks.picked = picked;
    g.perks.rebase();
    g.ctl.heals = Math.min(g.ctl.maxHeals, r.heals);
    g.ctl.smokes = r.smokes;
    g.kills = r.kills; g.runT = r.time;
  }

  /** The fight is won: whoever still stands is patched up enough to walk on. */
  mend() {
    const inj = this.game.player.inj;
    if (inj.cause) return;
    inj.bleeding = 0; inj.shock = 0;
    if (inj.blood < 0.45) inj.blood = 0.45;
    if (inj.consciousness < 0.6) inj.consciousness = 0.6;
    if (!inj.legLost) for (let n = 0; n < 60 && !inj.canStand; n++) { const z = inj.parts.legR >= inj.parts.legL ? 'legR' : 'legL'; inj.parts[z] = Math.max(0, inj.parts[z] - 0.05); }
  }

  /** Ease the wounds (not what was cut off). `one`: only the worst of them. */
  treat(amount, blood, one = false) {
    const P = this.game.player, inj = P.inj;
    const lost = (z) => (z === 'armR' && (P.severed.has('uArmR') || P.severed.has('fArmR'))) || (z === 'armL' && (P.severed.has('uArmL') || P.severed.has('fArmL')));
    let worst = null;
    for (const z of ZONES) {
      if (lost(z) || inj.parts[z] <= 0) continue;
      if (!one) inj.parts[z] = Math.max(0, inj.parts[z] - amount);
      else if (!worst || inj.parts[z] > inj.parts[worst]) worst = z;
    }
    if (worst) inj.parts[worst] = Math.max(0, inj.parts[worst] - amount);
    inj.blood = Math.min(1, inj.blood + blood);
    inj.bleeding = 0; inj.shock = 0; inj.consciousness = 1;
    P.clearWounds();
  }

  /** Is there a wound that treatment would ease? */
  get hurt() {
    const P = this.game.player, inj = P.inj;
    if (inj.blood < 0.99) return true;
    for (const z of ZONES) if (inj.parts[z] > 0.01 && inj.parts[z] < 1.3) return true;
    return false;
  }

  // ------------------------------------------------------------------ hooks: the mode
  enter() {
    const g = this.game;
    this.weather0 = g.weather.key;
    const saved = this.load();
    if (saved) { this.trip = saved; this.road = makeRoad(saved.seed, bitsOpt(saved.opt)); this.hold = saved.node >= 0; this.endShown = false; }
    else this.fresh();
    this.hud();
  }

  leave() {
    const g = this.game, P = g.player;
    this.close();
    this.phase = 'off'; this.cur = null; this.ext = null; this.draw = null; this.boss = null; this.guards.length = 0;
    this.trip = null; this.road = null;                      // (what was saved when the last place was entered or left is the run that waits)
    this.hud();
    if (this.weather0 && g.weather.key !== this.weather0) { g.weather.set(this.weather0); if (g.ui?.weather) g.ui.weather.textContent = g.weather.name; }
    this.weather0 = null;
    const own = g.schools?.active;
    if (own && g.schools.applyTo && (P.school || 'itto') !== own) g.schools.applyTo(P, own, true);      // (a school learnt on the road stays on the road; the base values are rebuilt by the reset that follows)
  }

  /** The yard was reset: in this mode the run goes back onto the player, and a run that is over makes room for a new one. */
  reset() {
    const g = this.game;
    this.close();
    this.cur = null; this.ext = null; this.draw = null; this.boss = null; this.guards.length = 0;
    this.bossPhase = 0; this.wavesLeft = 0; this.loot = 0; this.armT = 0; this.extDone = false; this.paid = true; this.ghost = false; this.used = null; this.won = null; this.asking = false;
    this.phase = 'off';
    if (g.mode !== 'journey') return;
    const r = this.trip;
    if (!r || r.over || (r.done && this.endShown)) this.fresh();
    this.apply();
    this.hud();
  }

  /** Fill the yard: the place begun, or nothing but the road to choose from. */
  spawn() {
    const r = this.trip;
    if (!r) return;
    if (r.done) { this.openEnd(); return; }
    if (r.node >= 0 && !this.hold) this.begin(this.road.nodes[r.node]);
    else this.openRoad();
  }

  base() {
    const g = this.game;
    if (g.mode === 'journey' && this.trip?.kunai) g.perk.kunai += 2;
  }

  wipe() {
    this.forget();
    try { localStorage.removeItem(BEST); } catch { /* no storage */ }
    if (this.game.mode === 'journey' && this.trip) { this.trip.over = true; this.game.resetArena(); }
  }

  record() {
    const s = this.load(), b = this.best;
    const rec = !b ? 'Noch keine Reise' : b.done ? `Vollendet · schnellste Reise ${fmtTime(b.fast)}` : `Weiteste Etappe ${b.stage}/${b.stages}`;
    if (!s) return rec;
    const R = makeRoad(s.seed, bitsOpt(s.opt)), row = s.node >= 0 ? R.nodes[s.node].row : s.at >= 0 ? R.nodes[s.at].row + 1 : 0;
    return `Reise fortsetzen · Etappe ${Math.min(R.stages, row + 1)}/${R.stages}<br>${rec}`;
  }

  /** The player fell: the run is over. */
  endRun(now) {
    const r = this.trip;
    if (!r) return '';
    r.kills = now.kills; r.time = now.time;
    const stage = this.stage, line = `Akt ${ROMAN[this.act]} · Etappe ${stage}/${this.road.stages} · ${now.kills} besiegt · ${fmtTime(now.time)}`;
    const rec = this.note(stage, false);
    r.over = true;
    this.forget();
    this.close();
    this.phase = 'off';
    return line + (rec ? '  —  neuer Rekord!' : '');
  }

  // ------------------------------------------------------------------ hooks: every frame
  update(dt, liveDt) {
    const g = this.game;
    if (g.mode !== 'journey' || !this.trip) return;
    // a panel is up (or the dōjō's offer): the yard holds its breath
    if (this.panel || this.phase === 'perk') { if (g.hitStopT < 0.1) g.hitStopT = 0.1; }
    if (this.sureT > 0) { this.sureT -= liveDt; if (this.sureT <= 0 && this.panel === 'road') this.foot(); }
    if (this.phase === 'perk') {
      // (the offer opens here, after this frame's keys were dealt with: the digit that asked for it must not also answer it)
      if (this.asking) { this.asking = false; g.perks.offer(); } else if (!g.perks.choosing) this.learnt();
    }
    if (this.draw && liveDt > 0 && g.started && g.input.locked) {
      const e = this.draw;
      this.draw = null;
      if (!e.disposed && this.phase === 'fight' && g.kills === this.trip.kills) g.standoff.start(e);
    }
  }

  /** The mode's own clock (only while the run is not over). */
  run(dt) {
    const g = this.game, P = g.player, ph = this.phase;
    if (ph !== 'fight' && ph !== 'breath' && ph !== 'ext') return;
    if (P.armless && !P.dead) {
      this.armT += dt;
      if (this.armT > ARMLESS_T) { this.armT = 0; g.callout('WEHRLOS', null, 'crit'); P.inj.bleeding = 9; P.inj.blood = 0; return; }
    } else this.armT = 0;
    if (ph === 'ext') { this.poll(dt); return; }
    const n = this.extDone ? 0 : this.alive();
    if (ph === 'breath') {
      if (n) { this.phase = 'fight'; return; }
      this.t -= dt;
      if (this.t <= 0 && !P.armless) this.complete();
      return;
    }
    if (this.boss) this.bossStep();
    if (n) return;
    if (this.wavesLeft > 0) { this.waveT -= dt; if (this.waveT <= 0) this.wave(); return; }
    this.win();
  }

  /** Opponents still in the fight (counted without making a list). */
  alive() {
    const l = this.game.npcs;
    let n = 0;
    for (let i = 0; i < l.length; i++) if (l[i].team === 1 && !l[i].counted) n++;
    return n;
  }

  keys(p) {
    const g = this.game;
    if (g.mode !== 'journey' || this.phase === 'perk') return this.phase === 'perk' && this.asking;
    if (!this.panel || g.perks.choosing) return false;
    for (let i = 1; i <= 9; i++) if (p.has('Digit' + i)) { this.press(i - 1); if (!this.panel) return true; }
    if (p.has('Enter') || p.has('NumpadEnter')) this.enterKey();
    else if (p.has('Digit0')) this.zero();
    return true;
  }

  kill(e) {
    if (this.game.mode !== 'journey' || !this.trip || this.phase === 'off') return;
    this.loot += 2 + 2 * (e.kind?.rank ?? 1);
    this.hud();
  }

  /** A sharpened or re-tempered blade cuts deeper. */
  damage(raw, k, attacker) {
    const r = this.trip;
    if (!r || !attacker || !attacker.isPlayer || k.isPlayer || !(r.sharp || r.temper) || this.game.mode !== 'journey') return raw;
    return raw * (r.sharp ? SHARP : 1) * (r.temper && attacker.weapon?.def.key === 'forged' ? TEMPER : 1);
  }

  // ------------------------------------------------------------------ places
  /** Enter a place. */
  begin(node) {
    const g = this.game, kind = node.kind, act = node.act;
    this.cur = node;
    this.setWeather(kind === 'camp' ? 'night' : WEATHER[act]);
    g.ach.best('journeyAct', act + 1);
    this.hud();
    if (!KINDS[kind].fight) { this.phase = 'visit'; this.used = {}; this.openVisit(); return; }
    this.phase = 'fight';
    const rnd = mulberry((this.trip.seed ^ Math.imul(node.id + 1, 0x9e3779b1)) >>> 0);
    let call = KINDS[kind].name;
    if (kind === 'camp' || kind === 'battle') {
      const h = this.outside(kind, node, rnd);
      if (h) { this.ext = h; this.phase = 'ext'; } else this.duel(node, rnd, 0.1);      // (the feature is not there, or could not: a fight like any other)
    } else if (kind === 'duel') { this.duel(node, rnd, node.gate ? 0.25 : 0); if (node.gate) call = 'Torwächter'; }
    else if (kind === 'ambush') this.ambush(node, rnd);
    else if (kind === 'skirmish') { this.wavesLeft = act ? 3 : 2; this.waveI = 0; this.waveN = 2 + (act ? 1 : 0); this.rnd = rnd; this.wave(); }
    else if (kind === 'shadow') this.shadow(node, rnd);
    else if (kind === 'nemesis') call = this.nemesis(node, rnd);
    else if (kind === 'daimyo') this.daimyo(node, rnd);
    g.callout(call.toUpperCase(), null, 'crit');
    g.audio.taiko(0.7);
  }

  setWeather(key) {
    const g = this.game;
    if (g.weather.key === key) return;
    g.weather.set(key);
    if (g.ui?.weather) g.ui.weather.textContent = g.weather.name;
  }

  /** Can somebody be put here? */
  free(x, z) { const g = this.game; return g.arena.inside(x, z, 1) && g.arena.solidAt(x, z) && g.spotFree(x, z); }

  /** One opponent, as strong as the act asks (and `boost` on top). */
  foe(type, act, boost = 0, x, z, def) {
    const g = this.game;
    const pos = x !== undefined && this.free(x, z) ? new THREE.Vector3(x, 0, z) : null;
    const k = g.spawnFighter(1, type, pos, def);
    const b = k.brain;
    b.aggr *= 1 + 0.1 * act + boost;
    b.blockSkill = Math.min(0.9, b.blockSkill + 0.05 * act + boost * 0.4);
    k.postureMax *= 1 + 0.12 * act + boost;
    return k;
  }

  duel(node, rnd, boost) {
    const list = ELITE[node.act], e = this.foe(list[Math.floor(rnd() * list.length)], node.act, boost + 0.1 * node.act, 0, -3);
    if (this.game.settings.standoff) this.draw = e;
    return e;
  }

  /** A ring of opponents round the player: the places they come from spread as evenly round him as the map allows. */
  ambush(node, rnd) {
    const g = this.game, pp = g.player.getPos(new THREE.Vector3()), pool = POOL[node.act];
    const n = 3 + node.act, spots = [], v = new THREE.Vector3();
    for (let i = 0; i < 48; i++) {
      const c = g.arena.spawnSpot(1, pp, v);
      if (!c || !this.free(c.x, c.z)) continue;
      const d = Math.hypot(c.x - pp.x, c.z - pp.z);
      if (d > 3.2) spots.push({ x: c.x, z: c.z, a: Math.atan2(c.x - pp.x, c.z - pp.z), d, used: false });
    }
    const base = rnd() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const want = base + (i / n) * Math.PI * 2;
      let best = null, bs = Infinity;
      for (const s of spots) {
        if (s.used) continue;
        let da = Math.abs(s.a - want) % (Math.PI * 2);
        if (da > Math.PI) da = Math.PI * 2 - da;
        const score = da + Math.abs(s.d - 6) * 0.08;
        if (score < bs) { bs = score; best = s; }
      }
      if (best) best.used = true;
      const type = pool[Math.floor(rnd() * pool.length)];
      this.foe(type === 'archer' || type === 'gunner' ? 'ronin' : type, node.act, 0, best?.x, best?.z);      // (round him they stand with steel, not bows)
    }
  }

  /** The next wave of a skirmish. */
  wave() {
    const g = this.game, node = this.cur, pool = POOL[node.act], rnd = this.rnd || Math.random;
    this.wavesLeft--; this.waveI++;
    const n = this.waveN + (rnd() < 0.4 ? 1 : 0);
    for (let i = 0; i < n; i++) this.foe(pool[Math.floor(rnd() * pool.length)], node.act);
    this.waveT = 2.2;
    if (this.waveI > 1) { g.callout(`WELLE ${this.waveI}`, null, 'crit'); g.audio.taiko(0.6); }
  }

  shadow(node, rnd) {
    const g = this.game;
    let e = null;
    try {
      const list = g.shadow.entries().filter((x) => x && x.profile && (x.kind !== 'own' || g.shadow.ready));
      const pickd = list[Math.floor(rnd() * list.length)];
      if (pickd) e = g.shadow.spawn(pickd.profile, this.free(0, -3) ? new THREE.Vector3(0, 0, -3) : null);
    } catch { e = null; }                                   // (another feature's data: never this one's fall)
    if (!e) return this.duel(node, rnd, 0.1);
    if (g.settings.standoff) this.draw = e;
    return e;
  }

  /** The one who has beaten the player before blocks the road. Returns what is called out. */
  nemesis(node, rnd) {
    const g = this.game, N = g.nemesis;
    let e = null, k = null;
    try { e = N?.take?.() || null; if (e) k = N.spawn(e, this.free(0, -3) ? new THREE.Vector3(0, 0, -3) : null); } catch { k = null; }
    if (!k) { this.duel(node, rnd, 0.25); return 'Torwächter'; }      // (he was beaten elsewhere in the meantime: a gatekeeper holds the pass)
    try { N.show?.('Ein Erzfeind versperrt den Weg', e, N.standing?.(e) || '', N.taunt?.(e) || ''); N.save?.(); } catch { /* the banner is not worth a fall */ }
    g.kanji('仇');
    if (g.settings.standoff) this.draw = k;
    return KINDS.nemesis.name;
  }

  /** The lord of the province, and two of his guard. When he is hurt or they are down, the rest of the guard comes: phase two. */
  daimyo(node, rnd) {
    const name = `Daimyō ${LORDS[Math.floor(rnd() * LORDS.length)]}`;
    const b = this.boss = this.foe('daimyo', 2, 0.25, 0, -4.5, { ...TYPES.daimyo, name });
    b.boss = true;
    this.guards.length = 0;
    this.guards.push(this.foe('samurai', 2, 0, -2.1, -2.6), this.foe('samurai', 2, 0, 2.1, -2.6));
    this.bossPhase = 1;
  }

  bossStep() {
    const g = this.game, b = this.boss;
    if (this.bossPhase !== 1) return;
    if (b.dead || b.inj.cause || b.counted || b.disposed) { this.bossPhase = 3; return; }      // (cut down before he could call them)
    const p = b.inj.parts;
    let down = true;
    for (const k of this.guards) if (!k.counted && !k.disposed) down = false;
    if (!down && b.inj.blood > 0.86 && p.head + p.torso + p.armR + p.armL + p.legR + p.legL < 0.5) return;
    this.bossPhase = 2;
    b.inj.treat();
    b.posture = 0;
    b.postureMax *= 1.15;
    b.brain.aggr *= 1.25;
    this.foe('oni', 2); this.foe('samurai', 2, 0.1);
    g.callout('DIE GARDE DES DAIMYŌ!', null, 'crit');
    g.kanji('怒');
    g.audio.taiko(1);
  }

  /**
   * THE ONE PLACE that talks to the stealth and the battle feature (both are built elsewhere, to a spec):
   *   game.stealth.begin({ inside, guards, night, level, commander, onEnd, done })     one infiltration
   *   game.battle.begin({ size, enemyTypes, commander, onEnd })   one battle
   * It is called at the end of a yard reset (every feature's reset() has run, the yard is empty, the player stands
   * at the start, the mode stays 'journey'). What is read back, whichever comes first:
   *   - onEnd(result) called once: result true / false, 'won' / 'lost', or { won, ghost }
   *   - fields on the feature, looked at every frame: won === true; or lost / failed / over === true (won as it then stands);
   *     ghost === true (stealth: never seen) pays a little more
   *   - neither: once it had opponents (team 1) in the yard and none is left for EXT_IDLE seconds, it counts as won
   * Lost with the player still standing: the place is passed without Mon and honour. The player going down ends the run as anywhere.
   * begin() returning false, or throwing, means "not possible here": the place becomes an ordinary duel.
   * Returns the handle that `poll` reads, or null.
   */
  outside(kind, node, rnd) {
    const g = this.game, f = kind === 'camp' ? g.stealth : g.battle, act = node.act;
    if (!f || f.inside !== true || typeof f.begin !== 'function') return null;
    const h = { f, kind, done: false, won: false, ghost: false, stale: false, seen: false, idle: 0 };
    const onEnd = (res) => {
      if (h.done) return;
      h.done = true;
      h.won = res === true || res === 'won' || (!!res && typeof res === 'object' && res.won === true);
      h.ghost = !!res && typeof res === 'object' && res.ghost === true;
    };
    const params = kind === 'camp'
      ? { inside: true, guards: 4 + 2 * act, night: true, level: 1 + 2 * act, commander: act >= 1, onEnd, done: onEnd }
      : { size: Math.min(6 + 3 * act, f.sizeFor?.() ?? 99), enemyTypes: POOL[act].slice(), commander: act >= 2, onEnd };      // (never more men than this machine and this map are given)
    try { if (f.begin(params) === false) return null; } catch { return null; }
    h.stale = f.won === true || f.lost === true || f.failed === true || f.over === true;      // (left over from an earlier one: not this one's outcome)
    return h;
  }

  /**
   * Has the other feature's place come to an end? (And so that a run can never hang on a feature that says nothing:
   * once there were opponents and none has been left for EXT_IDLE seconds, the place counts as won.)
   */
  poll(dt) {
    const h = this.ext, f = h.f;
    if (!h.done) {
      const set = f.won === true || f.lost === true || f.failed === true || f.over === true;
      if (h.stale && !set) h.stale = false;
      if (set && !h.stale) { h.done = true; h.won = f.won === true; h.ghost = h.won && f.ghost === true; }
      else if (this.alive() > 0) { h.seen = true; h.idle = 0; }
      else if (h.seen) { h.idle += dt; if (h.idle > EXT_IDLE) { h.done = true; h.won = true; } }
      if (!h.done) return;
    }
    this.ext = null;
    this.extDone = true;
    this.paid = h.won; this.ghost = h.ghost;
    if (!h.won) this.game.callout('ENTKOMMEN – OHNE BEUTE', null, 'small');
    this.win();
  }

  /** Nobody is left standing against him. */
  win() {
    const g = this.game;
    this.phase = 'breath';
    this.t = BREATH;
    this.mend();
    g.fire.clear();
    if (this.won === this.cur) return;                       // (one of them got up again and fell again: said once)
    this.won = this.cur;
    if (this.paid) { g.callout(this.cur.kind === 'daimyo' ? 'DER DAIMYŌ IST GEFALLEN' : this.ghost ? 'UNGESEHEN!' : 'ETAPPE GESCHAFFT', null, 'parry'); g.audio.sting?.('wave'); }
  }

  /** The place is behind him: what he is now is what he carries on. */
  complete() {
    const g = this.game, r = this.trip, node = this.cur;
    this.capture(true);
    if (this.paid) {
      r.mon = Math.min(99999, r.mon + this.loot + 8 + 4 * node.act + (this.ghost ? 15 : 0));
      g.progress.earn(HONOR_STAGE + 10 * node.act);
    }
    r.sharp = 0;
    this.pass(node);
    this.won = null;
    if (node.kind === 'daimyo') this.finish(); else this.save();
    g.resetArena();
  }

  /** Move the run past a place. */
  pass(node) {
    const r = this.trip;
    r.at = node.id; r.node = -1;
    r.path.push(node.id);
  }

  /** The daimyō is down: the journey is done. */
  finish() {
    const g = this.game, r = this.trip;
    const rec = this.note(this.road.stages, true);
    r.done = true; this.endShown = false;
    this.endLine = `${r.kills} besiegt · ${fmtTime(r.time)}${rec ? '  —  neuer Rekord!' : ''}`;
    this.forget();
    g.progress.earn(HONOR_END);
    g.ach.add('journey');
    g.kanji('旅');
    g.front.refresh();
  }

  // ------------------------------------------------------------------ places without a fight
  /** Leave the shrine, the smith, the dōjō. */
  depart() {
    const node = this.cur;
    if (!node || (this.phase !== 'visit' && this.phase !== 'perk')) return;
    this.capture(false);
    this.pass(node);
    this.save();
    this.cur = null;
    this.openRoad();
  }

  /** Something was taken here: keep it in the run (so a reset of the yard does not take it away again). */
  took(what) {
    this.used[what] = true;
    this.capture(false);
    this.hud();
    this.game.audio.tick?.();
    if (this.panel === 'visit') this.openVisit();
  }

  pay(n) {
    const r = this.trip;
    if (r.mon < n) return false;
    r.mon -= n;
    return true;
  }

  /** The offer of three upgrades the game already has (the shrine's prayer, the master's lesson). */
  offer() {
    const g = this.game;
    if (this.phase !== 'visit') return;
    this.close();
    this.phase = 'perk';
    this.asking = true;
    g.hitStopT = Math.max(g.hitStopT, 0.1);
  }

  /** The offer was answered. */
  learnt() {
    this.used.perk = true;
    this.capture(false);
    this.depart();
  }

  visitOpts() {
    const g = this.game, r = this.trip, kind = this.cur.kind, used = this.used, ctl = g.ctl, o = [];
    const add = (label, text, price, can, act) => o.push({ label, text, price, can: can && r.mon >= price, act });
    if (kind === 'shrine') {
      add('Rasten', 'Wunden versorgen, Verbände und Rauchbomben auffüllen', 0, !used.rest, () => { this.rest(); this.depart(); });
      add('Beten', 'Eine von drei Verbesserungen – die Wunden bleiben, wie sie sind', 0, !used.perk, () => this.offer());
      add('Opfergabe', 'Rasten und beten', PRICE.offer, !used.rest && !used.perk, () => { if (this.pay(PRICE.offer)) { this.rest(); this.used.rest = true; this.capture(false); this.offer(); } });
    } else if (kind === 'smith') {
      add('Verband', `Du trägst ${ctl.heals} von ${ctl.maxHeals}`, PRICE.heal, ctl.heals < ctl.maxHeals, () => { if (this.pay(PRICE.heal)) { ctl.heals++; this.took('heal'); } });
      add('Rauchbombe', `Du trägst ${ctl.smokes} von 2`, PRICE.smoke, ctl.smokes < 2, () => { if (this.pay(PRICE.smoke)) { ctl.smokes++; this.took('smoke'); } });
      add('Wundarzt', 'Die schwerste Wunde wird versorgt', PRICE.treat, this.hurt, () => { if (this.pay(PRICE.treat)) { this.treat(0.6, 0.2, true); this.took('treat'); } });
      add('Schliff', 'Im nächsten Kampf schneidet die Klinge 20 % tiefer', PRICE.sharp, !r.sharp, () => { if (this.pay(PRICE.sharp)) { r.sharp = 1; this.took('sharp'); } });
      add('Kunai-Bündel', 'Für den Rest der Reise: jeder Wurf zwei Kunai mehr', PRICE.kunai, !r.kunai, () => { if (this.pay(PRICE.kunai)) { r.kunai = 1; g.perks.rebase(); this.took('kunai'); } });
      if (g.forge?.spec) add('Neu härten', 'Für den Rest der Reise: deine geschmiedete Klinge schneidet 15 % tiefer', PRICE.temper, !r.temper, () => { if (this.pay(PRICE.temper)) { r.temper = 1; this.took('temper'); } });
    } else {
      add('Lehre', 'Der Meister zeigt dir eine von drei Verbesserungen', 0, !used.perk, () => this.offer());
      const s = this.lesson();
      if (s) add(`Schule: ${s.name}`, 'Für den Rest der Reise kämpfst du in dieser Schule, mit Gewinn und Preis', 0, true, () => { r.school = s.key; g.schools.applyTo(g.player, s.key); g.callout(s.name.toUpperCase(), null, 'parry'); this.capture(false); this.depart(); });
    }
    return o;
  }

  /** The school a master could teach here: one that fits the weapon in hand and is not the player's already. */
  lesson() {
    const g = this.game, P = g.player, list = g.schools?.list;
    if (!Array.isArray(list) || typeof g.schools.applyTo !== 'function') return null;
    const fits = list.filter((s) => s.cost > 0 && s.key !== P.school && s.weapons?.includes(P.weapon.def.key));
    return fits.length ? fits[(this.trip.seed + this.cur.id) % fits.length] : null;
  }

  rest() {
    const g = this.game;
    this.treat(0.45, 0.4);
    g.ctl.heals = g.ctl.maxHeals; g.ctl.smokes = 2;
    g.callout('WUNDEN VERSORGT', null, 'parry');
  }

  // ------------------------------------------------------------------ keys and taps
  press(i) {
    const o = this.opts[i];
    if (!o || !o.can) return;
    if (this.panel === 'road') this.choose(o.node);
    else o.act();
  }

  enterKey() {
    if (this.panel === 'visit') this.depart();
    else if (this.panel === 'end') this.again();
    else if (this.panel === 'road' && this.opts.length === 1) this.press(0);
  }

  /** 0 on the road: give the journey up (asked twice). */
  zero() {
    if (this.panel !== 'road') return;
    if (this.sureT > 0) { this.sureT = 0; this.again(); return; }
    this.sureT = 4;
    this.foot();
  }

  /** Take a way on. */
  choose(node) {
    const g = this.game, r = this.trip;
    if (!node || !this.choices().includes(node)) return;
    r.node = node.id;
    this.hold = false;
    this.save();
    this.close();
    g.keptInput = null;
    g.resetArena();
  }

  /** A new run from this seed (tools, tests, whoever wants to walk a road again). */
  start(seed) {
    if (this.game.mode !== 'journey') return;
    this.forget();
    this.close();
    this.fresh(seed);
    this.game.resetArena();
  }

  /** A new journey. */
  again() {
    const g = this.game;
    if (this.trip) this.trip.over = true;
    this.forget();
    this.close();
    g.resetArena();
    g.front.refresh();
  }

  // ------------------------------------------------------------------ page
  ui() {
    const hud = document.createElement('span');
    hud.id = 'journey-hud';
    document.getElementById('wave')?.after(hud);
    this.hudEl = hud;
    const el = this.el = document.createElement('div');
    el.id = 'journey';
    el.innerHTML = '<div class="jr-card"><div class="jr-head"><i>旅</i><b></b><span class="sub"></span><span class="seed"></span></div>'
      + '<div class="jr-map"></div><div class="jr-legend"></div><div class="jr-state"></div><div class="jr-opts"></div><div class="jr-foot"></div></div>';
    document.body.appendChild(el);
    const q = (s) => el.querySelector(s);
    this.dom = { glyph: q('.jr-head i'), title: q('.jr-head b'), sub: q('.jr-head .sub'), seed: q('.jr-head .seed'), map: q('.jr-map'), legend: q('.jr-legend'), state: q('.jr-state'), opts: q('.jr-opts'), foot: q('.jr-foot') };
    el.addEventListener('click', (e) => {
      if (!this.panel || this.game.mode !== 'journey' || this.game.perks.choosing) return;
      const b = e.target.closest('[data-i]');
      if (b) { this.press(Number(b.dataset.i)); return; }
      const a = e.target.closest('[data-do]');
      if (a?.dataset.do === 'go') this.enterKey();
      else if (a?.dataset.do === 'quit') this.zero();
    });
  }

  /** The slim line next to the count of the defeated: only written when it changed. */
  hud() {
    const r = this.trip, on = !!r && this.game.mode === 'journey';
    const t = on ? ` · Akt ${ROMAN[this.act]} · Etappe ${this.stage}/${this.road.stages} · ${r.mon + this.loot} Mon` : '';
    if (t === this.hudText || !this.hudEl) return;
    this.hudText = t;
    this.hudEl.textContent = t;
  }

  show(panel) {
    this.panel = panel;
    if (this.game.hitStopT < 0.1) this.game.hitStopT = 0.1;
    this.el.className = 'show ' + panel;
    document.body.classList.add('jr-open');
  }

  close() {
    if (!this.panel) return;
    this.panel = null; this.opts = []; this.sureT = 0;
    if (this.game.hitStopT <= 0.1) this.game.hitStopT = 0;      // (the hold on the yard goes with the panel)
    this.el.className = '';
    document.body.classList.remove('jr-open');
  }

  /** How the player is, in a line. */
  stateLine() {
    const g = this.game, r = this.trip, st = g.player.inj.status();
    return `<span class="${st.length ? 'bad' : 'ok'}">${st.length ? st.map(esc).join(' · ') : 'Unverletzt'}</span>`
      + `<span>Verbände ${g.ctl.heals} · Rauch ${g.ctl.smokes}</span><span class="mon">${r.mon} Mon</span>`;
  }

  /** What the signs on the road mean: only those this road has. */
  legend() {
    let s = '';
    for (const k in KINDS) {
      if (!this.road.nodes.some((n) => n.kind === k)) continue;
      let name = KINDS[k].name;
      if (k === 'nemesis') { try { const e = this.game.nemesis?.take?.(); if (e) name += `: ${e.name}`; } catch { /* just the word then */ } }
      s += `<span class="${KINDS[k].fight ? 'fight' : 'calm'}"><i>${KINDS[k].glyph}</i>${esc(name)}</span>`;
    }
    return s;
  }

  optsHtml() {
    return this.opts.map((o, i) => `<button data-i="${i}" class="${o.can ? '' : 'no'} ${o.cls || ''}"><kbd>${i + 1}</kbd>${o.glyph ? `<i>${o.glyph}</i>` : ''}`
      + `<div><b>${esc(o.label)}</b><span>${esc(o.text)}</span></div>${o.price ? `<em>${o.price} Mon</em>` : ''}</button>`).join('');
  }

  foot() {
    const d = this.dom;
    if (this.panel === 'road') {
      d.foot.innerHTML = this.sureT > 0 ? '<span class="warn">Reise wirklich aufgeben?</span><button data-do="quit"><kbd>0</kbd> <span>Ja, aufgeben</span></button>'
        : `<span>Wähle den Weg</span><button data-do="quit"><kbd>0</kbd> <span>Reise aufgeben</span></button>`;
    } else if (this.panel === 'visit') d.foot.innerHTML = '<button data-do="go"><kbd>Enter</kbd> <span>Weiterziehen</span></button>';
    else d.foot.innerHTML = '<button data-do="go"><kbd>Enter</kbd> <span>Neue Reise</span></button>';
  }

  /** The road between two places. */
  openRoad() {
    const g = this.game, r = this.trip, R = this.road, d = this.dom;
    this.phase = 'road';
    this.cur = null;
    if (!this.el) return;
    const picks = this.choices(), act = this.act;
    this.setWeather(WEATHER[act]);
    this.opts = picks.map((n) => {
      const K = KINDS[n.kind];
      let label = K.name, text = K.text;
      if (n.kind === 'nemesis') {
        let e = null;
        try { e = g.nemesis?.take?.() || null; } catch { e = null; }
        if (e) label = `Erzfeind: ${e.name}`; else { label = 'Torwächter'; text = KINDS.duel.text; }
      } else if (n.kind === 'duel' && n.gate) label = 'Torwächter';
      return { node: n, label, text, glyph: K.glyph, can: true, cls: K.fight ? 'fight' : 'calm' };
    });
    d.glyph.textContent = '旅';
    d.title.textContent = this.hold ? 'Reise fortsetzen' : 'Rōnin-Reise';
    d.sub.textContent = `Akt ${ROMAN[act]} · ${ACTS[act]} · Etappe ${this.stage}/${R.stages}`;
    d.seed.innerHTML = `<span>Siegel</span> <b>${seedText(r.seed)}</b>`;
    d.map.innerHTML = this.drawRoad(picks);
    d.legend.innerHTML = this.legend();
    d.state.innerHTML = this.stateLine();
    d.opts.innerHTML = this.optsHtml();
    this.show('road');
    this.foot();
    this.hud();
  }

  openVisit() {
    const node = this.cur, K = KINDS[node.kind], d = this.dom;
    if (!this.el) return;
    this.opts = this.visitOpts();
    d.glyph.textContent = K.glyph;
    d.title.textContent = K.name;
    d.sub.textContent = node.kind === 'shrine' ? 'Stille unter alten Zedern. Was du hier nicht nimmst, bleibt zurück'
      : node.kind === 'smith' ? 'Der Schmied nimmt Mon – und stellt keine Fragen' : 'Ein alter Meister sieht dir zu, dann nickt er';
    d.seed.textContent = '';
    d.map.innerHTML = ''; d.legend.innerHTML = '';
    d.state.innerHTML = this.stateLine();
    d.opts.innerHTML = this.optsHtml();
    this.show('visit');
    this.foot();
  }

  openEnd() {
    const d = this.dom;
    this.phase = 'end';
    this.endShown = true;
    if (!this.el) return;
    this.opts = [];
    d.glyph.textContent = '旅';
    d.title.textContent = 'Die Provinz ist frei';
    d.sub.textContent = this.endLine;
    d.seed.innerHTML = `<span>Siegel</span> <b>${seedText(this.trip.seed)}</b>`;
    d.map.innerHTML = this.drawRoad([]);
    d.legend.innerHTML = '';
    d.state.innerHTML = this.stateLine();
    d.opts.innerHTML = '';
    this.show('end');
    this.foot();
  }

  /** The road as a drawing: ink on dark paper, the way taken in gold, the ways on numbered. */
  drawRoad(picks) {
    const r = this.trip, R = this.road, W = 1000, H = 300;
    const X = (n) => 62 + n.x * (W - 124), Y = (n) => 44 + n.y * (H - 82);
    const seen = new Set(r.path), here = r.at >= 0 ? R.nodes[r.at] : null, hereRow = here ? here.row : -1;
    let s = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">`;
    // the land behind the road: hills, a river, the castle's hill at the end
    s += '<g class="land"><path d="M0 250 C120 205 180 262 300 232 S470 196 560 240 S760 262 860 214 S960 236 1000 208 V300 H0Z"/>'
      + '<path class="hill" d="M770 96 L842 30 L872 62 L906 18 L990 100"/><path class="hill" d="M30 92 L88 50 L128 78 L170 40 L238 96"/>'
      + '<path class="river" d="M392 0 C372 70 452 110 420 170 S356 250 404 300"/></g>';
    // the acts: a faint line where one ends, its number above
    for (let a = 0; a < 3; a++) {
      const from = a ? R.ends[a - 1] + 1 : 0, to = R.ends[a];
      const x0 = X(R.rows[from][0]), x1 = X(R.rows[to][0]);
      s += `<text class="actn${a === this.act ? ' now' : ''}" x="${((x0 + x1) / 2).toFixed(0)}" y="19">${ROMAN[a]}</text>`;
      if (a < 2) { const x = (x1 + X(R.rows[to + 1][0])) / 2; s += `<path class="border" d="M${x.toFixed(0)} 30 V${H - 14}"/>`; }
    }
    const curve = (x1, y1, x2, y2) => { const m = (x1 + x2) / 2; return `M${x1.toFixed(1)} ${y1.toFixed(1)} C${m.toFixed(1)} ${y1.toFixed(1)} ${m.toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`; };
    for (const n of R.nodes) for (const id of n.next) {
      const m = R.nodes[id];
      const cls = seen.has(n.id) && seen.has(id) ? 'done' : n === here && picks.includes(m) ? 'open' : n.row < hereRow || (n.row === hereRow && n !== here) ? 'gone' : '';
      s += `<path class="way ${cls}" d="${curve(X(n), Y(n), X(m), Y(m))}"/>`;
    }
    if (!here) for (const m of R.rows[0]) s += `<path class="way ${picks.includes(m) ? 'open' : ''}" d="${curve(14, H / 2, X(m), Y(m))}"/>`;
    for (const n of R.nodes) {
      const pi = picks.indexOf(n), x = X(n), y = Y(n), rad = n.kind === 'daimyo' ? 23 : n.gate ? 19 : 16;
      const cls = n === here ? 'here' : seen.has(n.id) ? 'done' : pi >= 0 ? 'pick' : n.row <= hereRow ? 'gone' : 'far';
      s += `<g class="node ${cls} ${KINDS[n.kind].fight ? 'fight' : 'calm'} k-${n.kind}"${pi >= 0 ? ` data-i="${pi}"` : ''} transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">`
        + (pi >= 0 ? `<circle class="halo" r="${rad + 7}"/>` : '')
        + (n.kind === 'daimyo' || n.gate ? `<circle class="ring" r="${rad + 3.5}"/>` : '')
        + `<circle class="seal" r="${rad}"/><text class="g" y="${(rad * 0.36).toFixed(1)}" font-size="${(rad * 1.06).toFixed(1)}">${KINDS[n.kind].glyph}</text>`
        + (pi >= 0 ? `<g class="num" transform="translate(${-rad - 4} ${-rad - 2})"><rect x="-9" y="-10" width="18" height="18" rx="3"/><text y="4">${pi + 1}</text></g>` : '')
        + '</g>';
    }
    // where he stands: the red seal of the rōnin
    const px = here ? X(here) : 14, py = here ? Y(here) - (here.kind === 'daimyo' ? 36 : 30) : H / 2;
    s += `<g class="me" transform="translate(${px.toFixed(1)} ${py.toFixed(1)})"><rect x="-9" y="-9" width="18" height="18" rx="2"/><text y="4.5">浪</text></g>`;
    return s + '</svg>';
  }
}
// (the seam calls the owner's clock `run`; the class keeps the run itself under that name)
