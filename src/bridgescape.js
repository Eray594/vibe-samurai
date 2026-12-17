// What the third map looks like. bridge.js builds everything that matters to the fighting; this
// class draws it: a vermilion bridge on tall timber piers across a gorge, a roofed gatehouse at
// either end, the rock falling away to a river far below, mist lying in the gorge and hanging in
// the firs above it, a waterfall where the gorge turns, and an afternoon sun low over the valley
// the river runs out into.
// The bridge runs along z; the gorge crosses under it, running east (+x) to west.
import * as THREE from 'three';
import { BridgeBase, HALF_W, HALF_L, RAIL_H, FACE_Z, BAY, RAIL_END, GAPS, GATES, GATE } from './bridge.js';
import { growCherry, cardsGeo, makeBannerTexture, makeNoise, place } from './arena.js';
import { Cards, growPine, firGeo } from './cliffscape.js';
import {
  rng, sstep, rbox, put, tint, turnUV, scaleUV, mergeGeos, tube, orient, rockGeo, foliageMaterial, foliageDepth,
  noise3, cliffMaps, ashlarMaps, mapleTexture,
} from './envkit.js';
import { rand } from './physics.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
/** The sun stands low in the west, a little ahead of where the player first looks: the rails throw their shadows right across the planks. */
const SUN = new THREE.Vector3(-0.82, 0.44, -0.36).normalize();
const RIVER_Y = -40;
const RAIL_X = 3.86;             // the line the rail posts stand on
const DECK_X = 4.15;             // how far the planks reach
const _c = new THREE.Color();

// ------------------------------------------------------------------ the gorge
/** The middle line of the gorge: it turns south going east (a wall closes the view there) and wanders a little north going west. */
const midZ = (x) => (x > 0 ? 56 * sstep(14, 104, x) : -18 * sstep(-30, -160, x));
/** Half its width at the rim: it opens into a valley towards the west. */
const rimW = (x) => 24.6 + (x < -14 ? 0.52 * (-x - 14) : 0) + (x > 40 ? 0.05 * (x - 40) : 0);
/** The rock lies in beds, each standing a little proud of or back from the next: [from, to, how far out, tone]. */
const BEDS = (() => {
  const R = rng(9201), list = [];
  for (let d = 0.4; d < 41;) { const h = R.range(1.0, 2.6) * (1 + d / 45); list.push([d, d + h, R.range(-0.6, 0.6), R.range(0.86, 1.1)]); d += h; }
  return list;
})();
const bedAt = (d) => { for (const b of BEDS) if (d >= b[0] && d < b[1]) return b; return BEDS[BEDS.length - 1]; };
/** How far from the middle line the rock stands, `d` metres below the rim. */
function wallR(nz, s, x, d) {
  const W = rimW(x), t = Math.min(1.02, d / 40), near = sstep(9.5, 6.5, Math.abs(x));
  let r = W - W * 0.55 * Math.pow(t, 1.5);
  const rib = 1 - Math.abs(nz(x * 0.09 + s * 7, d * 0.018, 3.3 + s) * 2 - 1);
  r += (rib - 0.5) * (1.3 + 0.07 * d) * sstep(0.4, 4, d) * (1 - 0.6 * near);
  r += (nz.fbm(x * 0.028 + 5, d * 0.05, s * 3.1, 3) - 0.5) * 9 * sstep(1.5, 12, d);
  const bed = bedAt(d);
  r += (bed[2] + (nz(x * 0.33, bed[0] * 3.7, s * 2) - 0.5) * 0.9) * sstep(0.3, 1.2, d) * (1 - 0.5 * near);      // beds lying one on another, broken along their length
  // under each gate a buttress of rock stands out: the masonry of the abutment rests on it
  r -= 5.6 * near * sstep(8.3, 8.8, d) * sstep(30, 12, d);
  return r;
}
/** The height of the land `b` metres back from the rim. */
function landY(nz, s, x, b) {
  const flat = sstep(17, 9, Math.abs(x)), tw = 4.5 + 3 * flat, rise = Math.max(0, b - tw);
  const ridge = 1 - Math.abs(nz(x * 0.021 + s * 4, b * 0.03, 1.7) * 2 - 1);
  const steep = 0.86 - 0.3 * sstep(-40, -150, x);
  let y = rise * steep * (0.72 + 0.5 * ridge * ridge) + (nz.fbm(x * 0.05, b * 0.05, s * 9, 3) - 0.45) * 9 * sstep(0, 26, rise);
  y += (1 - flat) * (nz(x * 0.23, b * 0.3, s * 5) - 0.42) * 1.7 * sstep(0, 1.6, b) + 0.12;
  return y;
}

/** A sheet of NI × NJ quads: `fn(i, j, o)` gives every corner its place (o.x, o.y, o.z), texture (o.u, o.v) and colour (o.r, o.g, o.b). */
function sheet(NI, NJ, fn) {
  const n = (NI + 1) * (NJ + 1), pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
  const idx = new (n > 65535 ? Uint32Array : Uint16Array)(NI * NJ * 6);
  const o = { x: 0, y: 0, z: 0, u: 0, v: 0, r: 1, g: 1, b: 1 };
  for (let j = 0, k = 0; j <= NJ; j++) for (let i = 0; i <= NI; i++, k++) {
    o.r = o.g = o.b = 1;
    fn(i, j, o);
    pos[k * 3] = o.x; pos[k * 3 + 1] = o.y; pos[k * 3 + 2] = o.z;
    uv[k * 2] = o.u; uv[k * 2 + 1] = o.v;
    col[k * 3] = o.r; col[k * 3 + 1] = o.g; col[k * 3 + 2] = o.b;
  }
  for (let j = 0, k = 0; j < NJ; j++) for (let i = 0; i < NI; i++) { const a = j * (NI + 1) + i, b = a + NI + 1; idx[k++] = a; idx[k++] = b; idx[k++] = a + 1; idx[k++] = a + 1; idx[k++] = b; idx[k++] = b + 1; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return g;
}

/**
 * What stands in the gorge takes the colour of its mist: thick below (the river is only guessed at),
 * thin again at the height of the bridge, and closing in once more among the firs high above.
 * `far` lets distance count for less (the far ranges are large: they must show through further).
 */
const HAZE = { uHazeLow: { value: -13 }, uHazeHigh: { value: 34 } };
function hazeMaterial(m, far = 1, key = 'haze') {
  const before = m.onBeforeCompile;
  m.customProgramCacheKey = () => key + far;
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer);
    Object.assign(sh.uniforms, HAZE);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vWy;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        #ifdef USE_INSTANCING
          vWy = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y;
        #else
          vWy = (modelMatrix * vec4(transformed, 1.0)).y;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWy; uniform float uHazeLow, uHazeHigh;')
      .replace('#include <fog_fragment>', `
        #ifdef USE_FOG
          float hzD = fogDensity * vFogDepth * ${far.toFixed(2)};
          float hzF = 1.0 - exp(-hzD * hzD);
          float hzK = max(smoothstep(uHazeLow, uHazeLow - 22.0, vWy) * 0.84, smoothstep(uHazeHigh, uHazeHigh + 46.0, vWy) * 0.96);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, max(hzF, hzK * smoothstep(8.0, 40.0, vFogDepth)));
        #endif`);
  };
  return m;
}

// ------------------------------------------------------------------ shaders
// A sky that is mostly cloud: a high grey ceiling with brighter rifts, the sun a pale glow behind it,
// and the haze of the gorge coming up to meet it.
const GORGE_SKY = {
  vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform vec3 sunDir, haze; uniform float dim, sat, stars, time; varying vec3 vDir;
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
    void main() {
      vec3 d = normalize(vDir);
      float h = d.y, s = max(dot(d, sunDir), 0.0);
      // behind the cloud: a washed blue that pales towards the horizon
      vec3 c = mix(vec3(0.60, 0.69, 0.76), vec3(0.34, 0.47, 0.64), smoothstep(0.0, 0.6, h));
      // the cloud deck: grey underneath, with rifts where the light comes through
      vec2 uv = d.xz / (max(h, 0.0) + 0.3);
      float n = fbm(uv * vec2(0.8, 1.3) + vec2(time * 0.007, time * 0.002)) + 0.35 * fbm(uv * 3.1 - vec2(time * 0.006, 2.0));
      float thr = mix(0.22, 0.62, smoothstep(0.2, 1.0, sat));
      float dens = smoothstep(thr, thr + 0.34, n);
      float thick = smoothstep(thr + 0.1, thr + 0.6, n);
      vec3 cl = mix(vec3(0.97, 0.95, 0.9), vec3(0.42, 0.46, 0.51), thick);
      cl += vec3(1.0, 0.8, 0.56) * pow(s, 2.5) * 0.7 * (1.0 - thick * 0.5);                 // lit from behind near the sun
      c = mix(c, cl, dens * 0.94);
      // the sun: a glow through the cloud, a disc where there is a rift
      c += vec3(1.0, 0.84, 0.62) * (pow(s, 5.0) * 0.4 + pow(s, 24.0) * 0.5);
      c += vec3(2.6, 2.2, 1.6) * smoothstep(0.9989, 0.9993, s) * (1.0 - dens * 0.85) * smoothstep(0.3, 0.7, sat) * (1.0 - stars);
      c = mix(vec3(dot(c, vec3(0.3, 0.5, 0.2))), c, sat) * dim;
      if (stars > 0.0) {
        vec3 sq = d * 150.0, g = floor(sq);
        float sn = fract(sin(dot(g, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float clear = 1.0 - dens * 0.95;
        float pt = smoothstep(0.42 * (0.4 + fract(sn * 91.7)), 0.0, length(fract(sq) - 0.5));
        float tw = 0.75 + 0.25 * sin(time * (1.5 + fract(sn * 37.3) * 3.0) + sn * 600.0);
        c += mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.9, 0.78), fract(sn * 13.1)) * step(0.992, sn) * pt * tw * 1.6 * stars * smoothstep(0.02, 0.3, h) * clear;
        float m = max(dot(d, normalize(vec3(-0.5, 0.52, -0.69))), 0.0);
        c += vec3(0.9, 0.93, 1.0) * (smoothstep(0.9982, 0.9987, m) * clear + pow(m, 40.0) * 0.3) * stars;
        c += vec3(0.5, 0.56, 0.75) * dens * pow(m, 5.0) * 0.16 * stars;                      // the moon behind the cloud
      }
      // the haze of the gorge comes up into the sky
      c = mix(c, haze, max(smoothstep(0.06, -0.04, h), exp(-max(h, 0.0) * 9.0) * 0.86));
      gl_FragColor = vec4(c, 1.0);
    }`,
};

// The river, forty metres down: dark water drawn out into streaks, white where it breaks on its bed and along the banks.
const RIVER = {
  vertexShader: `
    varying vec2 vUv;
    #include <fog_pars_vertex>
    void main() {
      vUv = uv;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: `
    uniform sampler2D uNoise; uniform float uTime; uniform vec3 uLight;
    varying vec2 vUv;
    #include <fog_pars_fragment>
    void main() {
      vec2 q = vec2(vUv.x * 1.6, vUv.y * 0.35 + uTime * 0.045);
      float a = texture2D(uNoise, q).r, b = texture2D(uNoise, q * vec2(2.3, 1.1) + vec2(0.3, uTime * 0.03)).g;
      float c = texture2D(uNoise, vec2(vUv.x * 5.0, vUv.y * 0.9 + uTime * 0.11)).b;
      float bank = smoothstep(0.24, 0.0, min(vUv.x, 1.0 - vUv.x));
      float foam = smoothstep(0.62, 0.84, a * 0.6 + b * 0.5 + bank * 0.3) * (0.35 + 0.75 * c);
      vec3 col = mix(vec3(0.03, 0.085, 0.085), vec3(0.09, 0.2, 0.17), a * 0.7 + c * 0.4);
      col = mix(col, vec3(0.8, 0.88, 0.88), clamp(foam, 0.0, 1.0) * 0.8) * uLight;
      gl_FragColor = vec4(col, 1.0);
      #include <fog_fragment>
    }`,
};

// Water falling: threads of white running down, torn at the edges.
const FALLS = {
  vertexShader: RIVER.vertexShader,
  fragmentShader: `
    uniform sampler2D uNoise; uniform float uTime; uniform vec3 uLight;
    varying vec2 vUv;
    #include <fog_pars_fragment>
    void main() {
      float y = vUv.y * 2.6 + uTime * 0.42;
      float a = texture2D(uNoise, vec2(vUv.x * 2.2, y * 0.33)).r, b = texture2D(uNoise, vec2(vUv.x * 6.0 + 0.4, y * 0.8)).g;
      float edge = smoothstep(0.0, 0.3, min(vUv.x, 1.0 - vUv.x));
      float al = edge * smoothstep(0.2, 0.5, a * 0.55 + b * 0.6 + edge * 0.2) * smoothstep(0.0, 0.03, vUv.y);
      if (al < 0.02) discard;
      vec3 col = mix(vec3(0.62, 0.72, 0.74), vec3(0.97, 0.99, 1.0), b) * uLight;
      gl_FragColor = vec4(col, al * 0.92);
      #include <fog_fragment>
    }`,
};

// Mist lying in the gorge in banks: each takes the colour of the fog, thins out towards its rim and lets the eye through where it is thin.
const MIST = {
  vertexShader: `
    attribute vec3 color;
    varying vec3 vWp; varying vec2 vUv; varying float vA;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWp = wp.xyz; vUv = uv; vA = color.r;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: `
    uniform sampler2D uNoise; uniform float uTime; uniform vec3 uCol;
    varying vec3 vWp; varying vec2 vUv; varying float vA;
    void main() {
      vec2 q = vWp.xz * 0.0046 + vWp.y * 0.031;
      float n = texture2D(uNoise, q + uTime * vec2(-0.0022, 0.0008)).r * 0.62 + texture2D(uNoise, q * 2.3 - uTime * vec2(0.003, 0.001)).g * 0.26 + texture2D(uNoise, q * 6.1 + uTime * vec2(0.004, 0.0)).b * 0.12;
      float dist = length(cameraPosition - vWp);
      float a = smoothstep(0.3, 0.8, n) * vA * (1.0 - smoothstep(0.2, 1.0, length(vUv * 2.0 - 1.0)));
      a *= smoothstep(6.0, 30.0, dist) * (1.0 - smoothstep(120.0, 210.0, dist));      // never a hard sheet in front of the eye, nor a floor out to the horizon
      if (a < 0.004) discard;
      gl_FragColor = vec4(uCol, a);
    }`,
};

/**
 * The planks: the grain comes from the texture; this adds what does not repeat: the pale path trodden
 * down the middle, damp and green creeping in from the rails, and in the rain a wet sheen with water standing on it.
 */
function deckShader(mat, U) {
  mat.customProgramCacheKey = () => 'deck';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vGp = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGp; uniform sampler2D uNoise; uniform float uTime;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec4 dN = texture2D(uNoise, vGp.xz * 0.047);
        vec4 dN2 = texture2D(uNoise, vGp.xz * 0.23 + 0.37);
        float dTop = smoothstep(-0.03, -0.005, vGp.y);
        float dWet = 1.0 - smoothstep(0.3, 0.9, roughness);
        float dAx = abs(vGp.x);
        float dWear = (1.0 - smoothstep(0.7, 2.7, dAx + (dN.r - 0.5) * 2.2)) * (0.55 + 0.45 * dN2.g);
        diffuseColor.rgb *= 0.74 + 0.5 * dN.g;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.22, 1.17, 1.1) + 0.018, dWear * 0.55);
        float dMoss = smoothstep(2.75, 3.95, dAx + (dN2.g - 0.5) * 1.5 + (dN.b - 0.5) * 1.2) * (0.35 + 0.65 * smoothstep(0.3, 0.62, dN2.b)) * dTop;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * vec3(0.15, 0.19, 0.075) * (0.55 + dN2.b), dMoss * 0.8);
        float dPud = dWet * smoothstep(0.5, 0.6, dN.b + (dN2.r - 0.5) * 0.16) * dTop;
        diffuseColor.rgb *= mix(1.0, 0.6, dWet) * mix(1.0, 0.72, dPud);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 1.0, dMoss * (1.0 - dWet * 0.5));
        roughnessFactor = mix(roughnessFactor, mix(0.42, 0.05, dPud), dWet);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (dPud > 0.0) {
          vec2 rip = texture2D(uNoise, vGp.xz * 2.3 + uTime * vec2(0.13, 0.09)).rg + texture2D(uNoise, vGp.xz * 3.1 - uTime * vec2(0.08, 0.15)).gb - 1.0;
          vec3 flat_ = (viewMatrix * vec4(rip.x * 0.1, 1.0, rip.y * 0.1, 0.0)).xyz;
          normal = normalize(mix(normal, flat_, dPud * 0.85));
        }`);
  };
}

// ------------------------------------------------------------------ shapes
/**
 * A hipped roof over a long building: a ridge of half-length `rl` along x, eaves at ±hx and ±hz,
 * every face hollowed and the corners swept up. y = 0 is the ridge. With `under`, the same seen from below.
 */
function longRoof(hx, hz, rl, rise, lift, under = false, segs = 10, rows = 6) {
  const pos = [], uv = [], idx = [];
  const face = (pt, len) => {
    const base = pos.length / 3;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      for (let i = 0; i <= segs; i++) {
        const s = (i / segs) * 2 - 1, p = pt(s, t);
        const y = -rise * (1 - Math.pow(1 - t, 1.8)) + lift * Math.pow(Math.abs(s), 3) * t * t - (under ? 0.07 + 0.1 * t : 0);
        pos.push(p[0], y, p[1]);
        uv.push(s * len * (0.35 + 0.65 * t) / 0.8, t * 2.0);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < segs; i++) { const a = base + j * (segs + 1) + i, b = a + segs + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  };
  for (const sg of [-1, 1]) {
    face((s, t) => [s * (rl + (hx - rl) * t) * sg, hz * t * sg], hx);
    face((s, t) => [(rl + (hx - rl) * t) * sg, -s * hz * t * sg], hz);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return orient(g, (c, w) => w.set(0, under ? -1 : 1, 0));
}

/** The bronze cap on a rail post (giboshi): a neck, an onion, a point. `s` scales it. */
function giboshi(s = 1) {
  const p = [[0.062, 0], [0.07, 0.012], [0.07, 0.03], [0.05, 0.045], [0.044, 0.07], [0.056, 0.085], [0.082, 0.115], [0.09, 0.15], [0.078, 0.19], [0.05, 0.225], [0.022, 0.255], [0.008, 0.285], [0, 0.29]];
  return new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r * s, y * s)), 8);
}

/** A square cap with four crisp faces. */
function capGeo(w, h) {
  const g = new THREE.ConeGeometry(w * 0.72, h, 4, 1).rotateY(Math.PI / 4).translate(0, h / 2, 0).toNonIndexed();
  g.computeVertexNormals();
  return g;
}

/** A paper lantern (chōchin) hanging at the origin: the glowing body, and its black hoops and cord. */
function chochin(s = 1) {
  const body = new THREE.LatheGeometry([[0.09, -0.3], [0.17, -0.25], [0.235, -0.12], [0.25, 0], [0.235, 0.12], [0.17, 0.25], [0.09, 0.3]].map(([r, y]) => new THREE.Vector2(r * s, y * s)), 14);
  const dark = [put(new THREE.CylinderGeometry(0.1 * s, 0.1 * s, 0.05 * s, 12), 0, 0.32 * s, 0), put(new THREE.CylinderGeometry(0.1 * s, 0.1 * s, 0.05 * s, 12), 0, -0.32 * s, 0),
    put(new THREE.CylinderGeometry(0.008, 0.008, 0.5 * s, 4), 0, 0.59 * s, 0), put(new THREE.CylinderGeometry(0.012, 0.03 * s, 0.14 * s, 6), 0, -0.42 * s, 0)];
  return { body, dark };
}

// ------------------------------------------------------------------ the map
export class BridgeArena extends BridgeBase {
  constructor(game) {
    super(game);
    // the shadow map lies along the bridge instead of over a round yard: long, and only as wide as the light makes the deck and the gates
    const sc = this.sunLight.shadow.camera;
    sc.left = -27; sc.right = 27; sc.top = 13; sc.bottom = -9; sc.near = 1; sc.far = 110;
    sc.updateProjectionMatrix();
  }

  get sunDir() { return SUN; }

  /** Static geometry is gathered by material while everything is built, and becomes one mesh each at the end (see `flush`). */
  add(key, ...geos) { for (const g of geos) this.acc[key].push(g); }

  // ---------------------------------------------------------------- sky
  buildSky(scene) {
    scene.background = new THREE.Color(0x9aa8a6);
    scene.fog = new THREE.FogExp2(0x9aa8a6, 0.0105);
    const uniforms = { sunDir: { value: SUN }, haze: { value: new THREE.Color(0x9aa8a6) }, dim: { value: 1 }, sat: { value: 1 }, stars: { value: 0 }, time: { value: 0 } };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(232, 32, 16), new THREE.ShaderMaterial({ ...GORGE_SKY, uniforms, side: THREE.BackSide, depthWrite: false, fog: false }));
    sky.renderOrder = -10;
    scene.add(sky);
    this.sky = sky;
  }

  // ---------------------------------------------------------------- the deck, and the gorge under it
  drawGround(scene) {
    const M = this.M, T = this.T, R = rng(9100);
    this.acc = { red: [], redLow: [], black: [], blackLow: [], stone: [], stoneLow: [], wood: [], woodLow: [], pale: [], paleLow: [], plaster: [], plasterLow: [], bronze: [], bronzeLow: [], glow: [], paper: [], straw: [], ashlarLow: [], pierLow: [], darkLow: [] };
    this.nz = noise3(91);
    const N = (s) => new THREE.Vector2(s, s);
    this.noiseU = { uNoise: { value: makeNoise() }, uTime: { value: 0 } };
    // the weather changes this.M.floor: the planks take the place of the yard's gravel before it first looks
    M.floor = new THREE.MeshStandardMaterial({ map: T.wood.map, normalMap: T.wood.normalMap, color: 0x8e8882, roughness: 0.92, normalScale: N(1.5), vertexColors: true });
    deckShader(M.floor, this.noiseU);

    // ---- planks across, each its own board: its own tone, its own piece of grain, none lying quite like the next
    const planks = [], PW = 0.36, n = Math.round(2 * HALF_L / PW), pw = 2 * HALF_L / n;
    for (let i = 0; i < n; i++) {
      const z = -HALF_L + (i + 0.5) * pw, over = R.range(-0.05, 0.07), len = 2 * DECK_X + over;
      const g = rbox(len, 0.09, pw - 0.012, 0.012, 1);
      // the grain runs along the board; every board is cut from a different place
      const uv = g.attributes.uv, u0 = R(), v0 = R();
      for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getY(k) * 0.42, v0 + uv.getX(k) * 3.2);
      const tone = R.range(0.8, 1.1) * (R() < 0.07 ? 0.74 : 1), warm = R.range(-0.035, 0.035), newer = R() < 0.05 ? 0.16 : 0;
      tint(g, (x, y) => {
        const end = 1 - 0.3 * sstep(DECK_X - 0.5, DECK_X, Math.abs(x)), under = y < 0 ? 0.55 : 1;
        const k = (tone + newer) * end * under;
        return [k * (1 + warm), k, k * (1 - warm - newer * 0.4)];
      });
      planks.push(put(g, R.range(-0.02, 0.02), -0.045 - R.range(0, 0.004), z, 0, R.range(-0.004, 0.004), R.range(-0.0012, 0.0012)));
    }
    const deck = new THREE.Mesh(mergeGeos(planks, true), M.floor);
    deck.receiveShadow = true;
    scene.add(deck);
    // nails: two to a board over every beam it lies on
    const nails = [];
    for (let i = 0; i < n; i++) {
      const z = -HALF_L + (i + 0.5) * pw;
      for (const x of [-3.3, 0, 3.3]) for (const dz of [-0.09, 0.09]) nails.push(put(new THREE.CircleGeometry(0.009, 5).rotateX(-Math.PI / 2), x + R.range(-0.02, 0.02), 0.0035, z + dz));
    }
    this.add('blackLow', mergeGeos(nails));
    // (and under the boards it is dark: the gaps between them must not show the bright mist below)
    this.add('darkLow', new THREE.BoxGeometry(2 * DECK_X - 0.2, 0.02, 2 * HALF_L - 0.1).translate(0, -0.085, 0));

    // ---- what carries them: three beams along the bridge, a cross beam under every post with its end standing out, a red board along each edge
    for (const x of [-3.3, 0, 3.3]) this.add('woodLow', put(turnUV(new THREE.BoxGeometry(0.42, 0.5, 2 * HALF_L), 1, 9), x, -0.34, 0));
    for (let z = -RAIL_END; z <= RAIL_END; z += BAY) {
      this.add('woodLow', put(turnUV(new THREE.BoxGeometry(2 * DECK_X + 0.9, 0.34, 0.3), 3, 1), 0, -0.76, z));
      for (const s of [-1, 1]) this.add('bronzeLow', put(new THREE.BoxGeometry(0.03, 0.36, 0.32), s * (DECK_X + 0.46), -0.76, z));
    }
    for (const s of [-1, 1]) this.add('redLow', tint(put(turnUV(new THREE.BoxGeometry(0.07, 0.36, 2 * RAIL_END + 0.6), 1, 12), s * (DECK_X + 0.02), -0.27, 0), 0.8, 0.76, 0.76));

    // ---- the piers: four great logs leaning in to each other, tied and braced, going down into the mist
    for (const zp of [-8.5, 8.5]) {
      const leg = (sx, sz, y) => { const t = (-0.9 - y) / 41; return V3(sx * (3.1 + 2.3 * t), y, zp + sz * (0.9 + 2.0 * t)); };
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.add('pierLow', tube([leg(sx, sz, -0.9), leg(sx, sz, -20), leg(sx, sz, -43)], [0.26, 0.3, 0.36], 8, { vScale: 0.4, steps: 6 }));
      for (let y = -5; y > -42; y -= 7.5) {
        for (const sz of [-1, 1]) { const a = leg(-1, sz, y), b = leg(1, sz, y); this.add('pierLow', put(turnUV(new THREE.BoxGeometry(b.x - a.x + 1.1, 0.34, 0.26), 3, 1), 0, y, a.z)); }
        for (const sx of [-1, 1]) { const a = leg(sx, -1, y), b = leg(sx, 1, y); this.add('pierLow', put(turnUV(new THREE.BoxGeometry(b.z - a.z + 1.0, 0.3, 0.24), 2, 1), a.x, y - 0.32, zp, 0, Math.PI / 2, 0)); }
        if (y - 7.5 > -42) for (const sz of [-1, 1]) for (const d of [-1, 1]) this.add('pierLow', tube([leg(-d, sz, y - 0.3), leg(d, sz, y - 7.2)], [0.11, 0.11], 5, { vScale: 0.5, steps: 1 }));
      }
      // the saddle the beams rest in
      this.add('woodLow', put(turnUV(new THREE.BoxGeometry(2 * DECK_X + 0.5, 0.42, 0.5), 3, 1), 0, -1.12, zp - 0.9), put(turnUV(new THREE.BoxGeometry(2 * DECK_X + 0.5, 0.42, 0.5), 3, 1), 0, -1.12, zp + 0.9));
    }
    // struts thrown out from the rock under either end
    for (const e of [-1, 1]) for (const x of [-3.3, 0, 3.3]) this.add('pierLow', tube([V3(x, -8.4, e * 19.9), V3(x, -0.8, e * 13.2)], [0.24, 0.2], 6, { vScale: 0.4, steps: 1 }));

    this.drawGorge(scene);
  }

  /** The two banks from the river up to the firs, the river, the fall, the mist. */
  drawGorge(scene) {
    const M = this.M, nz = this.nz, R = rng(9200);
    const N = (s) => new THREE.Vector2(s, s);
    M.gorge = hazeMaterial(new THREE.MeshStandardMaterial({ ...cliffMaps(), roughness: 1, vertexColors: true, normalScale: N(1.6), side: THREE.DoubleSide }));
    const xs = [0];
    for (let x = 0; x < 150;) { x += 1.6 + x * 0.075; xs.push(x); }
    for (let x = 0; x > -200;) { x -= 1.6 - x * 0.075; xs.unshift(x); }
    // the faces: a ring of the mesh along both edges of every bed, so that each stands out from the next with an edge
    let deps = [0, 0.3, 8.3, 8.8, 40.8];
    for (const b of BEDS) deps.push(b[0] + 0.08, b[1] - 0.08);
    deps = deps.filter((d) => d <= 40.8).sort((p, q) => q - p).filter((d, i, l) => i === 0 || l[i - 1] - d > 0.1);
    const backs = [0, 0.7, 1.7, 3.2, 5, 7.5, 11, 16, 22, 29, 38, 49, 62, 78, 96, 118];
    const TURF = 140 * 2.4;            // (the turf picture repeats 140 times over its 0..1: one repeat to 2.4 m here)
    M.land = hazeMaterial(new THREE.MeshStandardMaterial({ map: M.grass.map, normalMap: M.grass.normalMap, roughness: 1, vertexColors: true, side: THREE.DoubleSide }), 1, 'land');
    for (const s of [-1, 1]) {
      const face = sheet(xs.length - 1, deps.length - 1, (i, j, o) => {
        const x = xs[i], d = deps[j], r = wallR(nz, s, x, d), bed = bedAt(d);
        o.x = x; o.y = -d; o.z = midZ(x) + s * r;
        o.u = x / 7.5 + bed[0] * 0.37; o.v = -d / 7.5;
        const rib = 1 - Math.abs(nz(x * 0.09 + s * 7, d * 0.018, 3.3 + s) * 2 - 1);
        // every bed its own tone; dark in the gullies and where water runs down; damp and dark low down, where the spray never dries
        const streak = sstep(0.6, 0.8, nz(x * 0.55 + s * 3, d * 0.06, 8.1)) * sstep(0.5, 3, d);
        const k = (0.78 + 0.36 * nz.fbm(x * 0.07, d * 0.07, s * 4, 2)) * (0.66 + 0.46 * rib) * bed[3] * (1 - 0.34 * streak) * (1 - 0.3 * sstep(18, 40, d));
        const warm = (nz(x * 0.05, bed[0], s * 1.3) - 0.5) * 0.14;
        o.r = k * (1.0 + warm); o.g = k * 0.985; o.b = k * (0.93 - warm);
      });
      // ledges on the faces grow moss and grass
      const nor = face.attributes.normal, col = face.attributes.color, pos = face.attributes.position;
      for (let i = 0; i < col.count; i++) {
        const k = sstep(0.38, 0.75, Math.abs(nor.getY(i))) * 0.9 * sstep(0.2, 0.5, -pos.getY(i));
        if (k > 0) { const m = 0.55 + 0.6 * nz(pos.getX(i) * 0.4, pos.getY(i) * 0.4, pos.getZ(i) * 0.4); col.setXYZ(i, col.getX(i) + (0.34 * m - col.getX(i)) * k, col.getY(i) + (0.47 * m - col.getY(i)) * k, col.getZ(i) + (0.2 * m - col.getZ(i)) * k); }
      }
      const rock = new THREE.Mesh(face, M.gorge);
      rock.receiveShadow = true;
      scene.add(rock);
      // the land above: turf and scrub on the bank, forest behind it, with the rust and gold of the season in patches
      const land = sheet(xs.length - 1, backs.length - 1, (i, j, o) => {
        const x = xs[i], b = backs[j];
        o.x = x; o.y = j ? landY(nz, s, x, b) : 0; o.z = midZ(x) + s * (rimW(x) + b);
        o.u = x / TURF; o.v = b / TURF;
        const n = nz.fbm(x * 0.045, b * 0.045, s * 6, 3), au = sstep(0.5, 0.64, n * 1.22), gold = sstep(0.4, 0.62, nz(x * 0.12, b * 0.12, 4));
        const dark = 0.7 + 0.6 * nz(x * 0.21, b * 0.21, s * 2), wood = sstep(5, 12, b);
        // (near the rim the turf as it is, trodden pale where people walk; further up the darker green of what grows under firs)
        const cr = (1.25 - 0.5 * wood) + au * wood * (1.5 + 0.9 * gold), cg = (1.15 - 0.45 * wood) + au * wood * (0.1 + 0.75 * gold), cb = (0.95 - 0.3 * wood) - au * wood * 0.2;
        o.r = cr * dark; o.g = cg * dark; o.b = cb * dark;
      });
      const ground = new THREE.Mesh(land, M.land);
      ground.receiveShadow = true;
      scene.add(ground);
    }

    // ---- the river
    const lightU = this.lightU = { value: new THREE.Color(1, 1, 1) };
    const fogU = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
    const bed = (x) => rimW(x) * 0.45 - 1.2 + 4 * sstep(8, 0, Math.abs(x));
    const river = sheet(xs.length - 1, 1, (i, j, o) => { const x = xs[i]; o.x = x; o.y = RIVER_Y + 0.5; o.z = midZ(x) + (j ? 1 : -1) * (bed(x) + 6); o.u = j; o.v = x / 14; });
    river.deleteAttribute('color'); river.deleteAttribute('normal');
    const water = new THREE.Mesh(river, new THREE.ShaderMaterial({ ...RIVER, uniforms: { ...fogU(), ...this.noiseU, uLight: lightU }, fog: true, side: THREE.DoubleSide }));
    scene.add(water);
    // boulders in it
    const NB = 46, boulders = new THREE.InstancedMesh(rockGeo(17, 1), new THREE.MeshStandardMaterial({ map: this.T.stone.map, color: 0x5c625c, roughness: 1 }), NB);
    for (let i = 0; i < NB; i++) {
      const x = R.range(-120, 110), w = bed(x), sc = R.range(0.9, 3.4) * (R() < 0.2 ? 1.6 : 1);
      place(boulders, i, x, RIVER_Y + sc * 0.2, midZ(x) + R.range(-1, 1) * w, R.range(-0.4, 0.4), R() * 6.28, R.range(-0.4, 0.4), sc * R.range(0.9, 1.6), sc * R.range(0.5, 0.9), sc);
    }
    scene.add(boulders);

    // ---- the fall: where the gorge turns, the north wall faces the bridge and a stream comes over it
    let fx = 60;
    for (let x = 40; x < 100; x += 0.5) if (midZ(x) - wallR(nz, -1, x, 4) > 3.5) { fx = x; break; }
    const FH = [3.2, 1.2, 0, -2.5, -7, -13, -20, -28, -35, -40.2];
    const falls = sheet(1, FH.length - 1, (i, j, o) => {
      const y = FH[j], d = Math.max(0, -y), w = 1.5 + 0.055 * d, out = 0.7 + 1.9 * sstep(0, 14, d) + (y > 0 ? -1.4 * y : 0);
      const z = midZ(fx) - wallR(nz, -1, fx, d);
      // (the face looks west and a little south here: the water stands out from it towards the bridge)
      o.x = fx - out * 0.8; o.y = y > 0 ? landY(nz, -1, fx, 0.5) + 0.2 * y : y; o.z = z + out * 0.45 + (i ? w : -w);
      o.u = i; o.v = (40 + y) / 12;
    });
    falls.deleteAttribute('color'); falls.deleteAttribute('normal');
    const fall = new THREE.Mesh(falls, new THREE.ShaderMaterial({ ...FALLS, uniforms: { ...fogU(), ...this.noiseU, uLight: lightU }, fog: true, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
    fall.renderOrder = -6;
    scene.add(fall);
    this.fallAt = V3(fx, 0, midZ(fx) - wallR(nz, -1, fx, 20));

    // ---- mist: a veil over the river, and banks of it hanging in the gorge at different heights, each thinning out towards its rim
    this.mistU = { uCol: { value: new THREE.Color(0x9aa8a6) } };
    const veils = [];
    const bank = (x, y, z, rx, rz, a) => veils.push(tint(new THREE.PlaneGeometry(2 * rx, 2 * rz).rotateX(-Math.PI / 2).translate(x, y, z), a, a, a));
    bank(-25, -35.5, 14, 230, 160, 0.8);
    for (let i = 0; i < 18; i++) { const x = R.range(-135, 105); bank(x, R.range(-33, -16), midZ(x) + R.range(-9, 9), R.range(26, 58), R.range(15, 30), R.range(0.3, 0.62)); }
    const mist = new THREE.Mesh(mergeGeos(veils, true), new THREE.ShaderMaterial({ ...MIST, uniforms: { ...this.noiseU, ...this.mistU }, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    mist.renderOrder = -5;
    scene.add(mist);
  }

  // ---------------------------------------------------------------- the rails (kōran)
  drawRim() {
    const R = rng(9300), H = RAIL_H;
    const red = (geo, low) => { const t = R.range(0.86, 1.05); this.add(low ? 'redLow' : 'red', tint(geo, (x, y) => { const k = t * (0.72 + 0.28 * sstep(0.05, 0.9, y)); return [k, k * 0.95, k * 0.95]; })); };
    const open = (s, z) => this.openAt(s, z);
    for (const s of [-1, 1]) {
      for (let z = -RAIL_END; z <= RAIL_END; z += BAY) {
        const before = z > -RAIL_END && !open(s, z - BAY / 2), after = z < RAIL_END && !open(s, z + BAY / 2);
        const atGate = Math.abs(z) === RAIL_END;
        if (!before && !after && !atGate) continue;                       // in the middle of a gap: nothing stands
        const end = !atGate && (!before || !after), lean = end ? R.range(0.05, 0.11) : R.range(-0.008, 0.008), tip = end ? (before ? 1 : -1) * R.range(0.02, 0.06) : 0;
        // the post, its bronze cap and its shoe
        const post = rbox(0.17, H - 0.06, 0.17, 0.014, 1).translate(0, (H - 0.06) / 2 + 0.03, 0), cap = giboshi(1.05).translate(0, H - 0.03, 0);
        const shoe = new THREE.BoxGeometry(0.22, 0.07, 0.22).translate(0, 0.035, 0), band = new THREE.BoxGeometry(0.185, 0.05, 0.185).translate(0, H - 0.08, 0);
        for (const g of [post, cap, shoe, band]) put(g.rotateZ(-s * lean).rotateX(tip), s * RAIL_X, 0, z);
        red(post); this.add('bronzeLow', cap, band); this.add('blackLow', shoe);
        if (after) {
          const zc = z + BAY / 2, L = BAY - 0.17;
          // the hand rail, round and heavy; a flat rail under it; the sill; and the struts between
          red(put(new THREE.CylinderGeometry(0.056, 0.056, BAY, 8).rotateX(Math.PI / 2), s * RAIL_X, H - 0.16 + R.range(-0.003, 0.003), zc));
          red(put(turnUV(new THREE.BoxGeometry(0.06, 0.09, L), 1, 2), s * RAIL_X, 0.62, zc));
          red(put(turnUV(new THREE.BoxGeometry(0.09, 0.1, L), 1, 2), s * RAIL_X, 0.13, zc), true);
          for (const dz of [-0.5, 0, 0.5]) red(put(new THREE.BoxGeometry(0.05, 0.4, 0.05), s * RAIL_X, 0.375, zc + dz));
          for (const dz of [-0.46, 0.46]) red(put(new THREE.BoxGeometry(0.045, 0.24, 0.045), s * RAIL_X, 0.785, zc + dz));
          this.add('bronzeLow', put(new THREE.CylinderGeometry(0.064, 0.064, 0.05, 8).rotateX(Math.PI / 2), s * RAIL_X, H - 0.16, zc));
        }
        // where the rail stops it has been torn away: the three rails stand out splintered, a piece hangs, the rest lies about
        if (end) {
          const dir = before ? 1 : -1;
          for (const [y, w, h] of [[H - 0.16, 0.09, 0.09], [0.62, 0.06, 0.09], [0.13, 0.09, 0.1]]) {
            const L = R.range(0.14, 0.55), droop = R.range(0.04, 0.3);
            const stub = new THREE.BoxGeometry(w, h, L).translate(0, 0, dir * L / 2), spike = new THREE.ConeGeometry(0.04, 0.22, 4).rotateX(dir * Math.PI / 2).translate(0, 0.01, dir * (L + 0.09));
            for (const g of [stub, spike]) red(put(g.rotateX(dir * droop).rotateZ(-s * lean), s * (RAIL_X + lean * y), y, z + dir * 0.07));
          }
          red(put(new THREE.BoxGeometry(0.05, 0.7, 0.05).translate(0, -0.3, 0).rotateX(dir * 0.5).rotateZ(-s * 0.3), s * (RAIL_X + 0.06), 0.62, z + dir * 0.3));
          const lie = (geo, dx, dz, yaw) => red(put(geo, s * (RAIL_X - dx), 0.035, z + dir * dz, R.range(-0.03, 0.03), yaw, 0), true);
          lie(new THREE.BoxGeometry(0.06, 0.07, 1.25), 0.42, 0.95, R.range(-0.5, 0.5));
          lie(new THREE.BoxGeometry(0.05, 0.05, 0.42), 0.2, 0.5, R.range(-1.3, 1.3));
          lie(new THREE.BoxGeometry(0.05, 0.05, 0.36), 0.75, 1.5, R.range(-1.3, 1.3));
        }
      }
    }
    this.drawGates();
  }

  // ---------------------------------------------------------------- the gatehouses
  /** One gatehouse, built as the southern one (its gallery to the west); the northern is the same, turned round. */
  drawGates() {
    const R = rng(9400), T = this.T;
    const G = {};
    for (const k in this.acc) G[k] = [];
    const zf = GATE.front, zd = FACE_Z + 0.12, zb = 26.5, H = 4.7, XI = GATE.post, XO = 4.3, zm = (zf + zb) / 2;
    const grey = (g, k = 1) => tint(g, k * R.range(0.84, 1.02), k * R.range(0.84, 1), k * R.range(0.8, 0.98));
    const bar = (len, h, d) => turnUV(h >= 0.28 ? rbox(len, h, d, 0.018, 1) : new THREE.BoxGeometry(len, h, d), len / 2.5, 1);
    const beamX = (len, h, d, x, y, z, key = 'wood') => G[key].push(put(bar(len, h, d), x, y, z));
    const beamZ = (len, h, d, x, y, z, key = 'wood') => G[key].push(put(bar(len, h, d), x, y, z, 0, Math.PI / 2, 0));

    // ---- the abutment: dressed stone under the whole of it, standing on the rock
    G.ashlarLow.push(put(scaleUV(new THREE.BoxGeometry(11.2, 8.9, 7.9), 2.5, 4.5), 0, -4.55, 23.75));
    G.stoneLow.push(grey(put(scaleUV(rbox(11.5, 0.16, 8.1, 0.03, 1), 5, 4), 0, -0.19, 23.75), 0.92));

    // ---- posts on stone footings: four across at the front, the door wall and the back
    for (const z of [zf, zd, zb]) for (const x of [-XO, -XI, XI, XO]) {
      G.wood.push(put(rbox(0.46, H, 0.46, 0.03, 1), x, H / 2, z));
      G.stone.push(grey(put(new THREE.CylinderGeometry(0.36, 0.42, 0.14, 14), x, 0.03, z)));
      G.black.push(put(new THREE.BoxGeometry(0.5, 0.16, 0.5), x, 0.28, z), put(new THREE.BoxGeometry(0.5, 0.1, 0.5), x, H - 0.75, z));
    }
    // ---- beams: a tie through the posts, the great lintel over them, the plates that carry the roof
    for (const z of [zf, zd, zb]) {
      beamX(2 * XO + 1.5, 0.3, 0.2, 0, 3.72, z);
      beamX(2 * XO + 2.1, 0.46, 0.5, 0, H + 0.02, z);
      for (const x of [-XO, -XI, XI, XO]) {                                // bracket blocks on every post
        G.wood.push(put(new THREE.BoxGeometry(0.7, 0.2, 0.62), x, H + 0.36, z), put(new THREE.BoxGeometry(1.05, 0.18, 0.7), x, H + 0.56, z));
        G.plaster.push(put(new THREE.BoxGeometry(0.2, 0.12, 0.2), x - 0.38, H + 0.47, z + 0.2), put(new THREE.BoxGeometry(0.2, 0.12, 0.2), x + 0.38, H + 0.47, z + 0.2));
      }
    }
    for (const x of [-XO, -XI, XI, XO]) { beamZ(zb - zf + 1.7, 0.3, 0.2, x, 3.72, zm); beamZ(zb - zf + 2.2, 0.4, 0.44, x, H + 0.04, zm); }
    // ---- the band under the eaves: plaster between timbers
    G.plaster.push(put(new THREE.BoxGeometry(2 * XO - 0.1, 0.95, zb - zf - 0.1), 0, H + 1.05, zm));
    for (const z of [zf - 0.03, zb + 0.03]) { beamX(2 * XO + 0.6, 0.16, 0.14, 0, H + 0.72, z); beamX(2 * XO + 1.0, 0.2, 0.2, 0, H + 1.5, z); for (let k = -4; k <= 4; k++) G.wood.push(put(new THREE.BoxGeometry(0.12, 0.66, 0.1), k * XO / 4.2, H + 1.1, z)); }
    for (const x of [-XO - 0.03, XO + 0.03]) { beamZ(zb - zf + 0.6, 0.16, 0.14, x, H + 0.72, zm); beamZ(zb - zf + 1.0, 0.2, 0.2, x, H + 1.5, zm); for (let k = -3; k <= 3; k++) G.wood.push(put(new THREE.BoxGeometry(0.1, 0.66, 0.12), x, H + 1.1, zm + k * (zb - zf) / 6.4)); }

    // ---- the roof: tiles over a boarded underside, a ridge with its end tiles, ribs down the hips, rafter ends under the eaves
    const hx = XO + 1.75, hz = (zb - zf) / 2 + 1.55, rl = 3.1, rise = 2.75, lift = 0.5, eY = H + 1.62, ry = eY + rise;
    G.black.push(put(longRoof(hx, hz, rl, rise, lift), 0, ry, zm));
    G.wood.push(put(longRoof(hx - 0.03, hz - 0.03, rl, rise, lift, true), 0, ry, zm));
    G.black.push(put(turnUV(rbox(2 * rl + 0.9, 0.4, 0.42, 0.1, 2), 8, 1), 0, ry + 0.12, zm));
    for (const s of [-1, 1]) {
      G.black.push(put(rbox(0.16, 0.7, 0.62, 0.04, 1), s * (rl + 0.5), ry + 0.22, zm, 0, 0, -s * 0.2));
      G.bronze.push(put(new THREE.SphereGeometry(0.1, 8, 6), s * (rl + 0.55), ry + 0.64, zm));
      for (const t of [-1, 1]) {
        const pts = [];
        for (let k = 0; k <= 5; k++) { const u = k / 5; pts.push(V3(s * (rl + (hx - rl) * u), ry - rise * (1 - Math.pow(1 - u, 1.8)) + lift * u * u + 0.09, zm + t * hz * u)); }
        G.black.push(tube(pts, [0.11, 0.1, 0.1, 0.12], 6, { vScale: 2, steps: 10 }));
      }
    }
    // the edge of the eaves: a board all round, closing the gap between tiles and boarding
    {
      const pos = [], uv = [], idx = [], SEG = 10;
      const side = (pt) => {
        const base = pos.length / 3;
        for (let i = 0; i <= SEG; i++) { const sv = (i / SEG) * 2 - 1, [x, z] = pt(sv), y = -rise + lift * Math.pow(Math.abs(sv), 3); for (const dy of [0.01, -0.19]) { pos.push(x, y + dy, z); uv.push(sv * 3, dy * 3); } }
        for (let i = 0; i < SEG; i++) { const p = base + i * 2; idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); }
      };
      for (const sg of [-1, 1]) { side((sv) => [sv * hx, sg * hz]); side((sv) => [sg * hx, sv * hz]); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      G.wood.push(put(orient(g, (c, w) => w.set(c.x * hz, 0, c.z * hx)), 0, ry, zm));
    }
    for (const sg of [-1, 1]) {
      for (let k = -15; k <= 15; k++) { const sv = k / 16.5; G.wood.push(put(new THREE.BoxGeometry(0.08, 0.08, 1.5).rotateX(-sg * 0.4), sv * hx * 0.96, eY + 0.02 + lift * Math.pow(Math.abs(sv), 3) * 0.7 + 0.2, zm + sg * (hz - 0.78))); }
      for (let k = -10; k <= 10; k++) { const sv = k / 11.5; G.wood.push(put(new THREE.BoxGeometry(1.5, 0.08, 0.08).rotateZ(sg * 0.4), sg * (hx - 0.78), eY + 0.02 + lift * Math.pow(Math.abs(sv), 3) * 0.7 + 0.2, zm + sv * hz * 0.96)); }
    }

    // ---- the side walls: boards below, plaster above
    for (const s of [-1, 1]) for (const [z0, z1] of [[zf, zd], [zd, zb]]) {
      const L = z1 - z0 - 0.46, zc = (z0 + z1) / 2;
      G.pale.push(put(scaleUV(rbox(0.14, 1.25, L, 0.01, 1), 2, 1), s * XO, 0.72, zc, 0, 0, 0));
      G.plaster.push(put(new THREE.BoxGeometry(0.1, H - 1.4, L), s * XO, 1.35 + (H - 1.4) / 2, zc));
      beamZ(L, 0.12, 0.2, s * XO, 1.38, zc);
    }
    // ---- the door wall: plaster to either side, the frame, a lattice over the doors, the doors standing open into the dark
    for (const s of [-1, 1]) {
      G.plaster.push(put(new THREE.BoxGeometry(XO - XI - 0.46, H - 0.2, 0.1), s * (XO + XI) / 2, (H - 0.2) / 2, zd));
      G.pale.push(put(scaleUV(rbox(XO - XI - 0.46, 1.25, 0.14, 0.01, 1), 2, 1), s * (XO + XI) / 2, 0.72, zd));
      // a leaf of the door: heavy boards, iron bands and studs
      const leaf = [put(scaleUV(rbox(0.1, 3.75, XI - 0.1, 0.012, 1), 1, 1), 0, 1.92, (XI - 0.1) / 2)], iron = [];
      for (const y of [0.5, 1.9, 3.3]) { iron.push(put(new THREE.BoxGeometry(0.13, 0.14, XI - 0.2), 0, y, (XI - 0.1) / 2)); for (let k = 0; k < 5; k++) iron.push(put(new THREE.SphereGeometry(0.035, 6, 4), -s * 0.07, y, 0.25 + k * 0.36)); }
      for (const g of leaf) G.wood.push(put(g, s * (XI - 0.28), 0, zd + 0.2, 0, -s * 0.2, 0));
      for (const g of iron) G.black.push(put(g, s * (XI - 0.28), 0, zd + 0.2, 0, -s * 0.2, 0));
    }
    beamX(2 * XI, 0.3, 0.3, 0, 3.92, zd);
    for (let k = -6; k <= 6; k++) G.wood.push(put(new THREE.BoxGeometry(0.05, 0.5, 0.06), k * 0.27, 4.32, zd));
    // the sill, and the floor going in: lit at the door, lost further back
    G.stone.push(grey(put(scaleUV(rbox(2 * XI - 0.4, 0.1, 0.5, 0.02, 1), 3, 0.5), 0, 0.0, zd), 0.9));
    G.stone.push(tint(put(new THREE.PlaneGeometry(2 * XI - 0.4, 3.2, 1, 4).rotateX(-Math.PI / 2), 0, 0.012, zd + 1.7), (x, y, z) => { const k = 0.75 * Math.pow(sstep(zd + 2.6, zd + 0.1, z), 2); return [k, k, k]; }));
    G.darkLow.push(put(new THREE.BoxGeometry(2 * XO - 0.3, H, zb - zd - 0.2), 0, H / 2 + 0.02, (zd + zb) / 2 + 0.05));
    // the ceiling of the passage
    G.pale.push(put(scaleUV(new THREE.BoxGeometry(2 * XO, 0.06, zd - zf), 6, 2), 0, H - 0.22, (zf + zd) / 2));

    // ---- the guard room (east): boards below, a lattice window with light behind its paper, a door to the passage
    {
      const x0 = XI, x1 = XO, xc = (x0 + x1) / 2, w = x1 - x0 - 0.46, z = zf + 0.2;
      G.pale.push(put(scaleUV(rbox(w, 1.2, 0.14, 0.01, 1), 2, 1), xc, 0.7, z));
      G.plaster.push(put(new THREE.BoxGeometry(w, H - 3.1, 0.1), xc, 3.1 + (H - 3.1) / 2, z));
      G.paper.push(put(new THREE.BoxGeometry(w, 1.8, 0.03), xc, 2.2, z + 0.03));
      for (let k = 0; k <= 8; k++) G.wood.push(put(new THREE.BoxGeometry(0.035, 1.8, 0.05), x0 + 0.23 + (w * k) / 8, 2.2, z));
      for (const y of [1.33, 1.9, 2.5, 3.08]) beamX(w, 0.06, 0.07, xc, y, z);
      // the wall to the passage
      const L = zd - z - 0.3, zc = (z + zd) / 2;
      G.plaster.push(put(new THREE.BoxGeometry(0.1, H - 0.2, L), XI, (H - 0.2) / 2, zc));
      G.pale.push(put(scaleUV(rbox(0.14, 1.25, L, 0.01, 1), 2, 1), XI, 0.72, zc));
      G.wood.push(put(rbox(0.13, 2.0, 0.95, 0.012, 1), XI - 0.02, 1.02, zc + 0.5), put(rbox(0.16, 0.1, 1.2, 0.01, 1), XI - 0.02, 2.08, zc + 0.5));
      G.paper.push(put(new THREE.BoxGeometry(0.03, 0.5, 0.6), XI - 0.085, 1.55, zc + 0.5));
      for (const dz of [-0.15, 0.15]) G.wood.push(put(new THREE.BoxGeometry(0.05, 0.5, 0.03), XI - 0.1, 1.55, zc + 0.5 + dz));
    }
    // ---- the gallery (west): a boarded stage up under the roof, with a mounting block before it
    {
      const x0 = -HALF_W, x1 = -XI, xc = (x0 + x1) / 2, w = x1 - x0, z0 = zf + 0.4, zc = (z0 + FACE_Z) / 2, d = FACE_Z - z0, top = GATE.top;
      G.pale.push(put(scaleUV(rbox(w, top - 0.1, d, 0.012, 1), 3, 3), xc, (top - 0.1) / 2, zc));
      G.pale.push(put(scaleUV(rbox(w + 0.16, 0.1, d + 0.16, 0.02, 1), 3, 3), xc, top - 0.05, zc));
      for (const y of [0.55, 1.3, 2.05]) { beamX(w + 0.06, 0.1, 0.06, xc, y, z0 - 0.02); beamZ(d + 0.06, 0.1, 0.06, x1 + 0.02, y, zc); }
      for (const [px, pz] of [[x1, z0], [x1 - w / 2, z0], [x1, zc]]) G.red.push(tint(put(rbox(0.16, top + 0.02, 0.16, 0.012, 1), px, (top + 0.02) / 2, pz), 0.9, 0.86, 0.86));
      G.stone.push(grey(put(scaleUV(rbox(1.6, GATE.stepTop, 1.1, 0.045, 2), 1.2, 0.8), -3.0, GATE.stepTop / 2, zf - 0.15), 1.02));
    }
    // ---- lanterns under the front eave, either side of the passage, and a board over it with a crest
    for (const s of [-1, 1]) {
      const l = chochin(1.15);
      G.glow.push(put(l.body, s * 1.25, 3.05, zf - 0.34));
      for (const g of l.dark) G.black.push(put(g, s * 1.25, 3.05, zf - 0.34));
    }
    G.black.push(put(rbox(1.9, 0.72, 0.08, 0.02, 1), 0, H + 0.08, zf - 0.3, 0.12, 0, 0));
    G.bronze.push(put(new THREE.TorusGeometry(0.2, 0.028, 6, 20), 0, H + 0.08, zf - 0.345, 0.12, 0, 0));
    for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + k * Math.PI * 2 / 3; G.bronze.push(put(new THREE.SphereGeometry(0.055, 8, 6), Math.cos(a) * 0.085, H + 0.08 + Math.sin(a) * 0.085, zf - 0.35, 0, 0, 0, 1, 1, 0.3)); }

    // ---- the wall along the bank to either side: stone foot, plaster, a tiled coping
    for (const s of [-1, 1]) {
      const x0 = XO + 0.3, L = 9.5, xc = s * (x0 + L / 2), z = 25.6;
      G.stoneLow.push(grey(put(scaleUV(rbox(L, 0.55, 0.62, 0.03, 1), 5, 0.5), xc, 0.25, z), 0.9));
      G.plasterLow.push(put(new THREE.BoxGeometry(L, 1.75, 0.42), xc, 1.4, z));
      const roof = new THREE.BufferGeometry();
      // (a ridge roof over the wall: two slopes)
      const p = [], u = [], ix = [];
      for (const [zz, y, v] of [[-0.62, 2.22, 0], [0, 2.62, 0.5], [0, 2.62, 0.5], [0.62, 2.22, 1]]) for (const xx of [-L / 2, L / 2]) { p.push(xx, y, zz); u.push(xx / 0.8, v * 0.7); }
      ix.push(0, 2, 1, 1, 2, 3, 4, 6, 5, 5, 6, 7);
      roof.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); roof.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); roof.setIndex(ix);
      G.blackLow.push(put(orient(roof, (c, w) => w.set(0, 1, 0)), xc, 0, z), put(turnUV(rbox(L, 0.14, 0.16, 0.05, 1), 8, 1), xc, 2.66, z));
      G.woodLow.push(put(turnUV(new THREE.BoxGeometry(L, 0.1, 0.9), 4, 1), xc, 2.22, z));
      G.stoneLow.push(grey(put(rockGeo(940 + (s > 0 ? 1 : 0), 2), s * (x0 + L + 0.5), 0.5, z + 0.2, 0, R() * 6, 0, 1.5, 1.25, 1.3), 0.85));
    }

    // both gatehouses from the one set of parts
    for (const k in G) {
      if (!G[k].length) continue;
      for (const g of G[k]) { this.acc[k].push(g.clone().rotateY(Math.PI)); this.acc[k].push(g); }
    }
  }

  // ---------------------------------------------------------------- the land above: firs, far ranges
  drawScenery(scene) {
    const M = this.M, nz = this.nz, R = rng(9500), c = new THREE.Color();
    // firs on the slopes, thick above the banks and thinning into the cloud
    const firs = [];
    for (let i = 0; i < 1600 && firs.length < 300; i++) {
      const s = R() < 0.5 ? -1 : 1, x = R.range(-150, 120), b = 6.5 + Math.pow(R(), 1.7) * 95;
      if (Math.abs(x) < 30 && b < 15) continue;                           // (the trees that stand this near are grown one by one, see drawTrees)
      const y = landY(nz, s, x, b);
      if (y > 62) continue;
      firs.push([x, y - 0.5, midZ(x) + s * (rimW(x) + b), R.range(0.75, 1.5) * (1 + b / 120)]);
    }
    const firM = hazeMaterial(foliageMaterial(this.T.bough, { sway: '0.012 * length(position.xz) + 0.003 * position.y', through: 0.5, alphaTest: 0.5, roughness: 1, beyond: true }), 1, 'foliage-haze');
    const firMesh = new THREE.InstancedMesh(firGeo(rng(78)), firM, firs.length);
    firs.forEach(([x, y, z, s], i) => {
      place(firMesh, i, x, y, z, R.range(-0.04, 0.04), R() * 6.28, R.range(-0.04, 0.04), s * R.range(0.9, 1.15), s, s * R.range(0.9, 1.15));
      firMesh.setColorAt(i, c.setHSL(R.range(0.2, 0.34), R.range(0.15, 0.4), R.range(0.5, 0.82)).multiplyScalar(1.3));
    });
    scene.add(firMesh);

    // ---- the valley the river runs out into: ranges one behind the other, only shapes in the haze
    const far = [];
    const range = (x0, z0, z1, hMax, seed, base, crest) => {
      const NI = 90, NJ = 4;
      far.push(sheet(NI, NJ, (i, j, o) => {
        const u = i / NI, t = j / NJ, z = z0 + (z1 - z0) * u;
        const ridge = 1 - Math.abs(nz(u * 9 + seed, t * 1.5, seed * 0.7) * 2 - 1);
        const h = hMax * Math.sin(Math.PI * Math.min(1, t * 1.2)) * (0.25 + 1.0 * ridge * ridge) * (0.4 + 1.1 * nz.fbm(u * 4 + seed, t, 2.2, 2)) * (0.45 + 0.55 * sstep(0, 0.2, Math.min(u, 1 - u))) + 26 * Math.sin(Math.PI * Math.min(1, t * 1.2)) - 46;      // (its foot stands deep in the mist)
        o.x = x0 - 46 * t + 26 * Math.sin(u * 3.1 + seed); o.y = h; o.z = z;
        const k = sstep(-20, hMax * 0.85, h);
        o.r = base[0] + (crest[0] - base[0]) * k; o.g = base[1] + (crest[1] - base[1]) * k; o.b = base[2] + (crest[2] - base[2]) * k;
      }));
    };
    range(-205, -260, 190, 60, 3, [0.16, 0.22, 0.2], [0.3, 0.34, 0.32]);
    range(-285, -330, 300, 105, 8, [0.2, 0.25, 0.3], [0.42, 0.44, 0.48]);
    range(120, -150, 230, 70, 13, [0.17, 0.22, 0.2], [0.32, 0.34, 0.33]);
    for (const g of far) g.deleteAttribute('uv');
    const farGeo = mergeGeos(far.map((g) => { g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; }), true);
    scene.add(new THREE.Mesh(farGeo, hazeMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 0.36, 'far')));
  }

  // ---------------------------------------------------------------- trees near enough to matter: pines on the rock, maples at the gates
  drawTrees(scene) {
    const M = this.M, T = this.T, nz = this.nz, R = rng(9600);
    const needles = foliageMaterial(T.bough, { sway: '0.02', through: 0.3, alphaTest: 0.45, roughness: 1 });
    const set = (grow, shadows) => {
      const wood = [], C = new Cards();
      grow(wood, C);
      const a = new THREE.Mesh(mergeGeos(wood, true), M.bark), b = new THREE.Mesh(C.geo(), needles);
      if (shadows) { this.sh(a); this.sh(b); b.customDepthMaterial = foliageDepth(T.bough, 0.45); }
      scene.add(a, b);
    };
    // on the faces, where a ledge gives them a hold (they are looked down on from the rail)
    set((wood, C) => {
      for (const [s, x, d, sc] of [[-1, -9, 5.5, 1.5], [-1, 10, 9.5, 1.7], [-1, 22, 4, 1.4], [-1, -24, 8, 1.8], [-1, 34, 12, 1.9], [-1, -40, 5, 1.6], [1, 8.5, 6, 1.5], [1, -11, 10, 1.8], [1, 21, 7, 1.6], [1, -27, 4.5, 1.5], [1, 38, 9, 1.9], [1, -46, 11, 2.0],
        [-1, 15, 20, 2.2], [1, -18, 22, 2.3], [-1, -33, 18, 2.2], [1, 30, 19, 2.1]]) {
        const r = wallR(nz, s, x, d) - 0.2;
        growPine(R, wood, C, V3(x, -d, midZ(x) + s * r), (s < 0 ? 0 : Math.PI) + R.range(-0.5, 0.5), sc);
      }
    }, false);
    // on the bank beside each gate: old pines leaning out over the drop (the western ones stand against the sun)
    set((wood, C) => {
      for (const [x, z, out, sc] of [[-7.6, 24.9, Math.PI + 0.5, 2.5], [8.4, 25.0, Math.PI - 0.7, 1.9], [-8.2, -24.9, -0.6, 2.2], [7.4, -25.1, 0.5, 2.6], [-12.5, 25.6, Math.PI + 0.9, 1.7], [12.8, -25.4, 0.9, 1.8]]) growPine(R, wood, C, V3(x, 0.1, z), out, sc);
    }, true);

    // ---- a maple by each gate, in its autumn red
    const tex = mapleTexture();
    M.maple = foliageMaterial(tex, { sway: '0.03', through: 1.0, alphaTest: 0.36 });
    M.maple.emissive.set(0x3a0c04); M.maple.emissiveIntensity = 0.16;
    const wood = [], pos = [], nor = [], uv = [], col = [], idx = [];
    const u = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3(), o = new THREE.Vector3();
    [[10.6, 27.6, 1.2, [1.0, 0.5, 0.42]], [-10.4, -27.8, 1.3, [1.0, 0.72, 0.5]]].forEach(([x, z, s, hue]) => {
      const limbs = [], anchors = [];
      growCherry(R, s, 4, limbs, anchors);
      const yaw = R() * 6.28, cy = Math.cos(yaw), sy = Math.sin(yaw);
      for (const l of limbs) wood.push(l.rotateY(yaw).translate(x, 0.2, z));
      let cx = 0, cyy = 0, cz = 0, rad = 0;
      for (const a of anchors) { const ax = a[0] * cy + a[2] * sy, az = -a[0] * sy + a[2] * cy; a[0] = ax + x; a[1] += 0.2; a[2] = az + z; cx += a[0]; cyy += a[1]; cz += a[2]; }
      cx /= anchors.length; cyy /= anchors.length; cz /= anchors.length;
      for (const a of anchors) rad = Math.max(rad, Math.hypot(a[0] - cx, a[1] - cyy, a[2] - cz));
      for (const a of anchors) {
        const d = Math.hypot(a[0] - cx, a[1] - cyy, a[2] - cz) / rad, size = R.range(0.55, 0.92) * s, pale = R();
        const ao = (0.55 + 0.45 * sstep(0.15, 0.85, d)) * (0.8 + 0.2 * sstep(-0.6, 0.6, (a[1] - cyy) / rad));
        const cr = hue[0] * ao, cg = (hue[1] + 0.22 * pale) * ao, cb = (hue[2] + 0.1 * pale) * ao;
        for (let k = 0; k < 3; k++) {
          if (k < 2) { const an = R() * 3.14 + k * 1.57; u.set(Math.cos(an), R.range(-0.25, 0.25), Math.sin(an)).normalize(); v.set(R.range(-0.25, 0.25), 1, R.range(-0.25, 0.25)).normalize(); }
          else { const an = R() * 6.28; u.set(Math.cos(an), R.range(-0.3, 0.3), Math.sin(an)).normalize(); v.set(-Math.sin(an), R.range(-0.3, 0.3), Math.cos(an)).normalize(); }
          const base = pos.length / 3, h = size * 0.5;
          for (const [su, sv] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            o.set(a[0], a[1], a[2]).addScaledVector(u, su * h).addScaledVector(v, sv * h);
            pos.push(o.x, o.y, o.z);
            n.set(o.x - cx, (o.y - cyy) * 0.8 + rad * 0.45, o.z - cz).normalize();
            nor.push(n.x, n.y, n.z);
            uv.push(su * 0.5 + 0.5, sv * 0.5 + 0.5);
            col.push(cr, cg, cb);
          }
          idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    const trunks = this.sh(new THREE.Mesh(mergeGeos(wood, true), M.bark)), leaves = this.sh(new THREE.Mesh(g, M.maple));
    leaves.customDepthMaterial = foliageDepth(tex, 0.36);
    scene.add(trunks, leaves);
  }

  // ---------------------------------------------------------------- grass and stones on the banks
  drawVerge(scene) {
    const M = this.M, nz = this.nz, R = rng(9700), spots = [], c = new THREE.Color();
    for (let i = 0; i < 520; i++) {
      const s = R() < 0.5 ? -1 : 1, x = R.range(-26, 26), b = 0.3 + Math.pow(R(), 1.6) * 7;
      if (Math.abs(x) < 5.9 && b < 3.4) continue;                         // the gatehouse stands here
      if (Math.abs(x) < 14.6 && Math.abs(b - 1.1) < 0.5) continue;         // and the wall along the bank
      spots.push([x, landY(nz, s, x, b) - 0.04, midZ(x) + s * (rimW(x) + b), R.range(0.22, 0.6)]);
    }
    const tufts = new THREE.InstancedMesh(cardsGeo(3, false), M.tuft, spots.length);
    spots.forEach(([x, y, z, s], i) => {
      place(tufts, i, x, y, z, R.range(-0.12, 0.12), R() * 6.28, R.range(-0.12, 0.12), s * R.range(1, 1.6), s, s * R.range(1, 1.6));
      tufts.setColorAt(i, c.setHSL(R() > 0.5 ? R.range(0.1, 0.15) : R.range(0.17, 0.27), R.range(0.3, 0.55), R.range(0.45, 0.78)));
    });
    scene.add(tufts);
    const list = [];
    for (let i = 0; i < 60; i++) { const s = R() < 0.5 ? -1 : 1, x = R.range(-30, 30), b = R.range(0.1, 5); if (Math.abs(x) < 6 && b < 3.6) continue; list.push([x, landY(nz, s, x, b), midZ(x) + s * (rimW(x) + b), Math.pow(R(), 2) * 0.5 + 0.08]); }
    const rocks = new THREE.InstancedMesh(rockGeo(5, 1), M.stone, list.length);
    list.forEach(([x, y, z, s], i) => place(rocks, i, x, y + s * 0.2, z, R.range(-0.4, 0.4), R() * 6.28, R.range(-0.4, 0.4), s * R.range(0.9, 1.5), s * R.range(0.55, 0.9), s));
    scene.add(rocks);
  }

  // ---------------------------------------------------------------- nobori at the gates
  drawBanners(scene) {
    const M = this.M;
    const looks = [['#e9e2cf', '#a81c16'], ['#1f2a44', '#e9e2cf']].map(([bg, crest]) => new THREE.MeshStandardMaterial({ map: makeBannerTexture(bg, crest), side: THREE.DoubleSide, roughness: 0.95 }));
    const cloth = new THREE.PlaneGeometry(0.7, 2.8, 4, 12), cp = cloth.attributes.position;
    for (let i = 0; i < cp.count; i++) { const x = cp.getX(i) + 0.35, y = cp.getY(i); cp.setZ(i, Math.sin(y * 2.6 + x * 3) * 0.035 * (0.3 + x * 2) + Math.sin(y * 5.1) * 0.012); }
    cloth.computeVertexNormals();
    const arm = new THREE.CylinderGeometry(0.014, 0.014, 0.78, 5).rotateZ(Math.PI / 2);
    let k = 0;
    for (const e of [-1, 1]) for (const s of [-1, 1]) {
      const px = s * 4.95, pz = e * (GATE.front - 0.75);
      this.add('wood', put(new THREE.CylinderGeometry(0.026, 0.034, 5.1, 8), px, 2.35, pz), put(new THREE.SphereGeometry(0.05, 8, 6), px, 4.93, pz));
      const pivot = new THREE.Group();
      pivot.position.set(px, 4.8, pz);
      const base = e * Math.PI / 2;
      pivot.rotation.y = base;
      const ban = new THREE.Mesh(cloth, looks[k++ % 2]);
      ban.position.set(0.39, -1.45, 0);
      ban.castShadow = true;
      const rod = new THREE.Mesh(arm, M.darkWood);
      rod.position.set(0.39, -0.04, 0);
      pivot.add(ban, rod);
      scene.add(pivot);
      this.banners.push({ pivot, base, phase: rand(0, 10) });
    }
  }

  /** Tubs for the bamboo to stand in, and then everything gathered so far becomes one mesh per material. */
  drawExtras(scene) {
    const spots = this.matSpots().bamboo;
    for (let i = 0; i < spots.length; i += 3) {
      const x = (spots[i][0] + spots[i + 1][0] + spots[i + 2][0]) / 3, z = (spots[i][1] + spots[i + 1][1] + spots[i + 2][1]) / 3;
      this.add('pale', put(scaleUV(new THREE.CylinderGeometry(0.62, 0.52, 0.42, 16, 1, true), 4, 0.4), x, 0.21, z));
      this.add('black', put(new THREE.TorusGeometry(0.6, 0.02, 5, 20), x, 0.34, z, Math.PI / 2), put(new THREE.TorusGeometry(0.55, 0.02, 5, 20), x, 0.1, z, Math.PI / 2));
      this.add('straw', put(new THREE.CylinderGeometry(0.6, 0.6, 0.02, 16), x, 0.36, z));
    }
    this.flush(scene);
  }

  flush(scene) {
    const M = this.M, A = this.acc, T = this.T;
    const N = (s) => new THREE.Vector2(s, s);
    const red = M.vermilion.clone(); red.vertexColors = true; red.roughness = 0.62;
    const stone = M.stone.clone(); stone.vertexColors = true;
    const mats = {
      red, stone, black: M.tile, wood: M.darkWood, pale: M.wood, plaster: M.plaster, straw: M.straw, glow: M.glow,
      bronze: new THREE.MeshStandardMaterial({ color: 0x8c7a4a, metalness: 0.75, roughness: 0.5, normalMap: T.stone.normalMap, normalScale: N(0.3) }),
      paper: new THREE.MeshStandardMaterial({ color: 0xe6d9ba, roughness: 0.95, emissive: 0xffa050, emissiveIntensity: 0.55, normalMap: T.plaster.normalMap, normalScale: N(0.4) }),
      ashlar: new THREE.MeshStandardMaterial({ ...ashlarMaps(), color: 0x8a8680, roughness: 1, normalScale: N(1.5) }),
      pier: hazeMaterial(new THREE.MeshStandardMaterial({ map: T.wood.map, normalMap: T.wood.normalMap, color: 0x5a4a42, roughness: 0.95 }), 1, 'pier'),
      dark: new THREE.MeshBasicMaterial({ color: 0x050506, side: THREE.BackSide }),
    };
    this.paper = mats.paper;
    for (const k in A) {
      if (!A[k].length) continue;
      // (what lies low, or stands under the deck, throws no shadow that would be missed)
      const low = k.endsWith('Low'), base = low ? k.slice(0, -3) : k;
      const m = new THREE.Mesh(mergeGeos(A[k], base === 'red' || base === 'stone'), mats[base]);
      if (low) m.receiveShadow = base !== 'dark' && base !== 'pier'; else if (base === 'glow') m.castShadow = false; else this.sh(m);
      scene.add(m);
      A[k] = [];
    }
  }

  drawPlatforms() {}

  // ---------------------------------------------------------------- what drifts through the air
  /** Maple leaves, and they fly with the wind. */
  buildPetals(scene) {
    super.buildPetals(scene);
    const shape = new THREE.Shape(), lobes = [[-1.9, 0.6], [-0.95, 0.92], [0, 1.08], [0.95, 0.92], [1.9, 0.6]], r = 0.05;
    shape.moveTo(0, -0.012);
    for (const [a, l] of lobes) {
      shape.lineTo(Math.sin(a - 0.47) * r * 0.32, Math.cos(a - 0.47) * r * 0.32);
      shape.lineTo(Math.sin(a) * r * l, Math.cos(a) * r * l);
    }
    this.petalMesh.geometry.dispose();
    this.petalMesh.geometry = new THREE.ShapeGeometry(shape);
    this.petalMesh.material.emissive.set(0x3a0e04);
    const c = new THREE.Color();
    for (let i = 0; i < this.petalN; i++) this.petalMesh.setColorAt(i, c.setHSL(rand(0.0, 0.12), rand(0.7, 0.95), rand(0.34, 0.52)));
    this.petalMesh.instanceColor.needsUpdate = true;
    this.wind.set(0.9, 0, 0.25);
  }

  /** Motes in the light by day, fireflies along the rails at night. */
  buildFireflies(scene) {
    super.buildFireflies(scene);
    for (let i = 0; i < this.flyN; i++) this.flyBase.set([rand(-7.5, 7.5), rand(0.3, 3.2), rand(-HALF_L, HALF_L)], i * 4);
    this.flies.material.color.set(0x6a6456);
    this.flies.material.size = 0.045;
  }

  update(dt) {
    super.update(dt);
    const g = this.game;
    if (!this.noiseU) return;
    this.noiseU.uTime.value = this.time;
    // water and mist take their light from the same sun and sky as everything else, whatever the weather
    this.lightU.value.copy(this.sunLight.color).multiplyScalar(this.sunLight.intensity * 0.2).add(_c.copy(this.hemi.color).multiplyScalar(this.hemi.intensity * 0.42));
    this.mistU.uCol.value.copy(g.scene.fog.color).multiplyScalar(1.06);
    this.sky.material.uniforms.haze.value.copy(g.scene.fog.color);
    const night = g.weather?.key === 'night';
    if (night !== this._night) {
      this._night = night;
      this.flies.material.color.set(night ? 0xe6ff8a : 0x6a6456);
      this.flies.material.size = night ? 0.11 : 0.045;
      this.paper.emissiveIntensity = night ? 1.5 : 0.55;
    }
    // the banners stand out from their poles when a gust comes
    const br = this.breeze;
    if (br) for (const b of this.banners) b.pivot.rotation.y += -br * 0.5 * Math.sign(Math.cos(b.base) || Math.sin(b.base));
  }
}
