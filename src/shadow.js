// Shadow duels: rivalry without a server. The game learns how the player fights, packs it into a short code,
// and whoever enters that code duels the player's "shadow": an opponent that fights the way he does.
//
//   game.shadow.own                 the player's current profile (always one; `ready` says whether there is enough behind it)
//   game.shadow.encode(profile)     → 'KAGE-XXXX-XXXX-…' (any object: whatever is missing or out of range is clamped first)
//   game.shadow.decode(code)        → profile, or null (the page then says „Code ungültig“). Never throws.
//   game.shadow.spawn(profile, pos) → the fighter (team 1), built from the clamped profile
//   game.shadow.saved               the shadows the player keeps: [{ key, code, profile, wins, losses }]
//
// A profile (everything a small whole number, so that a profile and its code are the same thing):
//   { v: 1, name, weapon, skin, school, cuts: [9 × 0..7], heavy 0..7, aggr 0..7, opener 0..3, combo 0..3,
//     deflect 0..7, guard 0..7, dodge 0..7, kick 0..3 }      (+ `forge`: a forged blade's spec, kept but not in the code)
//   cuts: weights of kesaR, kesaL, shomen, yokoR, yokoL, age, ashi, tsuki, spin (the commonest is 7)
//   guard / dodge: share of the blows coming at him that met his guard / that he stepped out of
//   deflect: share of those guards that were deflections (or slips) rather than plain blocks
//
// The code: 'KAGE' + 15..27 signs of a 32-sign alphabet without 0, 1, I, O, written in groups of four (38 signs
// at most with the dashes). 12 signs are 60 bits: version 2, weapon 3, skin 3, school 3, nine cuts 3 each,
// heavy 3, aggr 3, opener 2, combo 2, deflect 3, guard 3, dodge 3, kick 2, one spare (0). 3 signs are a checksum
// (mod 32749: any single wrong sign is caught). The rest is the name, one sign per letter (1..12 letters:
// A–Z Ä Ö Ü Ō Ū). Reading is total: a string is a profile with every value in range, or it is nothing.
//
// What a profile makes of an opponent, and how far it can go (BOUNDS; tests/suites/53-shadow.js holds them to it):
//   pace (Brain.aggr)        0.80 … 1.30       wind-up factor          1.15 … 0.85
//   guard (Brain.blockSkill) 0.12 … 0.78       of which deflections    0 … 0.45
//   step out of a blow       0.05 … 0.30       guard + step together   at most 0.95
//   longest chain            1 … 4             heavy blows             0 … 0.40
//   first blow after         1.6 … 0.4 s       posture                 1.25 (the player's own), armour as the outfit
// That is, at the very most, a daimyō who also steps aside — and at the least a man who hardly guards.
//
// The player's style is counted on events only (hooks: swing, guard, dodge, hit), never sampled; the counters fade
// (× 0.8 at the end of a fight once there are more than 60 cuts), so the profile follows how he plays now.
import * as THREE from 'three';
import { SKINS, TYPES } from './roster.js';
import { WEAPONS } from './weapons.js';
import { buildParts } from './figure.js';
import { dateKey } from './goals.js';

const KEY = 'vibesamurai.shadow';
const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const LETTERS = '\0ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜŌŪ';      // a letter of a name is its place in here (1..31)
const WEAPON_CODE = ['katana', 'wakizashi', 'nodachi', 'yari', 'naginata', 'kanabo'];
const SKIN_CODE = ['ronin', 'samurai', 'kranich', 'schatten', 'oni', 'geist', 'shogun'];
const SCHOOL_CODE = ['itto', 'muso', 'hozoin', 'niten', 'jigen'];
export const CUTS = ['kesaR', 'kesaL', 'shomen', 'yokoR', 'yokoL', 'age', 'ashi', 'tsuki', 'spin'];
// which of the nine a cut of the player counts as (the rushing cuts have no place of their own in an opponent's hands)
const SLOT = { kesaR: 0, kesaL: 1, shomen: 2, yokoR: 3, yokoL: 4, age: 5, ashi: 6, tsuki: 7, tsukiLow: 7, spin: 8, nuki: 3, iai: 5 };
const SCALARS = [['heavy', 3], ['aggr', 3], ['opener', 2], ['combo', 2], ['deflect', 3], ['guard', 3], ['dodge', 3], ['kick', 2]];
const DATA = 12, SUM = 3, PRIME = 32749, NAME_MAX = 12;
const MIN_CUTS = 30;            // cuts counted before a code is offered
const FADE_OVER = 60, FADE = 0.8;
const MAX_SAVED = 8;
const HONOR = 40;               // for a match won, once per shadow and day
const ROUND_T = 3.2, MATCH_T = 5;
const KICK_CD = [8, 6, 4, 2.5];

export const BOUNDS = {
  aggr: [0.8, 1.3], windMul: [0.85, 1.15], block: [0.12, 0.78], deflect: [0, 0.45], dodge: [0.05, 0.3], sum: 0.95,
  combo: [1, 4], heavy: [0, 0.4], open: [0.4, 1.6], posture: 1.25,
};

const int = (v, hi, def = 0) => (Number.isFinite(v) ? Math.min(hi, Math.max(0, Math.round(v))) : def);
const num = (v, hi = 1e6) => (Number.isFinite(v) && v > 0 ? Math.min(hi, v) : 0);
const one = (list, v) => (list.includes(v) ? v : list[0]);

/** Letters only, twelve at most, written as a name ('Kojirō'). '' when nothing is left. */
export function cleanName(s) {
  if (typeof s !== 'string') return '';
  let out = '';
  for (const ch of s.slice(0, 64).normalize('NFC').toUpperCase()) {
    let c = ch;
    if (LETTERS.indexOf(c) < 1) c = ch.normalize('NFD')[0] || '';        // (é → E; what is no letter of ours even then is dropped)
    if (c.length === 1 && LETTERS.indexOf(c) >= 1) out += c;
    if (out.length >= NAME_MAX) break;
  }
  return out ? out[0] + out.slice(1).toLowerCase() : '';
}

/** Any object → a profile with every value where it belongs. */
export function clean(p) {
  const o = p && typeof p === 'object' ? p : {};
  const out = {
    v: 1, name: cleanName(o.name) || 'Kage', weapon: one(WEAPON_CODE, o.weapon), skin: one(SKIN_CODE, o.skin), school: one(SCHOOL_CODE, o.school),
    cuts: CUTS.map((_, i) => int(Array.isArray(o.cuts) ? o.cuts[i] : NaN, 7)),
  };
  for (const [k, bits] of SCALARS) out[k] = int(o[k], (1 << bits) - 1);
  if (o.forge && typeof o.forge === 'object') out.forge = o.forge;
  return out;
}

/** The numbers an opponent gets from a (clean) profile. */
export function traits(p) {
  const B = BOUNDS, a = p.aggr / 7;
  const dodge = B.dodge[0] + (B.dodge[1] - B.dodge[0]) * p.dodge / 7;
  let block = B.block[0] + (B.block[1] - B.block[0]) * p.guard / 7;
  if (block + dodge > B.sum) block = B.sum - dodge;
  return {
    aggr: B.aggr[0] + (B.aggr[1] - B.aggr[0]) * a, windMul: B.windMul[1] - (B.windMul[1] - B.windMul[0]) * a,
    block, dodge, deflect: B.deflect[1] * p.deflect / 7, combo: 1 + p.combo, heavy: B.heavy[1] * p.heavy / 7,
    open: B.open[1] - (B.open[1] - B.open[0]) * p.opener / 3, kickCd: KICK_CD[p.kick], posture: B.posture,
  };
}

function checksum(sym, n) {
  let h = 7;
  for (let i = 0; i < n; i++) h = (h * 31 + sym[i] + 1) % PRIME;
  return h;
}

export function encode(profile) {
  const p = clean(profile), bits = [];
  const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); };
  put(p.v, 2); put(WEAPON_CODE.indexOf(p.weapon), 3); put(SKIN_CODE.indexOf(p.skin), 3); put(SCHOOL_CODE.indexOf(p.school), 3);
  for (const c of p.cuts) put(c, 3);
  for (const [k, n] of SCALARS) put(p[k], n);
  put(0, 1);
  const sym = [];
  for (let i = 0; i < DATA; i++) { let v = 0; for (let j = 0; j < 5; j++) v = v * 2 + bits[i * 5 + j]; sym.push(v); }
  for (const ch of p.name.toUpperCase()) sym.push(LETTERS.indexOf(ch));
  const h = checksum(sym, sym.length);
  sym.splice(DATA, 0, h >> 10, (h >> 5) & 31, h & 31);
  let s = '';
  for (let i = 0; i < sym.length; i++) s += (i % 4 === 0 ? '-' : '') + ALPHA[sym[i]];
  return 'KAGE' + s;
}

export function decode(code) {
  if (typeof code !== 'string' || code.length > 96) return null;
  const s = code.toUpperCase().replace(/[\s-]/g, '');
  if (!s.startsWith('KAGE')) return null;
  const n = s.length - 4;
  if (n < DATA + SUM + 1 || n > DATA + SUM + NAME_MAX) return null;
  const sym = [];
  for (let i = 4; i < s.length; i++) { const v = ALPHA.indexOf(s[i]); if (v < 0) return null; sym.push(v); }
  const h = (sym[DATA] << 10) | (sym[DATA + 1] << 5) | sym[DATA + 2];
  sym.splice(DATA, SUM);
  if (h !== checksum(sym, sym.length)) return null;
  let at = 0;
  const take = (bits) => { let v = 0; for (let i = 0; i < bits; i++, at++) v = v * 2 + ((sym[Math.floor(at / 5)] >> (4 - at % 5)) & 1); return v; };
  if (take(2) !== 1) return null;                                   // (a code of another version)
  const weapon = WEAPON_CODE[take(3)], skin = SKIN_CODE[take(3)], school = SCHOOL_CODE[take(3)];
  if (!weapon || !skin || !school) return null;
  const p = { v: 1, name: '', weapon, skin, school, cuts: CUTS.map(() => take(3)) };
  for (const [k, bits] of SCALARS) p[k] = take(bits);
  if (take(1) !== 0) return null;
  let name = '';
  for (let i = DATA; i < sym.length; i++) { if (sym[i] < 1) return null; name += LETTERS[sym[i]]; }
  p.name = cleanName(name);
  return p.name.length === name.length ? p : null;
}

// ---- how a profile reads in words
const LOVES = ['liebt Schulterhiebe', 'liebt Schulterhiebe', 'liebt Scheitelhiebe', 'liebt Querhiebe', 'liebt Querhiebe', 'liebt steigende Hiebe', 'liebt Feger', 'liebt Stiche', 'liebt Drehhiebe'];
export function describe(p) {
  const out = [p.aggr >= 5 ? 'aggressiv' : p.aggr <= 2 ? 'abwartend' : 'ausgewogen'];
  if (p.guard >= 4) out.push(p.deflect >= 4 ? 'wehrt viel ab' : 'blockt viel');
  else if (p.dodge >= 4) out.push('weicht viel aus');
  else if (p.guard + p.dodge <= 3) out.push('offene Deckung');
  let sum = 0, top = 0;
  const by = {};
  for (let i = 0; i < CUTS.length; i++) { sum += p.cuts[i]; by[LOVES[i]] = (by[LOVES[i]] || 0) + p.cuts[i]; }
  let love = '';
  for (const k in by) if (by[k] > top) { top = by[k]; love = k; }
  if (p.heavy >= 5) out.push('liebt schwere Hiebe');
  else if (sum > 0) out.push(top / sum >= 0.28 ? love : 'vielseitig');
  if (p.combo >= 2) out.push('lange Ketten');
  else if (p.kick >= 2) out.push('tritt gern');
  return out.join(' · ');
}

// ---- shadows that are always there
const BUILTIN = [
  // two swords, always coming forward, long chains
  { name: 'Musashi', weapon: 'katana', skin: 'ronin', school: 'niten', cuts: [7, 6, 3, 4, 2, 2, 1, 2, 1], heavy: 1, aggr: 7, opener: 3, combo: 3, deflect: 3, guard: 4, dodge: 2, kick: 2 },
  // the long sword, waiting: he deflects and answers with one cut that is meant
  { name: 'Kojirō', weapon: 'nodachi', skin: 'kranich', school: 'muso', cuts: [3, 2, 7, 5, 2, 6, 0, 1, 0], heavy: 5, aggr: 2, opener: 0, combo: 0, deflect: 6, guard: 6, dodge: 1, kick: 0 },
  // the glaive: thrusts and sweeps from far out, never where the blow lands
  { name: 'Tomoe', weapon: 'naginata', skin: 'samurai', school: 'hozoin', cuts: [1, 0, 2, 3, 2, 0, 6, 7, 2], heavy: 0, aggr: 4, opener: 2, combo: 1, deflect: 2, guard: 2, dodge: 7, kick: 1 },
].map((p) => { const profile = clean(p), code = encode(profile); return { key: code, code, profile, kind: 'builtin' }; });

/** A dark, colourless turn of an outfit. */
function dim(hex) {
  if (hex == null) return hex;
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255, l = 0.3 * r + 0.59 * g + 0.11 * b;
  const f = (c, t) => Math.min(255, Math.round((c * 0.25 + l * 0.75) * 0.4 + t));
  return (f(r, 4) << 16) | (f(g, 4) << 8) | f(b, 12);
}
function shadowStyle(skin) {
  const st = { ...skin, key: 'shadow-' + skin.key, skin: 0x5e5a66, hair: 0x07070a };
  for (const k of ['cloth', 'hakama', 'armor', 'lace', 'trim', 'menpo', 'sashimono']) if (skin[k] != null) st[k] = dim(skin[k]);
  delete st.locked;
  return st;
}

const noCounts = () => ({ n: 0, cuts: CUTS.map(() => 0), heavy: 0, deflect: 0, block: 0, slip: 0, dodge: 0, hit: 0, kick: 0, open: 0, fights: 0, time: 0, chainSum: 0, chains: 0, weapons: WEAPON_CODE.map(() => 0) });
const noData = () => ({ name: 'Kage', c: noCounts(), saved: [], score: {}, pick: null, paid: { day: '', keys: [] } });

/** Everything kept between visits. Whatever is missing or broken in storage is simply not there. */
function read() {
  const d = noData();
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* no storage, or not what was written: start empty */ }
  if (!s || typeof s !== 'object') return d;
  d.name = cleanName(s.name) || 'Kage';
  const c = s.c;
  if (c && typeof c === 'object') {
    for (const k in d.c) {
      if (Array.isArray(d.c[k])) { if (Array.isArray(c[k])) for (let i = 0; i < d.c[k].length; i++) d.c[k][i] = num(c[k][i]); } else d.c[k] = num(c[k]);
    }
    // (what cannot be: more of a kind than there were cuts)
    let sum = 0;
    for (const v of d.c.cuts) sum += v;
    d.c.n = Math.min(1e6, sum);
    d.c.heavy = Math.min(d.c.heavy, sum);
  }
  if (Array.isArray(s.saved)) for (const code of s.saved) {
    const p = decode(code);
    if (!p || d.saved.length >= MAX_SAVED) continue;
    const canon = encode(p);
    if (!d.saved.some((e) => e.code === canon) && !BUILTIN.some((e) => e.code === canon)) d.saved.push({ key: canon, code: canon, profile: p, kind: 'saved' });
  }
  const known = (k) => k === 'own' || BUILTIN.some((e) => e.key === k) || d.saved.some((e) => e.key === k);
  if (s.score && typeof s.score === 'object') for (const k in s.score) {
    const v = s.score[k];
    if (known(k) && Array.isArray(v)) d.score[k] = [int(v[0], 9999), int(v[1], 9999)];
  }
  if (typeof s.pick === 'string' && known(s.pick)) d.pick = s.pick;
  if (s.paid && typeof s.paid === 'object' && typeof s.paid.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(s.paid.day) && Array.isArray(s.paid.keys)) {
    d.paid.day = s.paid.day;
    for (const k of s.paid.keys) if (typeof k === 'string' && k.length <= 48 && d.paid.keys.length < 32) d.paid.keys.push(k);
  }
  return d;
}

const _p = new THREE.Vector3(), _v = new THREE.Vector3();
const SMOKE = { size: 0.3, grow: 0.55, life: 0.85, alpha: 0.34, color: 0x08070d, grav: -0.25, drag: 1.4 };
const GLOW = { size: 0.16, grow: -0.1, life: 0.6, alpha: 0.2, color: 0x6a4cff, grav: -0.5, drag: 1 };

export class Shadow {
  constructor(game) {
    this.game = game;
    this.key = 'shadow';
    this.modes = {
      shadow: {
        name: 'Schatten-Duell', call: 'SCHATTEN-DUELL',
        card: { glyph: '影', title: 'Schatten-Duell', text: 'Tritt gegen den Schatten eines anderen Spielers an – oder gegen deinen eigenen. Zwei gewonnene Runden entscheiden.' },
      },
    };
    this.data = read();
    this.styles = {};
    for (const k of SKIN_CODE) if (SKINS[k]) this.styles[k] = shadowStyle(SKINS[k]);
    this.out = [];              // shadows in the yard right now
    this.foe = null;            // the one this mode put there
    this.entryNow = null;       // ... and whose shadow he is
    this.score = [0, 0];
    this.round = 1;
    this.overT = 0;
    this.decided = false;
    this.matchOver = false;
    this.fresh = true;          // the next round opens a new match
    this.drawPending = false;
    this.dirty = false;
    this.engT = 0;              // seconds left that count as "in a fight"
    this.opened = false;
    this.chain = 0;
    this.lastSwing = -9;
    this.kicking = false;
    this.hudText = '';
    this.resText = '';
  }

  // ------------------------------------------------------------------ for other features
  encode(profile) { return encode(profile); }
  decode(code) { return decode(code); }
  describe(profile) { return describe(clean(profile)); }
  traits(profile) { return traits(clean(profile)); }

  /** Enough cuts counted for the profile to mean something. */
  get ready() { return this.data.c.n >= MIN_CUTS; }

  /** The player as a profile, from what was counted so far. */
  get own() {
    const g = this.game, c = this.data.c, p = { name: this.data.name, cuts: CUTS.map(() => 0) };
    let wi = 0, top = 0;
    for (let i = 1; i < c.weapons.length; i++) if (c.weapons[i] > c.weapons[wi]) wi = i;
    p.weapon = c.n > 0 ? WEAPON_CODE[wi] : g.player?.weapon?.def.key;
    p.skin = g.skin;
    p.school = g.schools?.active;
    for (const v of c.cuts) top = Math.max(top, v);
    if (top > 0) for (let i = 0; i < CUTS.length; i++) p.cuts[i] = Math.round(7 * c.cuts[i] / top);
    const n = Math.max(1, c.n);
    p.heavy = 7 * Math.min(1, c.heavy / n / 0.5);
    p.aggr = c.time > 5 ? 7 * Math.min(1, Math.max(0, (c.n / (c.time / 60) - 6) / 24)) : 3;
    p.opener = c.fights > 0 ? 3 * Math.min(1, c.open / c.fights) : 1;
    p.combo = c.chains > 0 ? c.chainSum / c.chains - 1 : 0;
    const met = c.deflect + c.block + c.slip, all = met + c.dodge + c.hit;
    p.guard = all > 0 ? 7 * met / all : 3;
    p.dodge = all > 0 ? 7 * c.dodge / all : 1;
    p.deflect = met > 0 ? 7 * (c.deflect + c.slip) / met : 2;
    const ks = c.kick / (n + c.kick);
    p.kick = ks < 0.02 ? 0 : ks < 0.08 ? 1 : ks < 0.18 ? 2 : 3;
    const spec = g.forge?.spec;
    if (spec && typeof spec === 'object') { try { const t = JSON.stringify(spec); if (t.length <= 600) p.forge = JSON.parse(t); } catch { /* not something to keep */ } }
    return clean(p);
  }

  get saved() {
    return this.data.saved.map((e) => ({ key: e.key, code: e.code, profile: e.profile, wins: this.data.score[e.key]?.[0] || 0, losses: this.data.score[e.key]?.[1] || 0 }));
  }

  /** Everyone there is to fight: the player's own shadow, the ones that are always there, the ones he keeps. */
  entries() {
    const own = this.own;
    return [{ key: 'own', code: this.ready ? encode(own) : '', profile: own, kind: 'own' }, ...BUILTIN, ...this.data.saved];
  }
  entry(key) { return this.entries().find((e) => e.key === key) || null; }

  /** Whom the mode puts in the yard: the one chosen, or (nobody chosen, or his own shadow without enough behind it) the first of the fixed ones. */
  current() {
    const e = this.data.pick ? this.entry(this.data.pick) : null;
    return e && (e.kind !== 'own' || this.ready) ? e : BUILTIN[0];
  }

  /** Put a shadow into the yard (at `pos`, or wherever opponents arrive). Returns the fighter. */
  spawn(profile, pos = null) {
    if (typeof profile === 'boolean' || profile === undefined) return this.fill(!!profile);      // (the seam asking the mode's owner to fill the yard)
    const g = this.game, p = clean(profile), T = traits(p);
    const style = this.styles[p.skin] || this.styles.ronin;
    const type = {
      ...TYPES.ronin, key: 'shadow', name: p.name, weapons: [WEAPONS[p.weapon] ? p.weapon : 'katana'], styles: [style],
      aggr: [T.aggr, T.aggr], block: [T.block, T.block], deflect: T.deflect, posture: T.posture, combo: T.combo, windMul: T.windMul,
      heavy: T.heavy, rank: 2, courage: 1,
    };
    const k = g.spawnFighter(1, 'shadow', pos, type);
    // (whatever the mode he is called into adds for its waves: a shadow is exactly his profile)
    k.brain.aggr = T.aggr; k.brain.blockSkill = T.block; k.brain.cooldown = T.open;
    k.postureMax = T.posture;
    k.shadow = p; k.shadowT = T; k.shadowSum = 0; k.shadowEmit = 0; k.shadowTag = null;
    for (const c of p.cuts) k.shadowSum += c;
    g.schools?.applyTo?.(k, p.school);
    if (p.forge && typeof g.forge?.applyTo === 'function') { try { g.forge.applyTo(k, p.forge); } catch { /* another feature's data: never this one's fall */ } }
    this.out.push(k);
    return k;
  }

  // ------------------------------------------------------------------ hooks: an opponent's mind
  /** Which cut a shadow begins: drawn by the weights of his profile. */
  aiCut(brain) {
    const k = brain.k, p = k.shadow;
    if (!p || !(k.shadowSum > 0) || k.mountH > 0) return undefined;
    let r = Math.random() * k.shadowSum;
    for (let i = 0; i < CUTS.length; i++) { r -= p.cuts[i]; if (r < 0) return CUTS[i]; }
    return undefined;
  }

  /** How likely he steps out of a blow he sees coming. */
  aiDodge(chance, k) { return k.shadowT ? k.shadowT.dodge : chance; }

  // ------------------------------------------------------------------ hooks: counting the player's style
  records() { const m = this.game.mode; return m !== 'training' && m !== 'tutorial' && m !== 'versus'; }
  touch() { this.dirty = true; this.engT = 4; }

  swing(k, heavy) {
    const g = this.game, P = g.player;
    if (!this.records()) return;
    if (!this.opened && (k === P || (k.team === 1 && k.brain?.target === P))) { this.opened = true; this.data.c.fights++; if (k === P) this.data.c.open++; this.touch(); }
    if (k !== P) return;
    const slot = SLOT[g.ctl.runner.a?.name], c = this.data.c;
    if (slot === undefined) return;
    c.cuts[slot]++; c.n++;
    if (heavy) c.heavy++;
    const w = WEAPON_CODE.indexOf(P.weapon?.def.key);
    if (w >= 0) c.weapons[w]++;
    if (g.time - this.lastSwing < 1.4) this.chain++;
    else { this.closeChain(); this.chain = 1; }
    this.lastSwing = g.time;
    this.touch();
  }

  closeChain() {
    if (this.chain > 0) { this.data.c.chainSum += this.chain; this.data.c.chains++; }
    this.chain = 0;
  }

  guard(D, A, how) {
    if (!D.isPlayer || !this.records()) return;
    const c = this.data.c;
    if (how === 'deflect') c.deflect++; else if (how === 'slip') c.slip++; else c.block++;
    this.touch();
  }

  dodge(k, perfect) {
    if (!k.isPlayer || perfect || !this.records() || k.state !== 'active') return;      // (a perfect one is told twice: counted the first time)
    const g = this.game, kp = k.core.position, npcs = g.npcs;
    for (let i = 0; i < npcs.length; i++) {
      const e = npcs[i];
      if (e.team === k.team || e.state !== 'active' || !e.atk || e.atk.phase === 'recover' || !e.weapon?.attached) continue;
      const ep = e.core.position;
      if (Math.hypot(ep.x - kp.x, ep.z - kp.z) > e.weapon.def.reach + 2) continue;
      this.data.c.dodge++;
      this.touch();
      return;
    }
  }

  hit(k, attacker, sev) {
    if (!k.isPlayer || !attacker || !(sev > 0.03) || !this.records()) return;
    this.data.c.hit++;
    this.touch();
  }

  down() { this.settle(); }

  /** A fight is over: close what was open, let old habits fade, keep it. */
  settle() {
    this.closeChain();
    if (!this.dirty) return;
    const c = this.data.c;
    if (c.n > FADE_OVER) {
      for (const k in c) { if (Array.isArray(c[k])) for (let i = 0; i < c[k].length; i++) c[k][i] *= FADE; else c[k] *= FADE; }
    }
    this.save();
  }

  // ------------------------------------------------------------------ hooks: the mode
  enter() {
    this.score[0] = this.score[1] = 0;
    this.round = 1; this.matchOver = false; this.fresh = true;
    this.hud?.classList.add('show');
  }

  leave() {
    this.hud?.classList.remove('show');
    this.foe = null; this.entryNow = null;
    this.overT = 0; this.decided = false; this.drawPending = false;
    this.setResult('');
  }

  reset() {
    this.out.length = 0;
    this.foe = null;
    this.overT = 0; this.decided = false; this.drawPending = false;
    this.opened = false; this.kicking = false; this.engT = 0;
    this.lastSwing = -9;
    this.settle();
  }

  /** The mode's own yard: the chosen shadow, alone. */
  fill(first) {
    const g = this.game;
    if (!first) return;
    const e = this.current();
    if (this.fresh || this.matchOver || e.key !== this.entryNow?.key) { this.score[0] = this.score[1] = 0; this.round = 1; this.matchOver = false; this.fresh = false; this.setResult(''); }
    this.entryNow = e;
    this.foe = this.spawn(e.profile, new THREE.Vector3(0, 0, -3));
    this.drawPending = !!g.settings.standoff;
    this.showScore();
    g.callout(this.round === 1 ? 'SCHATTEN-DUELL' : `RUNDE ${this.round}`, null, 'crit');
    g.audio.taiko(0.7);
  }

  record() {
    const e = this.data.pick ? this.entry(this.data.pick) : null;
    if (!e) return 'Wähle einen Schatten';
    const s = this.data.score[e.key];
    return `Gegner: ${e.profile.name}${s ? ` · Du ${s[0]} : ${s[1]}` : ''}`;
  }

  update(dt, liveDt) {
    const g = this.game, P = g.player, out = this.out;
    if (this.engT > 0 && dt > 0) { this.engT -= dt; this.data.c.time += dt; }
    // a kick has no hook of its own: seen as it begins
    const kick = P.kickT > 0;
    if (kick !== this.kicking) { this.kicking = kick; if (kick && this.records()) { this.data.c.kick++; this.touch(); } }
    for (let i = out.length - 1; i >= 0; i--) {
      const k = out[i];
      if (k.disposed) { out.splice(i, 1); continue; }
      if (k.labelEl !== k.shadowTag) this.tag(k);
      if (dt <= 0 || k.state !== 'active') continue;
      if (k.brain.kickCd > k.shadowT.kickCd) k.brain.kickCd = k.shadowT.kickCd;
      k.shadowEmit -= dt;
      if (k.shadowEmit > 0) continue;
      k.shadowEmit = 0.09;
      // what he stands in: dark smoke creeping out from under his feet, a glimmer in it now and then
      const cp = k.core.position, a = Math.random() * 6.283, r = 0.1 + Math.random() * 0.3;
      _p.set(cp.x + Math.sin(a) * r, (k.groundY || 0) + 0.06 + Math.random() * 0.1, cp.z + Math.cos(a) * r);
      _v.set(Math.sin(a) * 0.25, 0.15 + Math.random() * 0.3, Math.cos(a) * 0.25);
      g.effects.mist.emit(_p, _v, SMOKE);
      if (Math.random() < 0.3) { _p.y += 0.12; _v.y += 0.4; g.effects.glow.emit(_p, _v, GLOW); }
    }
    if (g.mode !== 'shadow') return;
    const foe = this.foe;
    if (this.drawPending && liveDt > 0 && g.started && g.input.locked) {
      this.drawPending = false;
      if (foe && !foe.disposed && g.kills === 0 && !this.decided) g.standoff.start(foe);
    }
    if (!foe) return;
    if (this.overT > 0) {
      this.overT -= liveDt;
      if (this.overT <= 0) g.resetArena();          // (the next round, or a new match: see spawn)
      return;
    }
    if (this.decided) return;
    const down1 = P.dead || (P.state === 'ragdoll' && !P.inj.canStand);
    const down2 = foe.dead || foe.counted || foe.disposed;
    if (down1 || down2) this.decide(down1, down2);
  }

  /** A round is over. */
  decide(down1, down2) {
    const g = this.game, s = this.score, e = this.entryNow;
    this.decided = true;
    g.standoff.cancel();
    if (down1 && down2) { this.overT = ROUND_T; g.callout('UNENTSCHIEDEN', null, 'crit'); g.audio.taiko(0.7); return; }
    s[down2 ? 0 : 1]++;
    const won = s[0] >= 2, lost = s[1] >= 2;
    if (!won && !lost) {
      this.round++;
      this.overT = ROUND_T;
      g.callout(down2 ? 'RUNDE AN DICH' : 'RUNDE AN DEN SCHATTEN', null, down2 ? 'parry' : 'crit');
      g.audio.taiko(0.7);
      this.showScore();
      return;
    }
    // the match is decided: the score against this shadow, and honour for a win (once a day for each)
    this.matchOver = true;
    this.overT = MATCH_T;
    const sc = this.data.score[e.key] || (this.data.score[e.key] = [0, 0]);
    sc[won ? 0 : 1] = Math.min(9999, sc[won ? 0 : 1] + 1);
    let got = 0;
    if (won) {
      const paid = this.data.paid, day = dateKey();
      if (paid.day !== day) { paid.day = day; paid.keys.length = 0; }
      if (!paid.keys.includes(e.key) && paid.keys.length < 32) {
        paid.keys.push(e.key);
        const before = g.progress.honor;
        g.progress.earn(HONOR);
        got = g.progress.honor - before;
      }
    }
    this.dirty = true;
    this.save();
    g.callout(won ? 'SIEG ÜBER DEN SCHATTEN' : 'DER SCHATTEN SIEGT', null, won ? 'parry' : 'crit');
    g.audio.taiko(1);
    this.showScore();
    this.setResult(won ? 'Sieg' : 'Niederlage', got);
    g.front?.refresh();
    if (g.menu?.open) this.refresh();
  }

  // ------------------------------------------------------------------ what is kept
  save() {
    this.dirty = false;
    const d = this.data;
    try { localStorage.setItem(KEY, JSON.stringify({ name: d.name, c: d.c, saved: d.saved.map((e) => e.code), score: d.score, pick: d.pick, paid: d.paid })); } catch { /* no storage: lasts for this visit only */ }
  }

  load() { this.data = read(); this.dirty = false; this.refresh(); }

  wipe() {
    this.data = noData();
    this.dirty = false; this.chain = 0;
    try { localStorage.removeItem(KEY); } catch { /* no storage: nothing was kept anyway */ }
    this.fresh = true;
    this.refresh();
  }

  /** Keep a friend's shadow. Returns '' or why not. */
  add(code) {
    const p = decode(code), d = this.data;
    if (!p) return 'Code ungültig';
    const canon = encode(p);
    if (d.saved.some((e) => e.code === canon) || BUILTIN.some((e) => e.code === canon)) return 'Schon gespeichert';
    if (d.saved.length >= MAX_SAVED) return 'Liste voll – lösche zuerst einen Schatten';
    d.saved.push({ key: canon, code: canon, profile: p, kind: 'saved' });
    this.save();
    this.refresh();
    return '';
  }

  remove(key) {
    const d = this.data, i = d.saved.findIndex((e) => e.key === key);
    if (i < 0) return false;
    d.saved.splice(i, 1);
    delete d.score[key];
    if (d.pick === key) d.pick = null;
    this.save();
    this.refresh();
    this.game.front?.refresh();
    return true;
  }

  rename(name) {
    const n = cleanName(name) || 'Kage';
    if (n === this.data.name) return n;
    this.data.name = n;
    this.save();
    this.refresh();
    return n;
  }

  /** Choose whom to fight and begin. */
  fight(key) {
    const g = this.game, e = this.entry(key);
    if (!e || (e.kind === 'own' && !this.ready)) return false;
    this.data.pick = key;
    this.fresh = true;
    this.save();
    g.menu?.toggle(false);
    g.play('shadow');
    return true;
  }

  // ------------------------------------------------------------------ the page
  ui() {
    const g = this.game, card = g.menu?.el.querySelector('.card');
    if (card) {
      const box = this.box = document.createElement('div');
      box.id = 'shadow';
      box.innerHTML = '<h2>Schatten <span id="shadow-count"></span></h2>'
        + '<p class="hint">Das Spiel lernt, wie du kämpfst, und packt es in einen Code. Wer ihn eingibt, tritt gegen deinen Schatten an – und du gegen seinen.</p>'
        + '<div class="sh-own"><label><span>Name deines Schattens</span><input id="shadow-name" type="text" maxlength="12" spellcheck="false" autocomplete="off"></label>'
        + '<div class="sh-code"><input id="shadow-code" type="text" readonly spellcheck="false"><button id="shadow-copy" type="button">Kopieren</button><span id="shadow-copied"></span></div>'
        + '<p id="shadow-wait"></p><p id="shadow-style"></p></div>'
        + '<div class="sh-add"><label><span>Code eines Freundes</span><input id="shadow-in" type="text" maxlength="60" spellcheck="false" autocomplete="off"></label>'
        + '<button id="shadow-add" type="button" disabled>Speichern</button><span id="shadow-msg"></span></div>'
        + '<div id="shadow-list"></div>';
      card.insertBefore(box, card.querySelector('#menu-wipe')?.parentNode || null);
      const $ = (id) => box.querySelector('#' + id);
      this.el = { count: $('shadow-count'), name: $('shadow-name'), code: $('shadow-code'), copy: $('shadow-copy'), copied: $('shadow-copied'), wait: $('shadow-wait'),
        style: $('shadow-style'), input: $('shadow-in'), add: $('shadow-add'), msg: $('shadow-msg'), list: $('shadow-list'), codeRow: box.querySelector('.sh-code') };
      // (what is typed here is not for the game: its keys would switch things, and Backspace would not delete)
      for (const inp of [this.el.name, this.el.input, this.el.code]) for (const ev of ['keydown', 'keyup']) inp.addEventListener(ev, (e) => e.stopPropagation());
      this.el.name.addEventListener('change', () => { this.el.name.value = this.rename(this.el.name.value); });
      this.el.input.addEventListener('input', () => this.validate());
      this.el.add.addEventListener('click', () => {
        const why = this.add(this.el.input.value);
        if (!why) this.el.input.value = '';
        this.validate(why);
      });
      this.el.copy.addEventListener('click', () => this.copy());
      this.el.list.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-act]');
        if (!b) return;
        g.audio.init?.();
        if (b.dataset.act === 'fight') this.fight(b.dataset.key); else this.remove(b.dataset.key);
      });
    }
    // the mode's card: with nobody chosen yet it opens the list instead of the yard
    document.getElementById('mode-cards')?.addEventListener('click', (e) => {
      if (!e.target.closest?.('.mode-card[data-mode="shadow"]') || this.data.pick) return;
      e.stopPropagation();
      this.open();
    }, true);
    const hud = this.hud = document.createElement('div');
    hud.id = 'shadow-hud';
    hud.innerHTML = '<div><i>影</i><b class="n"></b><span class="r"></span><span class="s"></span></div><em><span class="w"></span><span class="h"></span></em>';
    this.hudEl = { name: hud.querySelector('.n'), round: hud.querySelector('.r'), score: hud.querySelector('.s'), res: hud.querySelector('em'), won: hud.querySelector('.w'), honor: hud.querySelector('.h') };
    document.body.appendChild(hud);
    this.refresh();
  }

  /** The dōjō, at the shadows. */
  open() {
    const g = this.game;
    g.menu.toggle(true);
    this.box?.scrollIntoView?.({ block: 'start' });
  }

  /** The dōjō was refreshed (it does that whenever it opens, and when honour changes). */
  menu() { if (this.game.menu?.open) this.refresh(); }

  /** The friend's code as typed so far: what it is, and whether it can be kept. */
  validate(said) {
    const el = this.el, text = el.input.value.trim();
    const p = text ? decode(text) : null;
    let msg = said || '', ok = false;
    if (!said && text) {
      if (!p) msg = 'Code ungültig';
      else {
        const canon = encode(p), d = this.data;
        if (d.saved.some((e) => e.code === canon) || BUILTIN.some((e) => e.code === canon)) msg = 'Schon gespeichert';
        else if (d.saved.length >= MAX_SAVED) msg = 'Liste voll – lösche zuerst einen Schatten';
        else { ok = true; msg = `${p.name} · ${WEAPONS[p.weapon].name} · ${describe(p)}`; }
      }
    }
    el.add.disabled = !ok;
    if (msg !== this.lastMsg) { el.msg.textContent = msg; this.lastMsg = msg; }
    el.msg.classList.toggle('bad', !ok && !!msg);
  }

  copy() {
    const el = this.el, code = el.code.value;
    if (!code) return;
    const say = (t) => { el.copied.textContent = t; this.lastCopied = t; };
    const byHand = () => {
      // no clipboard to write to: mark the text, so that one key press copies it
      el.code.focus(); el.code.select();
      let done = false;
      try { done = document.execCommand?.('copy') === true; } catch { /* not allowed: it stays marked */ }
      say(done ? 'Kopiert' : 'Markiert – jetzt kopieren');
    };
    try {
      const w = navigator.clipboard?.writeText;
      if (!w) { byHand(); return; }
      w.call(navigator.clipboard, code).then(() => say('Kopiert'), byHand);
    } catch { byHand(); }
  }

  /** The section in the dōjō (only written when something in it changed). */
  refresh() {
    const el = this.el;
    if (!el) return;
    const d = this.data, own = this.own, ready = this.ready, code = ready ? encode(own) : '';
    if (el.name.value !== d.name && document.activeElement !== el.name) el.name.value = d.name;
    if (el.code.value !== code) { el.code.value = code; if (this.lastCopied) { el.copied.textContent = ''; this.lastCopied = ''; } }
    el.codeRow.classList.toggle('off', !ready);
    const wait = ready ? '' : `Kämpfe noch ein wenig … (${Math.floor(d.c.n)} / ${MIN_CUTS} Hiebe)`;
    if (wait !== this.lastWait) { el.wait.textContent = wait; this.lastWait = wait; }
    const style = ready ? describe(own) : '';
    if (style !== this.lastStyle) { el.style.textContent = style; this.lastStyle = style; }
    const count = `· ${d.saved.length} / ${MAX_SAVED} gespeichert`;
    if (count !== this.lastCount) { el.count.textContent = count; this.lastCount = count; }
    let html = '';
    for (const e of this.entries()) {
      const p = e.profile, s = d.score[e.key], can = e.kind !== 'own' || ready;
      const who = e.kind === 'own' ? `<b>${p.name} <span>dein eigener Schatten</span></b>` : `<b>${p.name}</b>`;
      html += `<div class="sh${d.pick === e.key ? ' on' : ''}${e.kind === 'own' ? ' own' : ''}"><i>影</i><div>${who}`
        + `<span>${WEAPONS[p.weapon].name} · ${can ? describe(p) : 'noch zu wenig gekämpft'}</span>`
        + `<span class="sc">${s ? `Du ${s[0]} : ${s[1]}` : 'noch kein Duell'}</span></div>`
        + `<button type="button" data-act="fight" data-key="${e.key}"${can ? '' : ' disabled'}>Duell</button>`
        + (e.kind === 'saved' ? `<button type="button" data-act="del" data-key="${e.key}">Löschen</button>` : '') + '</div>';
    }
    if (html !== this.lastHtml) { el.list.innerHTML = html; this.lastHtml = html; }
    this.validate();
  }

  /** The line under the bar while the mode runs: who, which round, how it stands. */
  showScore() {
    const h = this.hudEl, e = this.entryNow;
    if (!h || !e) return;
    const text = `${e.profile.name}|${this.round}|${this.score[0]}|${this.score[1]}`;
    if (text === this.hudText) return;
    this.hudText = text;
    h.name.textContent = e.profile.name;
    h.round.textContent = `Runde ${this.round}`;
    h.score.textContent = `Du ${this.score[0]} : ${this.score[1]}`;
  }

  setResult(text, honor = 0) {
    const h = this.hudEl, key = text + '|' + honor;
    if (!h || key === this.resText) return;
    this.resText = key;
    h.won.textContent = text;
    h.honor.textContent = honor > 0 ? `+${honor} Ehre` : '';
    h.res.classList.toggle('show', !!text);
  }

  /** His name tag: the sign of a shadow before the name. */
  tag(k) {
    const el = k.shadowTag = k.labelEl;
    if (!el) return;
    el.classList.add('shadow');
    const nm = el.querySelector('.nm');
    if (nm) nm.innerHTML = `<b>影</b>${k.shadow.name}`;
  }

  prewarm(group) {
    // every outfit a shadow can wear, modelled and painted now (the same shaders as anyone's: only colours differ)
    for (const k in this.styles) { const { parts } = buildParts(this.styles[k]); for (const n in parts) group.add(parts[n]); }
  }
}
