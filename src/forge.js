// The swordsmith: the player builds a blade of their own. Four measures (length, weight, curvature, grip)
// become a complete weapon definition on top of the katana, and because a blade is a real rigid body
// held by a PD drive, it then really handles differently. Everything in the middle is exactly the katana.
//
// For other features:
//   game.forge.def             the player's forged weapon definition (WEAPONS.forged), or null
//   game.forge.spec            what it was made from: { len, weight, sori, grip, tsuba, ito, name }
//                              (the four measures −1 … 1, small and JSON-serialisable), or null
//   game.forge.defFrom(spec, key?)   a definition from any spec, without touching the player's blade
//   game.forge.install(key, spec)    make WEAPONS[key] from a spec (its own model and shapes: e.g. 'forgedFoe'
//                                    for somebody else's sword in an opponent's hand); do it while the game
//                                    stands still, and before a Weapon with that key exists
//   game.forge.uninstall(key)        take it away again (after the Weapons that used it are disposed of)
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { WEAPONS, buildWeaponModel, forgetWeaponModel } from './weapons.js';
import { MOVESETS } from './combat.js';
import { materials, setGroup } from './physics.js';
import { EN } from './lang-en.js';

const STORE = 'vibesamurai.forge';
export const FORGE_COST = 60;                 // honour for every forging after the first
const NAME_MAX = 18;
const DEFAULT_NAME = 'Eigene Klinge';
const MEASURES = ['len', 'weight', 'sori', 'grip'];
/** How far the sliders reach: the blade is 1.25× longer / heavier at one end, the grip 1.35× longer. */
const SPAN = { len: 1.25, weight: 1.25, grip: 1.35 };
export const FORGE_TSUBA = [
  { name: 'Rund', sides: 18, turn: 0 },
  { name: 'Achteck', sides: 8, turn: Math.PI / 8 },
  { name: 'Viereck', sides: 4, turn: Math.PI / 4 },
];
export const FORGE_ITO = [
  { name: 'Karmesin', color: 0x5a1218 },
  { name: 'Indigo', color: 0x1a2a4a },
  { name: 'Schwarz', color: 0x16161c },
  { name: 'Moos', color: 0x2c4226 },
  { name: 'Ocker', color: 0x7a5a1e },
  { name: 'Violett', color: 0x43264e },
];
/**
 * The budget. With every stat as a ratio to the katana, Σ weight · ln(stat) is zero for every blade: what
 * the honest formulas leave over (or short) is taken out of (or put into) how hard the blade bites. So no
 * blade can be at least as good as another one everywhere and better somewhere.
 */
export const FORGE_BUDGET = { reach: 0.6, tempo: 1.4, cut: 1, thrust: 0.5, force: 0.35, control: 0.55 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(clamp(v, -1, 1) * 100) / 100 : 0);
const pickIndex = (v, list) => (Number.isInteger(v) && v >= 0 && v < list.length ? v : 0);

/** A name that is safe wherever it is shown: letters, digits, spaces and a few marks; nothing a page could read as markup. */
export function forgeName(raw) {
  if (typeof raw !== 'string') return '';
  let s = raw.slice(0, 200);
  try { s = s.normalize('NFC'); } catch { /* not a well-formed string: the filter below still holds */ }
  s = s.replace(/[^\p{L}\p{N} '’.\-]/gu, '').replace(/\s+/g, ' ').trim();
  return [...s].slice(0, NAME_MAX).join('').trim();
}

/** Whatever is handed in (a stored object, somebody else's blade, rubbish) → a valid spec. */
export function forgeSpec(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { len: num(r.len), weight: num(r.weight), sori: num(r.sori), grip: num(r.grip), tsuba: pickIndex(r.tsuba, FORGE_TSUBA), ito: pickIndex(r.ito, FORGE_ITO), name: forgeName(r.name) };
}

const sameSpec = (a, b, withName = true) => !!a && !!b && MEASURES.every((k) => a[k] === b[k]) && a.tsuba === b.tsuba && a.ito === b.ito && (!withName || a.name === b.name);

function describe(s) {
  const t = [];
  if (s.len > 0.4) t.push('lang'); else if (s.len < -0.4) t.push('kurz');
  if (s.weight > 0.4) t.push('schwer'); else if (s.weight < -0.4) t.push('leicht');
  if (s.sori > 0.4) t.push('stark gekrümmt'); else if (s.sori < -0.4) t.push('fast gerade');
  if (s.grip > 0.4) t.push('langer Griff'); else if (s.grip < -0.4) t.push('kurzer Griff');
  return t.length ? t.join(' · ') : 'ausgewogen';
}

/**
 * The weapon a spec makes. Ratios to the katana:
 *   longer        → more reach, more weight far from the hands: slower, harder to lead, hits harder
 *   heavier       → more force behind the blow (knock, posture damage), slower, more breath per cut
 *   more curved   → cuts bite deeper and sever sooner, thrusts lose their point
 *   longer grip   → more leverage: better led and more force, but a wider, slower swing and less reach
 * and then the budget (see FORGE_BUDGET) settles how hard it bites.
 */
export function forgeDef(raw, key = 'forged') {
  const s = forgeSpec(raw), B = WEAPONS.katana;
  const L = SPAN.len ** s.len, Wt = SPAN.weight ** s.weight, G = SPAN.grip ** s.grip, c = s.sori, g = s.grip;
  const m = 0.8 * L * Wt + 0.2 * G;               // mass: four fifths of a katana are blade
  const I = m * L ** 1.2;                         // how much there is to swing around the hands
  const reach = (B.reach + B.bladeLen * (L - 1) - 0.05 * g) / B.reach;
  const tempo = I ** -0.3 * 1.04 ** -g;
  const force = m ** 0.9 * 1.08 ** g;
  const control = I ** -0.35 * 1.15 ** g;
  const cutMul = 1 + 0.07 * c, thrustMul = 1 - 0.15 * c;
  let bite = I ** 0.22;
  const W = FORGE_BUDGET;
  const over = W.reach * Math.log(reach) + W.tempo * Math.log(tempo) + W.cut * Math.log(bite * cutMul) + W.thrust * Math.log(bite * thrustMul)
    + W.force * Math.log(force) + W.control * Math.log(control);
  bite *= Math.exp(-over / (W.cut + W.thrust));

  const bladeLen = B.bladeLen * L, gripLen = B.gripLen * G;
  // centre of mass: the katana's, moved by how blade and grip weigh against each other
  const com = (bl, gl, mb, mg) => (mb * 0.4 * bl - mg * 0.5 * gl) / (mb + mg);
  const ycom = clamp(B.ycom + 0.35 * (com(bladeLen, gripLen, 0.8 * L * Wt, 0.2 * G) - com(B.bladeLen, B.gripLen, 0.8, 0.2)), 0.03, 0.16);
  const kp = clamp(B.pd.kp * control ** 0.5, 380, 760), rkp = clamp(B.pd.rkp * control ** 0.8, 260, 640);
  const tsuba = FORGE_TSUBA[s.tsuba];
  return {
    key, name: s.name || DEFAULT_NAME, type: 'sword', forged: true, spec: s,
    curve: 0.03 * (1 + 0.6 * c), bladeLen, bladeW: B.bladeW * Math.sqrt(Wt), gripLen, mass: B.mass * m, ycom,
    // (the damping follows the stiffness, so the hand settles the same way whatever the gains)
    pd: {
      kp, kd: B.pd.kd * Math.sqrt(kp / B.pd.kp), maxF: clamp(B.pd.maxF * Math.sqrt(m), 900, 1450),
      rkp, rkd: B.pd.rkd * Math.sqrt(rkp / B.pd.rkp), maxT: clamp(B.pd.maxT * I ** 0.35 * 1.1 ** g, 150, 330),
    },
    swing: { wind: B.swing.wind / tempo, strike: B.swing.strike / tempo, recover: B.swing.recover / tempo },
    damage: B.damage * bite, cutMul, thrustMul, armorMul: clamp(B.armorMul - 0.08 * s.weight, 1, 1.2),
    knock: B.knock * force ** 1.25, launchUp: B.launchUp * force, postureDmg: B.postureDmg * force ** 0.75,
    reach: B.reach * reach, moveMul: clamp(m ** -0.15, 0.9, 1.1), sever: clamp(B.sever * Wt ** 0.4 * (1 - 0.25 * c), 0.7, 1.4),
    stamina: m ** 0.8, twoHanded: gripLen >= 0.25, ito: FORGE_ITO[s.ito].color, tsubaSides: tsuba.sides, tsubaTurn: tsuba.turn,
    desc: describe(s),
    stats: { reach, tempo, cut: bite * cutMul, thrust: bite * thrustMul, force, control },
  };
}

const STATS = [['reach', 'Reichweite'], ['tempo', 'Tempo'], ['cut', 'Schaden'], ['thrust', 'Stich'], ['force', 'Wucht'], ['control', 'Führung']];
const SLIDERS = [
  ['len', 'Länge', (d) => `${Math.round(d.bladeLen * 100)} cm`],
  ['weight', 'Gewicht', (d) => `${Math.round(d.mass * 100) * 10} g`],
  ['sori', 'Krümmung', (d) => `${Math.round(d.curve * d.bladeLen * 1600)} mm`],
  ['grip', 'Griff', (d) => `${Math.round(d.gripLen * 100)} cm`],
];
const css = (hex) => '#' + hex.toString(16).padStart(6, '0');

export class Forge {
  constructor(game) {
    this.game = game;
    this.key = 'forge';
    this.spec = null;
    this.def = null;
    this.draft = forgeSpec(null);
    this.orphan = false;      // the player lies on the ground holding a blade that no longer exists: swapped at the next reset
    this.ready = false;
    let stored = null;
    try { stored = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch { /* no storage, or not JSON: nothing was forged */ }
    if (stored && typeof stored === 'object' && stored.spec && typeof stored.spec === 'object') {
      this.spec = forgeSpec(stored.spec);
      this.draft = { ...this.spec };
      this.def = this.install('forged', this.spec);
    }
  }

  // ------------------------------------------------------------------ for other features
  defFrom(spec, key = 'forged') { return forgeDef(spec, key); }

  install(key, spec) {
    const def = forgeDef(spec, key);
    forgetWeaponModel(key);
    WEAPONS[key] = def;
    MOVESETS[key] = MOVESETS.katana;
    // (the yard says "<name> nehmen": the name is the player's, the sentence around it is ours)
    const take = `${def.name} nehmen`;
    if (EN[take] === undefined) EN[take] = `take ${def.name}`;
    return def;
  }

  uninstall(key) {
    forgetWeaponModel(key);
    delete WEAPONS[key];
  }

  /**
   * Put a forged blade into somebody else's hand (a shadow fights with the sword of the one it was taken from).
   * The player's own blade is simply shared; another one is built here, which is why this belongs to the moment
   * the yard is filled and never to the middle of a fight.
   */
  applyTo(k, spec) {
    if (!k || !spec || typeof spec !== 'object' || k.state !== 'active') return false;
    const s = forgeSpec(spec);
    let key = 'forged';
    if (!this.def || !sameSpec(s, this.spec)) {
      key = 'forgedFoe';
      if (!this.foe || !sameSpec(s, this.foe)) { this.install(key, s); this.foe = s; }
    }
    k.setWeapon(key);
    return true;
  }

  // ------------------------------------------------------------------ the player's blade
  get holding() { return this.game.player?.weapon?.def.key === 'forged'; }
  /** What forging the draft would cost right now (0: the first one, or only a new name). */
  get cost() { return !this.spec || sameSpec(this.draft, this.spec, false) ? 0 : FORGE_COST; }
  /** Why the draft cannot be forged right now ('' when it can). */
  get refusal() {
    if (this.spec && sameSpec(this.draft, this.spec)) return 'same';
    if (this.holding && this.game.player.state !== 'active') return 'down';
    if (this.game.progress.honor < this.cost) return 'poor';
    return '';
  }

  /** Make the draft the player's blade. */
  forge() {
    const g = this.game;
    this.draft = forgeSpec(this.draft);
    if (this.refusal) return false;
    const cost = this.cost;
    if (cost) { g.progress.honor -= cost; g.progress.store(); }
    this.spec = { ...this.draft };
    try { localStorage.setItem(STORE, JSON.stringify({ spec: this.spec })); } catch { /* no storage: lasts for this visit only */ }
    const held = this.holding;
    this.def = this.install('forged', this.spec);
    this.orphan = false;
    this.show();
    const P = g.player;
    if (held) { P.setWeapon('forged'); P.inj.disarmed = false; g.ctl.runner.cancel(); g.arena.showRack('forged'); g.audio.clank?.(0.5, 0.8); }
    else if (P.state === 'active' && !g.fixedLoadout && g.mode !== 'tutorial') g.setPlayerWeapon('forged');
    else g.audio.clank?.(0.5, 0.8);
    g.menu?.refresh();
    return true;
  }

  /** The stand next to the rack, the button in the bar: there once something was forged, in step with it. */
  show() {
    const g = this.game, def = this.def, rack = g.arena.rack;
    if (this.stand) {
      if (this.slot.mesh) this.stand.remove(this.slot.mesh);
      this.slot.mesh = null;
      const i = rack.slots.indexOf(this.slot);
      if (def) {
        const model = this.slot.mesh = buildWeaponModel(def);
        // lying on the stand, edge up, the grip to the left
        model.rotation.set(0, 0, -Math.PI / 2);
        model.position.set(-0.24 - (def.bladeLen - def.gripLen) * 0.12, 0.845 + def.bladeW * 0.5, 0);
        model.userData.keep = true;
        this.stand.add(model);
        if (i < 0) rack.slots.push(this.slot);
        if (!this.body.world) g.world.addBody(this.body);
      } else {
        if (i >= 0) rack.slots.splice(i, 1);
        if (this.body.world) g.world.removeBody(this.body);
      }
      this.stand.visible = !!def;
      g.arena.showRack(g.player?.weapon?.def.key);
    }
    if (this.button) {
      this.button.hidden = !def;
      if (def) { this.buttonName.textContent = def.name; this.button.title = `${def.name} — ${def.desc}`; }
      this.button.parentElement?.classList.toggle('seven', !!def);
      this.button.classList.toggle('active', this.holding);
      g.fitBar?.();
    }
  }

  /** The forged blade is gone: the katana back into the hand that held it, and its model out of the graphics card. */
  swapOut() {
    const g = this.game, P = g.player;
    if (this.def) { this.orphan = false; return; }
    if (P && this.holding) {
      // (while he lies there with it, the picture of it stays; it goes at the next reset)
      if (P.state !== 'active') { this.orphan = true; return; }
      P.setWeapon('katana');
      P.inj.disarmed = false;
      g.ctl?.runner.cancel();
      g.arena.showRack('katana');
      document.querySelectorAll('#weapon-buttons button').forEach((b) => b.classList.toggle('active', b.dataset.weapon === 'katana'));
    }
    this.orphan = false;
    forgetWeaponModel('forged');
  }

  // ------------------------------------------------------------------ hooks
  wipe() {
    try { localStorage.removeItem(STORE); } catch { /* no storage */ }
    const had = !!this.def;
    this.spec = null; this.def = null;
    this.draft = forgeSpec(null);
    if (had) { delete WEAPONS.forged; this.swapOut(); this.show(); }
    if (this.ready) { this.fill(); this.refresh(); }
  }

  reset() { if (this.orphan) this.swapOut(); }

  prewarm(group) {
    // (the main list already shows WEAPONS.forged; before anything is forged, the plain blade stands in for it)
    if (!this.def) group.add(buildWeaponModel(forgeDef(null, 'forged')));
  }

  keys(p) {
    const g = this.game;
    if (this.def && p.has('Digit7') && !g.perks.choosing && !(g.defense.active && g.defense.phase === 'build')) g.setPlayerWeapon('forged');
    return false;
  }

  /** A heavy blade takes more breath per cut, a light one less. */
  swing(k, heavy) {
    const s = k.weapon?.def.stamina;
    if (!s || s === 1 || k !== this.game.player) return;
    const c = this.game.ctl, extra = (heavy ? 0.15 : 0.1) * (s - 1);
    if (extra > 0) c.spend(extra); else c.stamina = Math.min(1, c.stamina - extra);
  }

  /** The dōjō menu was opened or redrawn (honour may have changed). */
  menu() { if (this.ready) this.refresh(); }

  // ------------------------------------------------------------------ the page
  ui() {
    const g = this.game;
    this.buildStand();
    // the seventh weapon in the bar
    const b = this.button = document.createElement('button');
    b.dataset.weapon = 'forged';
    b.hidden = true;
    // (the bar is full: the sign of the smith stands for the blade, its name beside it only where there is room)
    const glyph = document.createElement('span');
    glyph.className = 'glyph';
    glyph.textContent = '鍛';
    this.buttonName = document.createElement('span');
    this.buttonName.className = 'name';
    const kbd = document.createElement('kbd');
    kbd.textContent = '7';
    b.append(glyph, this.buttonName, kbd);
    b.addEventListener('click', () => { g.audio.init(); g.setPlayerWeapon('forged'); b.blur(); });
    document.getElementById('weapon-buttons')?.appendChild(b);

    // the section in the dōjō
    const card = g.menu.el.querySelector('.card');
    const head = document.createElement('h2');
    head.id = 'forge-head';
    head.innerHTML = 'Schmiede <span id="forge-state"></span>';
    const el = this.el = document.createElement('div');
    el.id = 'forge';
    el.innerHTML = `
      <p class="hint">Bau dir deine eigene Klinge. Sie ist ein echter Körper: was du hier einstellst, führt sich danach auch so. Jeder Gewinn kostet etwas.</p>
      <canvas id="forge-view" width="1032" height="176"></canvas>
      <p class="facts" id="forge-facts"></p>
      <div class="cols">
        <div class="sliders">
          ${SLIDERS.map(([k, name]) => `<label>${name} <input type="range" id="forge-${k}" min="-1" max="1" step="0.05"><b></b></label>`).join('')}
          <label>Stichblatt <select id="forge-tsuba">${FORGE_TSUBA.map((t, i) => `<option value="${i}">${t.name}</option>`).join('')}</select></label>
          <div class="ito" id="forge-ito"><span>Wicklung</span>${FORGE_ITO.map((t, i) => `<button type="button" data-ito="${i}" title="${t.name}" style="background:${css(t.color)}"></button>`).join('')}</div>
        </div>
        <div class="stats">${STATS.map(([k, name]) => `<div class="stat" data-stat="${k}"><span>${name}</span><div class="track"><i></i></div><em></em></div>`).join('')}</div>
      </div>
      <div class="row"><label>Name <input type="text" id="forge-name" maxlength="${NAME_MAX}" autocomplete="off" spellcheck="false"></label><button id="forge-plain" type="button">Wie die Katana</button></div>
      <div class="row"><span id="forge-note"></span><button id="forge-go" type="button"></button></div>`;
    const before = card.querySelector('#goal-count')?.closest('h2') || card.querySelector('.row');
    card.insertBefore(head, before);
    card.insertBefore(el, before);

    const $ = (id) => el.querySelector('#' + id);
    this.dom = {
      state: head.querySelector('#forge-state'), view: $('forge-view'), facts: $('forge-facts'), note: $('forge-note'), go: $('forge-go'),
      name: $('forge-name'), tsuba: $('forge-tsuba'), ito: [...el.querySelectorAll('[data-ito]')],
      sliders: SLIDERS.map(([k, , text]) => ({ k, text, inp: $('forge-' + k), out: $('forge-' + k).nextElementSibling })),
      stats: STATS.map(([k]) => { const row = el.querySelector(`[data-stat="${k}"]`); return { k, row, fill: row.querySelector('i'), out: row.querySelector('em') }; }),
    };
    this.shown = Object.create(null);         // what each piece of the panel says right now (nothing is written twice)
    for (const s of this.dom.sliders) s.inp.addEventListener('input', () => { this.draft[s.k] = num(+s.inp.value); this.refresh(); });
    const nm = this.dom.name;
    nm.addEventListener('input', () => { this.draft.name = forgeName(nm.value); this.refresh(); });
    nm.addEventListener('change', () => { nm.value = this.draft.name; });
    // (typing a name must not reach the game: I closes the menu, M changes the mode, Backspace resets the yard)
    for (const ev of ['keydown', 'keyup', 'keypress']) nm.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'keydown' && e.key === 'Enter') nm.blur(); });
    this.dom.tsuba.addEventListener('change', () => { this.draft.tsuba = pickIndex(+this.dom.tsuba.value, FORGE_TSUBA); this.refresh(); });
    $('forge-ito').addEventListener('click', (e) => { const t = e.target.closest('[data-ito]'); if (t) { this.draft.ito = pickIndex(+t.dataset.ito, FORGE_ITO); this.refresh(); } });
    $('forge-plain').addEventListener('click', () => { for (const k of MEASURES) this.draft[k] = 0; this.fill(); this.refresh(); });
    this.dom.go.addEventListener('click', () => { g.audio.init(); this.forge(); });
    this.ready = true;
    this.show();
    this.fill();
    this.refresh();
  }

  /** A low stand of its own next to the weapon rack: two forks on a foot, the blade lying across them. */
  buildStand() {
    const g = this.game, rack = g.arena.rack, M = g.arena.M;
    if (!rack || !M?.wood) return;
    const at = rack.origin.clone().add(new THREE.Vector3(2.25, 0, 0.05));
    const stand = this.stand = new THREE.Group();
    stand.position.copy(at);
    const part = (w, h, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; stand.add(m); };
    part(0.86, 0.07, 0.34, 0, 0.035, 0, M.darkWood || M.wood);
    for (const x of [-0.3, 0.3]) {
      part(0.07, 0.76, 0.11, x, 0.45, 0, M.wood);
      for (const z of [-0.04, 0.04]) part(0.05, 0.07, 0.025, x, 0.865, z, M.wood);      // the fork the blade lies in
    }
    part(0.6, 0.05, 0.05, 0, 0.3, 0, M.wood);
    stand.visible = false;
    g.scene.add(stand);
    const body = this.body = new CANNON.Body({ mass: 0, material: materials.wood });
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.43, 0.45, 0.17)));
    body.position.set(at.x, 0.45, at.z);
    body.hs = { type: 'static', kind: 'wood' };
    setGroup(body, 'STATIC');
    // (taken from a step to the left of it: jars stand to the right)
    this.slot = { key: 'forged', mesh: null, world: at.clone().add(new THREE.Vector3(-0.45, 0, 0.75)) };
  }

  /** The controls show the draft. */
  fill() {
    const d = this.dom;
    for (const s of d.sliders) s.inp.value = this.draft[s.k];
    d.name.value = this.draft.name;
    d.tsuba.value = this.draft.tsuba;
  }

  /** Write `text` into `el` unless it says so already. */
  say(id, el, text) { if (this.shown[id] !== text) { this.shown[id] = text; el.textContent = text; } }

  /** Everything the panel derives from the draft: numbers, bars, the outline, what the button says. */
  refresh() {
    const d = this.dom, g = this.game, def = forgeDef(this.draft, 'forgeDraft');
    for (const s of d.sliders) this.say('v' + s.k, s.out, s.text(def));
    for (const s of d.stats) {
      const r = def.stats[s.k], pct = Math.round((r - 1) * 100);
      const w = clamp(50 + 50 * Math.log(r) / Math.log(1.6), 3, 100).toFixed(1) + '%';
      if (this.shown['w' + s.k] !== w) { this.shown['w' + s.k] = w; s.fill.style.width = w; }
      this.say('p' + s.k, s.out, pct > 0 ? `+${pct} %` : pct < 0 ? `−${-pct} %` : '±0 %');
      const cls = pct > 0 ? 'stat up' : pct < 0 ? 'stat down' : 'stat';
      if (this.shown['c' + s.k] !== cls) { this.shown['c' + s.k] = cls; s.row.className = cls; }
    }
    d.ito.forEach((b, i) => b.classList.toggle('on', i === this.draft.ito));
    this.say('facts', d.facts, `${Math.round((def.bladeLen + def.gripLen) * 100)} cm gesamt · ${def.mass.toFixed(2).replace('.', ',')} kg · ${def.twoHanded ? 'Zweihänder' : 'Einhänder'} · ${def.desc}`);
    this.say('state', d.state, this.def ? `· ${this.def.name}` : '· noch nichts geschmiedet');
    const why = this.refusal, cost = this.cost;
    this.say('go', d.go, why === 'same' ? 'Geschmiedet' : !this.spec ? 'Schmieden · kostenlos' : cost ? `Neu schmieden · ${cost} Ehre` : 'Umbenennen');
    if (d.go.disabled !== !!why) d.go.disabled = !!why;
    this.say('note', d.note, why === 'poor' ? `Dir fehlen ${cost - g.progress.honor} Ehre` : why === 'down' ? 'Erst wieder aufstehen' : why === 'same' || !this.spec ? '' : 'Entwurf – noch nicht geschmiedet');
    const pic = MEASURES.map((k) => this.draft[k]).join() + '|' + this.draft.tsuba + '|' + this.draft.ito;
    if (this.shown.pic !== pic) { this.shown.pic = pic; this.draw(def); }
  }

  /** The outline of the draft on the little canvas, over the dashed outline of a katana. */
  draw(def) {
    const cv = this.dom.view, x = cv.getContext?.('2d');
    if (!x) return;
    const S = 2, K = WEAPONS.katana, sc = 335, x0 = 150;
    x.setTransform(S, 0, 0, S, 0, 0);
    x.clearRect(0, 0, cv.width / S, cv.height / S);
    const tipDrop = (d) => d.curve * d.bladeLen * 1.6 * sc;
    const blade = (d, y0) => {
      const N = 18, cx = (y) => -d.curve * (y / d.bladeLen) ** 2 * d.bladeLen * 1.6, w = d.bladeW;
      x.beginPath();
      x.moveTo(x0, y0 - w / 2 * sc);
      for (let i = 1; i <= N; i++) { const y = d.bladeLen * 0.9 * i / N; x.lineTo(x0 + y * sc, y0 - (w / 2 + cx(y)) * sc); }
      x.lineTo(x0 + d.bladeLen * sc, y0 - (cx(d.bladeLen) - w * 0.15) * sc);
      for (let i = N; i >= 0; i--) { const y = d.bladeLen * 0.86 * i / N; x.lineTo(x0 + y * sc, y0 - (-w / 2 + cx(y)) * sc); }
      x.closePath();
    };
    const mid = (d) => 44 - tipDrop(d) * 0.5;
    // the katana, for comparison
    const yk = mid(K);
    x.setLineDash([4, 3]); x.lineWidth = 1; x.strokeStyle = 'rgba(214,166,86,0.42)';
    blade(K, yk); x.stroke();
    x.strokeRect(x0 - K.gripLen * sc, yk - 0.017 * sc, K.gripLen * sc, 0.034 * sc);
    x.setLineDash([]);
    // the blade
    const y0 = mid(def), w = def.bladeW * sc;
    const steel = x.createLinearGradient(0, y0 - w, 0, y0 + w + tipDrop(def));
    steel.addColorStop(0, '#f1f5f8'); steel.addColorStop(0.45, '#c3ccd5'); steel.addColorStop(1, '#727c88');
    blade(def, y0); x.fillStyle = steel; x.fill();
    x.lineWidth = 0.8; x.strokeStyle = 'rgba(10,10,12,0.8)'; x.stroke();
    // hamon: the tempered edge, a pale wavy band along the upper side
    x.beginPath();
    for (let i = 0; i <= 40; i++) {
      const y = def.bladeLen * 0.88 * i / 40, cxy = -def.curve * (y / def.bladeLen) ** 2 * def.bladeLen * 1.6;
      const py = y0 - (def.bladeW * (0.2 + 0.05 * Math.sin(i * 1.9)) + cxy) * sc;
      if (i) x.lineTo(x0 + y * sc, py); else x.moveTo(x0 + y * sc, py);
    }
    x.lineWidth = 1; x.strokeStyle = 'rgba(255,255,255,0.75)'; x.stroke();
    // grip: wrap over ray skin, the cap at the end
    const gl = def.gripLen * sc, gh = 0.036 * sc;
    x.fillStyle = css(def.ito); x.fillRect(x0 - gl, y0 - gh / 2, gl, gh);
    x.fillStyle = '#d8d2c0';
    const n = Math.max(4, Math.round(def.gripLen / 0.042));
    for (let i = 0; i < n; i++) {
      const cxp = x0 - gl * (i + 0.5) / n, a = gl / n * 0.3, b = gh * 0.28;
      x.beginPath(); x.moveTo(cxp - a, y0); x.lineTo(cxp, y0 - b); x.lineTo(cxp + a, y0); x.lineTo(cxp, y0 + b); x.closePath(); x.fill();
    }
    x.strokeStyle = 'rgba(10,10,12,0.8)'; x.strokeRect(x0 - gl, y0 - gh / 2, gl, gh);
    x.fillStyle = '#3c3e44'; x.fillRect(x0 - gl - 7, y0 - gh / 2 - 1, 7, gh + 2);
    // collar and guard
    x.fillStyle = '#b08a4a'; x.fillRect(x0, y0 - w / 2 - 1.5, 0.035 * sc, w + 3);
    const tr = (0.03 + def.bladeW * 0.4) * sc;
    x.fillStyle = '#2c2e33'; x.fillRect(x0 - 2.5, y0 - tr, 5, tr * 2);
    x.strokeStyle = 'rgba(214,166,86,0.7)'; x.lineWidth = 0.8; x.strokeRect(x0 - 2.5, y0 - tr, 5, tr * 2);
    // the guard seen from the front
    const t = FORGE_TSUBA[def.spec.tsuba], px = 488, py = 44, r = 19;
    x.beginPath();
    for (let i = 0; i < t.sides; i++) { const a = t.turn + i * Math.PI * 2 / t.sides; const qx = px + Math.sin(a) * r, qy = py + Math.cos(a) * r; if (i) x.lineTo(qx, qy); else x.moveTo(qx, qy); }
    x.closePath();
    x.fillStyle = '#2c2e33'; x.fill(); x.strokeStyle = 'rgba(214,166,86,0.8)'; x.lineWidth = 1; x.stroke();
    x.fillStyle = '#141011'; x.fillRect(px - 2, py - 7, 4, 14);
  }
}
