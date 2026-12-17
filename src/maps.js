// The places to fight in. Which one is built is decided once, when the page loads (the main menu
// stores the choice and loads the page again).
// `without`: modes the map cannot host. `swap`: kinds of opponent it has no room for, and who comes instead.
export const MAPS = {
  yard: { key: 'yard', name: 'Dōjō-Hof', desc: 'Ummauerter Hof in der Abenddämmerung' },
  cliff: { key: 'cliff', name: 'Wolkengipfel', desc: 'Schrein auf dem Fels über den Wolken · wer über die Kante geht, fällt' },
  // (the defense's fort is a ring six metres across with three gates: no room for it between two rails; and none to ride)
  bridge: { key: 'bridge', name: 'Nebelbrücke', desc: 'Befestigte Brücke über der Schlucht · schmal, Tore an beiden Enden, Lücken im Geländer · Windstöße', without: ['defense'], swap: { rider: 'samurai' } },
};
export const MAP_ORDER = ['yard', 'cliff', 'bridge'];

/** `?map=` in the address wins (for tools and tests), then the stored choice. */
export function chosenMap(settings) {
  let q = null;
  try { q = new URLSearchParams(location.search).get('map'); } catch { /* no address to read */ }
  return MAPS[q] ? q : MAPS[settings?.map] ? settings.map : 'yard';
}
