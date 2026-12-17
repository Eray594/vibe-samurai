// The road of the Rōnin-Reise (journey.js): a province as rows of places, drawn from a seed. Nothing here
// knows the game: the same seed and the same options always give the same road, which is what makes a run
// repeatable and a save small (the seed is kept, not the road).
//
//   makeRoad(seed, opt)   opt: { shadow, camp, battle, nemesis }: which kinds of place may appear at all
//   road.rows[r]          the places of stage r + 1, top to bottom
//   road.nodes[id]        { id, row, lane, act, kind, x, y, next: [ids of the row after], gate }
//   checkRoad(road)       '' when the road holds what it promises, else what is wrong with it
//
// What the shape promises: every place can be reached from the start and leads to the end; a place offers at
// most three ways on; the acts end in one place nobody gets round (a gatekeeper, the nemesis, the daimyō);
// the row before the daimyō is rest only, so no path reaches him without a chance to dress wounds.

/** The game's seeded stream (as in goals.js; repeated here so this file needs nothing else). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const KINDS = {
  duel: { name: 'Duell', glyph: '斬', fight: true, text: 'Ein einzelner, starker Gegner' },
  ambush: { name: 'Hinterhalt', glyph: '伏', fight: true, text: 'Du bist umstellt' },
  skirmish: { name: 'Wegelagerer', glyph: '賊', fight: true, text: 'Mehrere Wellen' },
  shadow: { name: 'Schatten', glyph: '影', fight: true, text: 'Der Schatten eines anderen Kämpfers' },
  camp: { name: 'Nachtlager', glyph: '夜', fight: true, text: 'Schleiche dich nachts durchs Lager' },
  battle: { name: 'Feldschlacht', glyph: '軍', fight: true, text: 'Zwei Heere, du mittendrin' },
  nemesis: { name: 'Erzfeind', glyph: '仇', fight: true, text: 'Er hat auf dich gewartet' },
  daimyo: { name: 'Daimyō', glyph: '城', fight: true, text: 'Der Herr der Provinz und seine Garde' },
  shrine: { name: 'Schrein', glyph: '社', fight: false, text: 'Rasten oder beten' },
  smith: { name: 'Schmied', glyph: '鍛', fight: false, text: 'Verbände, Rauch, Schliff – gegen Mon' },
  dojo: { name: 'Dōjō', glyph: '道', fight: false, text: 'Ein Meister lehrt dich etwas' },
};
export const ACTS = ['Das Grenzland', 'Die Reisfelder', 'Die Burgstadt'];
export const ROMAN = ['I', 'II', 'III', 'IV'];
const REST = ['shrine', 'smith', 'dojo'];

/** A seed as it is shown and typed: six letters and digits. */
export const seedText = (seed) => (seed >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(-6);

export function makeRoad(seed, opt = {}) {
  seed >>>= 0;
  const rnd = mulberry32((seed ^ 0x5bd1e995) >>> 0);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const lens = [3, 3 + (rnd() < 0.5 ? 1 : 0), 4 + (rnd() < 0.5 ? 1 : 0)];
  const ends = [lens[0] - 1, lens[0] + lens[1] - 1, lens[0] + lens[1] + lens[2] - 1];
  const R = ends[2] + 1;
  const actOf = (r) => (r <= ends[0] ? 0 : r <= ends[1] ? 1 : 2);
  const nemRow = opt.nemesis ? ends[rnd() < 0.5 ? 0 : 1] : -1;
  const rows = [], nodes = [];
  let lastRest = '';
  for (let r = 0; r < R; r++) {
    const act = actOf(r);
    let kinds;
    if (r === R - 1) kinds = ['daimyo'];
    else if (r === R - 2) kinds = rnd() < 0.5 ? ['shrine', 'smith'] : ['smith', 'shrine'];
    else if (r === ends[0] || r === ends[1]) kinds = [r === nemRow ? 'nemesis' : 'duel'];
    else {
      const n = r === 0 ? 2 + (rnd() < 0.4 ? 1 : 0) : rnd() < 0.55 ? 2 : 3;
      // what there is to fight here, by weight: later acts ambush more, and bring what other parts of the game offer
      const pool = [['duel', 3], ['skirmish', 3], ['ambush', act ? 3 : 1.5]];
      if (opt.shadow && act > 0) pool.push(['shadow', 1.6]);
      if (opt.camp && r > 0) pool.push(['camp', 1.6]);
      if (opt.battle && act > 0) pool.push(['battle', 1.4]);
      const fight = (not) => {
        for (let t = 0; t < 8; t++) {
          let sum = 0;
          for (const p of pool) sum += p[1];
          let v = rnd() * sum, k = pool[0][0];
          for (const p of pool) { v -= p[1]; if (v <= 0) { k = p[0]; break; } }
          if (!not.includes(k)) return k;
        }
        return pool.find((p) => !not.includes(p[0]))[0];
      };
      kinds = [];
      for (let i = 0; i < n; i++) kinds.push(fight(kinds));
      // at most one place of rest in a row, never in the first, and not the same kind twice running
      if (r > 0 && rnd() < 0.62) {
        const k = pick(REST.filter((x) => x !== lastRest));
        kinds[Math.floor(rnd() * n)] = k;
        lastRest = k;
      }
    }
    const row = [];
    for (let i = 0; i < kinds.length; i++) {
      const single = kinds.length === 1;
      const node = {
        id: nodes.length, row: r, lane: i, act, kind: kinds[i], next: [], gate: single && r < R - 1,
        x: R > 1 ? r / (R - 1) : 0,
        y: single ? 0.5 : (i + 0.5) / kinds.length + (rnd() - 0.5) * 0.1,
      };
      nodes.push(node); row.push(node);
    }
    rows.push(row);
  }
  // an act with no shrine and no smith in it gets a shrine in its middle (the last act has its rest row)
  for (let a = 0; a < 2; a++) {
    const from = a ? ends[0] + 1 : 1, to = ends[a] - 1;
    let has = false;
    for (let r = from; r <= to; r++) for (const n of rows[r]) if (n.kind === 'shrine' || n.kind === 'smith') has = true;
    if (!has && to >= from) { const row = rows[Math.floor((from + to + 1) / 2)]; (row.find((n) => !KINDS[n.kind].fight) || row[Math.floor(rnd() * row.length)]).kind = 'shrine'; }
  }
  // ways on: never crossing, every place with one in and one out, now and then a second
  for (let r = 0; r < R - 1; r++) {
    const A = rows[r], B = rows[r + 1], n = A.length, m = B.length, E = [];
    const has = (i, j) => E.some((e) => e[0] === i && e[1] === j);
    const add = (i, j) => { if (!has(i, j)) E.push([i, j]); };
    for (let i = 0; i < n; i++) add(i, n === 1 ? 0 : Math.round(i * (m - 1) / (n - 1)));
    for (let j = 0; j < m; j++) add(m === 1 ? 0 : Math.round(j * (n - 1) / (m - 1)), j);
    if (n === 1) for (let j = 0; j < m; j++) add(0, j);
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      if (has(i, j) || rnd() > 0.3) continue;
      if (!E.some((e) => (e[0] < i && e[1] > j) || (e[0] > i && e[1] < j))) add(i, j);
    }
    E.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const [i, j] of E) A[i].next.push(B[j].id);
  }
  return { seed, opt: { shadow: !!opt.shadow, camp: !!opt.camp, battle: !!opt.battle, nemesis: !!opt.nemesis }, rows, nodes, ends, stages: R };
}

/** Does the road hold what it promises? '' or what is wrong. */
export function checkRoad(road) {
  const { rows, nodes, stages, opt } = road;
  if (stages < 10 || stages > 12 || rows.length !== stages) return `Länge ${stages}`;
  if (rows[stages - 1].length !== 1 || rows[stages - 1][0].kind !== 'daimyo') return 'kein Daimyō am Ende';
  if (rows[0].length < 2 || rows[0].length > 3 || rows[0].some((n) => !KINDS[n.kind].fight)) return 'der Anfang';
  if (rows[stages - 2].some((n) => n.kind !== 'shrine' && n.kind !== 'smith')) return 'keine Rast vor dem Daimyō';
  const into = nodes.map(() => 0);
  let nem = 0;
  for (const n of nodes) {
    if (!KINDS[n.kind]) return `unbekannter Ort ${n.kind}`;
    if (n.kind === 'nemesis') { nem++; if (rows[n.row].length !== 1) return 'der Erzfeind lässt sich umgehen'; }
    if ((n.kind === 'shadow' && !opt.shadow) || (n.kind === 'camp' && !opt.camp) || (n.kind === 'battle' && !opt.battle) || (n.kind === 'nemesis' && !opt.nemesis)) return `${n.kind} ohne Erlaubnis`;
    if (n.kind === 'daimyo' && n.row !== stages - 1) return 'Daimyō mitten auf dem Weg';
    if (n.row < stages - 1 && (n.next.length < 1 || n.next.length > 3)) return `Ort ${n.id}: ${n.next.length} Wege`;
    if (n.row === stages - 1 && n.next.length) return 'ein Weg hinter dem Ende';
    for (const id of n.next) { if (nodes[id]?.row !== n.row + 1) return `Ort ${n.id}: Weg überspringt eine Etappe`; into[id]++; }
    for (const a of n.next) for (const b of n.next) if (a < b && nodes[a].lane > nodes[b].lane) return 'Wege ungeordnet';
  }
  if (nem !== (opt.nemesis ? 1 : 0)) return `${nem} Erzfeinde`;
  for (const n of nodes) if (n.row > 0 && !into[n.id]) return `Ort ${n.id} ist nicht erreichbar`;
  for (const row of rows) {
    if (row.length > 3) return 'zu breit';
    if (row.filter((n) => !KINDS[n.kind].fight).length > 1 && row !== rows[stages - 2]) return 'zwei Rasten in einer Etappe';
    for (let i = 0; i < row.length; i++) for (let j = i + 1; j < row.length; j++) {
      // ways must not cross: whoever stands higher never leads lower than his neighbour's highest way
      const a = row[i].next.map((id) => nodes[id].lane), b = row[j].next.map((id) => nodes[id].lane);
      if (a.length && b.length && Math.max(...a) > Math.min(...b)) return 'Wege kreuzen sich';
    }
  }
  return '';
}
