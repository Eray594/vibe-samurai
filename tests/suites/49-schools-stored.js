// @storage {"vibesamurai.schools": {"owned": ["niten", "muso", "gibtsnicht"], "active": "niten"}, "vibesamurai.save": {"honor": 40, "total": 900, "owned": []}}
// A school chosen on an earlier visit is there again when the page loads: from the first frame, before any reset.
const { TUNE } = await import('/src/schools.js');
const S = g.schools;
check('Beim Laden ist die gespeicherte Schule gewählt', S.active === 'niten' && S.owns('niten') && S.owns('muso') && !S.owns('gibtsnicht') && !S.owns('jigen'), [S.active, [...S.owned]]);
check('… und wirkt vom ersten Bild an: zweite Klinge, weiteres Abwehrfenster, beide Seiten gedeckt', P.school === 'niten' && !!P.offBlade && P.leftHand === P.offBlade.hand && P.bothSides && Math.abs(g.perk.deflect - TUNE.niten.deflect) < 1e-9, [P.school, g.perk.deflect]);
check('… und steht im HUD und im Dōjō', $('school-label').textContent.includes('二') && $('school-label').title === 'Niten Ichi-ryū' && $('school-now').textContent.includes('Niten Ichi-ryū') && document.querySelector('#schools .item.on b').textContent === 'Niten Ichi-ryū', $('stance').textContent);
g.input.locked = true; g.started = true; g.standoff.cancel(); step(5);
check('Nach den ersten Bildern hängt die Klinge am linken Unterarm', P.offBlade.model.parent === P.parts.fArmL && P.offBlade.model.visible);
check('Die gekaufte, nicht gewählte Schule lässt sich ohne Ehre wählen, eine fremde nicht', S.choose('jigen') === false && S.choose('muso') === true && S.active === 'muso' && !P.offBlade && g.perk.deflect === 1 && Math.abs(g.perk.iai - TUNE.muso.iai) < 1e-9 && g.progress.honor === 40,
  [S.active, g.perk, g.progress.honor]);
check('Der Spielstand wird dabei bereinigt geschrieben', (() => { const s = JSON.parse(localStorage.getItem('vibesamurai.schools')); return s.active === 'muso' && s.owned.length === 2 && !s.owned.includes('gibtsnicht'); })(), localStorage.getItem('vibesamurai.schools'));
g.resetArena(); g.standoff.cancel(); step(5);
check('Ein Reset lässt die Schule, wie sie ist', S.active === 'muso' && P.school === 'muso' && Math.abs(g.perk.iai - TUNE.muso.iai) < 1e-9 && sane() === '', sane());
