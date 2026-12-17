// The third map, as far as the fighting is concerned: a long fortified bridge over a gorge. Narrow
// and straight where the two other places are round: eight metres of planks between two rails, a
// gatehouse closing either end. The rails have gaps, and beside the planks there is nothing for
// forty metres down. Opponents come out of both gates, so there is no wall to put one's back to.
// And the gorge has a wind of its own: every so often a gust comes down it, is seen coming, and for
// a moment pushes everybody on the bridge sideways.
// What it looks like is in bridgescape.js, which draws over the hooks left empty here.
// The bridge runs along z (the player first looks north, towards -z); west is -x.
import * as THREE from 'three';
import { Arena } from './arena.js';
import { FIXED_DT, rand, clamp } from './physics.js';

/** The deck: half its width and half its length. */
export const HALF_W = 4.0, HALF_L = 23.0;
export const RAIL_H = 1.1;
/** The inside face of the rails, and of the wall the gate doors stand in: where one can walk ends here. */
export const FACE_X = 3.72, FACE_Z = 23.0;
/** A rail post every two metres between the gatehouses. */
export const BAY = 2, RAIL_END = 20;
/** The stretches where the rail is gone: [side (-1 west, 1 east), from z, to z]. Never both sides at once. */
export const GAPS = [[-1, -16, -12], [-1, -2, 2], [-1, 10, 14], [1, -10, -6], [1, 4, 8], [1, 14, 18]];
/**
 * The gatehouses stand on the last three metres of the deck. One side bay of each is a closed guard
 * room, the other a gallery to climb (with a step up to it): `side` is where the gallery is.
 */
export const GATES = [{ z: -1, side: 1 }, { z: 1, side: -1 }];
export const GATE = { front: 20.2, post: 2.0, top: 2.6, stepTop: 0.95 };
/** The wind: how long it is seen coming, how long it blows, how hard (m/s²), and the calm between two gusts. */
export const WIND = { warn: 2.2, blow: 1.7, push: 11, calm: [22, 38], first: [14, 20] };
/** Sideways there is less room than a margin asked in the yard's measure allows for: it counts for this much. */
const SIDE = 0.45;
const side = (m) => (m > 0 ? m * SIDE : m);
const _p = new THREE.Vector3(), _v = new THREE.Vector3();

const SPOTS = [
  // cargo left standing along the rails
  ['crate', -3.15, -19.2], ['crate', -3.1, -18.35], ['crate', -3.12, -18.8, { stack: 0.71 }],
  ['barrel', 3.2, -18.6], ['barrel', 3.22, -17.7], ['barrel', 3.2, -18.15, { stack: 0.81 }], ['barrel', 3.2, -12.2], ['barrel', -3.2, 8.9],
  ['crate', 3.15, 19.2],
  ['pot', -3.2, -5.4], ['pot', -3.25, -4.6], ['pot', 3.2, -13.2], ['pot', 3.25, 1.2], ['pot', 3.2, 12.8], ['pot', -3.2, 4.6], ['pot', -3.25, -10.9],
  ['screen', -3.05, -9.2, { rot: Math.PI / 2 - 0.12 }], ['screen', 3.05, -3.4, { rot: Math.PI / 2 + 0.1 }], ['screen', 3.0, 9.6, { rot: Math.PI / 2 - 0.08 }],
];

export class BridgeBase extends Arena {
  constructor(game) {
    super(game);
    // (in this map's own measure, see `inside`: the edge is a metre beyond the second line)
    this.holdSoft = 2.7;
    this.holdHard = 1.6;
    this.gust = { phase: 'calm', t: rand(WIND.first[0], WIND.first[1]), dir: 1, k: 0, n: 0, emit: 0 };
  }

  get key() { return 'bridge'; }
  /** There is an edge to fall off here: two of them, all the way along. */
  get abyss() { return true; }
  get spots() { return SPOTS; }
  get looks() {
    // a grey afternoon in the gorge: soft light through high cloud, mist in everything further than a stone's throw
    return {
      dusk: { name: 'Nebel in der Schlucht', hemi: [0xb2bec2, 0x565a50, 1.0], sun: [0xffe8c8, 1.95], fog: [0x9aa8a6, 0.0105], sky: [1, 1, 0], exposure: 1.0, env: 0.75, bloom: 0.3 },
      night: { fog: [0x0a1018, 0.017] },
      rain: { fog: [0x4a5458, 0.036] },
      snow: { fog: [0xb0bac0, 0.03] },
    };
  }
  matSpots() {
    return { straw: [[-3.0, 3.2], [-3.05, 6.9], [3.0, 2.9]], bamboo: [[3.2, 12.0], [3.35, 11.3], [3.1, 10.7], [-3.2, -7.2], [-3.35, -6.5], [-3.1, -7.8]] };
  }
  lanternSpots() {
    return [[-3.2, -17.0, Math.PI / 2], [-3.2, -3.4, Math.PI / 2], [-3.2, 15.0, Math.PI / 2], [3.2, -15.2, -Math.PI / 2], [3.2, -0.6, -Math.PI / 2], [3.2, 8.7, -Math.PI / 2]];
  }
  /** The weapon rack stands against the west rail, near the south gate: [x, z, turned]. */
  get rackAt() { return [-3.32, 17.4, Math.PI / 2]; }

  // ---------------------------------------------------------------- the shape of the place
  solidAt(x, z) { return Math.abs(x) <= HALF_W && Math.abs(z) <= HALF_L + 1.4; }

  /** Is the rail gone on the nearer side at this z? `margin` widens the opening by that many metres at each end. */
  openAt(x, z, margin = 0) {
    const s = x < 0 ? -1 : 1;
    for (const g of GAPS) if (g[0] === s && z > g[1] - margin && z < g[2] + margin) return true;
    return false;
  }

  /** Is this point within `d` metres of an edge with no rail? */
  nearEdge(x, z, d = 2.2) { return Math.abs(x) > HALF_W - d && this.openAt(x, z, 0.3); }

  inside(x, z, margin = 0) { return Math.abs(x) <= FACE_X - side(margin) && Math.abs(z) <= FACE_Z - margin; }

  keepIn(p, margin = 0) {
    const mx = FACE_X - side(margin), mz = FACE_Z - margin;
    p.x = clamp(p.x, -mx, mx); p.z = clamp(p.z, -mz, mz);
    return p;
  }

  /** A camera may hang out over the gorge beside the bridge, but not stand in a gatehouse. */
  keepCamera(p, margin = 0) {
    const mx = HALF_W + 5 - margin, mz = FACE_Z - 0.35 - margin;
    p.x = clamp(p.x, -mx, mx); p.z = clamp(p.z, -mz, mz);
    return p;
  }

  inward(x, z, out) {
    if (FACE_X - Math.abs(x) <= FACE_Z - Math.abs(z)) { out.x = x < 0 ? 1 : -1; out.z = 0; } else { out.x = 0; out.z = z < 0 ? 1 : -1; }
    return out;
  }

  pushIn(x, z, margin, out) {
    const dx = Math.abs(x) - (FACE_X - side(margin)), dz = Math.abs(z) - (FACE_Z - margin);
    out.x = dx > 0 ? (x < 0 ? dx : -dx) : 0;
    out.z = dz > 0 ? (z < 0 ? dz : -dz) : 0;
    return dx > 0 || dz > 0;
  }

  wallAt(x, z, reach, out) {
    if (Math.abs(z) > FACE_Z - reach) { out.x = 0; out.z = z < 0 ? 1 : -1; return out; }
    if (Math.abs(x) > FACE_X - reach && !this.openAt(x, z)) { out.x = x < 0 ? 1 : -1; out.z = 0; return out; }
    return null;
  }

  /** Opponents come out of one of the two gates; friends appear up or down the bridge from `near`. */
  spawnSpot(team, near, out) {
    if (team === 0) return out.set(clamp(near.x + rand(-1.5, 1.5), -2.6, 2.6), 0, clamp(near.z + (Math.random() < 0.5 ? -1 : 1) * rand(2, 3.5), -FACE_Z + 1.5, FACE_Z - 1.5));
    const end = Math.random() < 0.5 ? -1 : 1, d = rand(0.7, 6.4);
    // (under the gate there is only the passage between its posts; out on the planks, the width of the deck)
    return out.set(d < FACE_Z - GATE.front + 0.5 ? rand(-1.35, 1.35) : rand(-2.6, 2.6), 0, end * (FACE_Z - d));
  }

  // ---------------------------------------------------------------- deck, rails and gates
  buildGround(scene, world) {
    this.addVoidGround(world);
    this.drawGround(scene);
  }

  buildWall(scene, staticBox) {
    // the rails: a box to every bay that still has its rail (thick, and standing outwards, so nothing fast slips through)
    this.rail = [];
    for (const s of [-1, 1]) for (let z = -RAIL_END; z < RAIL_END; z += BAY) {
      if (this.openAt(s, z + BAY / 2)) continue;
      staticBox(0.9, RAIL_H, BAY + 0.04, s * (FACE_X + 0.45), RAIL_H / 2, z + BAY / 2, 0, 'wood');
      this.rail.push([s, z + BAY / 2]);
    }
    for (const g of GATES) {
      const e = g.z, mid = e * (GATE.front + FACE_Z) / 2;
      // the wall the doors stand in, the two side walls, the closed guard room, and the posts of the passage
      staticBox(2 * HALF_W + 2, 7, 0.9, 0, 3.5, e * (FACE_Z + 0.45), 0, 'wood');
      for (const s of [-1, 1]) staticBox(0.9, 6, FACE_Z - RAIL_END + 0.6, s * (FACE_X + 0.45), 3, e * (RAIL_END + FACE_Z + 0.6) / 2, 0, 'wood');
      staticBox(HALF_W - GATE.post + 0.2, 4.4, FACE_Z - GATE.front - 0.2, -g.side * (GATE.post + HALF_W + 0.2) / 2, 2.2, e * (GATE.front + 0.2 + FACE_Z) / 2, 0, 'wood');
      for (const s of [-1, 1]) { staticBox(0.46, 4.6, 0.46, s * GATE.post, 2.3, e * GATE.front, 0, 'wood'); this.obstacles.push([s * GATE.post, e * GATE.front, 0.55]); }
      this.obstacles.push([-g.side * 3.0, mid, 1.75]);
    }
    this.drawRim(scene);
  }

  buildScenery(scene) { this.drawScenery(scene); }
  buildTrees(scene) { this.treeSpots = []; this.drawTrees(scene); }
  buildVerge(scene) { this.drawVerge(scene); }
  buildBanners(scene) { this.drawBanners(scene); }
  buildExtras(scene) { this.drawExtras(scene); }

  /** The galleries in the gatehouses: the same two standable boxes as the yard's podium, at either end. */
  buildPlatforms() {
    const list = [];
    const box = (cx, cz, w, d, top) => {
      this.staticBox(w, top, d, cx, top / 2, cz, 0, 'wood');
      list.push({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, top });
    };
    for (const g of GATES) {
      const e = g.z, s = g.side;
      box(s * (GATE.post + HALF_W) / 2, e * (GATE.front + 0.4 + FACE_Z) / 2, HALF_W - GATE.post, FACE_Z - GATE.front - 0.4, GATE.top);
      box(s * 3.0, e * (GATE.front - 0.15), 1.6, 1.1, GATE.stepTop);
      this.obstacles.push([s * 3.0, e * (GATE.front + FACE_Z) / 2, 1.75]);
    }
    this.drawPlatforms(this.game.scene);
    return list;
  }

  // ---------------------------------------------------------------- what drifts through the air
  spawnPetal(l, anywhere) {
    super.spawnPetal(l, anywhere);
    // (anywhere over the bridge and a little beside it; let go upwind, so that it crosses the deck)
    l.x = rand(-7, 7) - (anywhere ? 0 : clamp(this.wind.x * 2.2, -9, 9));
    l.z = rand(-HALF_L - 1, HALF_L + 1);
    return l;
  }
  /** A leaf that has left the bridge, or come down beside it, is gone. */
  petalGone(l) { return Math.abs(l.x) > 17 || Math.abs(l.z) > HALF_L + 3 || (l.y < 0.05 && Math.abs(l.x) > HALF_W); }

  // ---------------------------------------------------------------- the wind
  /** Does the wind blow in this mode? (Not while somebody is being taught the first steps.) */
  get windy() { return this.game.mode !== 'tutorial'; }

  /** Have a gust come now, from the west (1: it pushes east) or the east (-1), or from wherever it likes. */
  startGust(dir) {
    const W = this.gust, g = this.game;
    W.phase = 'warn'; W.t = WIND.warn; W.n++;
    W.dir = dir || (Math.random() < 0.5 ? -1 : 1);
    g.callout('WINDSTOSS!', null, 'small');
    g.audio.whooshBurst?.(0.7);
  }

  /** Once per physics step: the edges (see Arena.step), and the gust if one is blowing. */
  step() {
    super.step();
    const W = this.gust, g = this.game;
    if (!this.windy || g.standoff?.active) { if (W.phase !== 'calm') { W.phase = 'calm'; W.t = rand(WIND.calm[0], WIND.calm[1]); } W.k = 0; return; }
    W.t -= FIXED_DT;
    if (W.phase === 'calm') { W.k = 0; if (W.t <= 0) this.startGust(); return; }
    if (W.phase === 'warn') {
      W.k = 0;
      if (W.t <= 0) { W.phase = 'blow'; W.t = WIND.blow; g.audio.whooshBurst?.(1); }
      return;
    }
    if (W.t <= 0) { W.phase = 'calm'; W.t = rand(WIND.calm[0], WIND.calm[1]); W.k = 0; return; }
    // it comes on quickly and dies away more slowly
    const u = 1 - W.t / WIND.blow;
    W.k = Math.min(1, u / 0.18, (1 - u) / 0.4);
    const a = WIND.push * W.k * W.dir;
    for (const k of g.fighters) {
      if (k.disposed || k.frozen || k.mountH > 0) continue;
      if (k.state === 'active') { if (k.core.position.y > -1) k.core.force.x += k.core.mass * a * (k.airborne ? 1.7 : 1); }      // (feet off the planks: nothing to brace with)
      // (a man lying on the planks offers the wind little; one in the air, all of himself)
      else if (k.ragBodies) for (const n in k.ragBodies) { const b = k.ragBodies[n]; if (b.position.y > -1) b.force.x += b.mass * a * (b.position.y > 0.6 ? 0.8 : 0.3); }
    }
  }

  /** How hard the air moves across the deck right now, signed (east is positive): for what shows the wind. */
  get breeze() {
    const W = this.gust;
    return W.phase === 'warn' ? W.dir * (1 - W.t / WIND.warn) * 0.6 : W.phase === 'blow' ? W.dir * (0.6 + 0.4 * W.k) : 0;
  }

  resetProps() {
    super.resetProps();
    const W = this.gust;
    W.phase = 'calm'; W.k = 0; W.t = rand(WIND.first[0], WIND.first[1]);
  }

  update(dt) {
    super.update(dt);
    // what the wind carries: the leaves fly with it, and streaks of mist come across the deck
    const W = this.gust, g = this.game, br = this.breeze;
    this.wind.x += (0.9 + br * 13 - this.wind.x) * Math.min(1, dt * 4);
    if (br === 0 || g.timeScale < 0.1) return;
    W.emit += dt * 52 * Math.abs(br);
    const at = g.player.parts.torso.position;
    while (W.emit > 1) {
      W.emit -= 1;
      _p.set(-W.dir * rand(5.5, 9), rand(0.2, 3.2), clamp(at.z + rand(-13, 13), -HALF_L, HALF_L));
      g.effects.mist.emit(_p, _v.set(W.dir * rand(9, 14), rand(-0.3, 0.5), rand(-0.6, 0.6)),
        { size: rand(1.2, 2.4), grow: 1.4, life: rand(0.9, 1.4), alpha: 0.16 + 0.24 * Math.abs(br), color: 0xdfe6e4, grav: 0, drag: 0.15 });
    }
  }

  // ---------------------------------------------------------------- hooks for the looks (bridgescape.js)
  drawGround() {}
  drawRim() {}
  drawScenery() {}
  drawTrees() {}
  drawVerge() {}
  drawBanners() {}
  drawExtras() {}
  drawPlatforms() {}
}
