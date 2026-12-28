import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eintraegeFuerMercato, lagerFuerGusto, pruefeGusto } from '../src/gusto-logik.js';

test('nur Gusto darf', () => {
  pruefeGusto('gusto');
  for (const x of ['chronos', 'nexarion', 'claude', undefined, 'GUSTO']) assert.throws(() => pruefeGusto(x), /Nicht erlaubt/);
});
test('Gusto sieht vom Lager nur das Nötigste', () => {
  const m = lagerFuerGusto({ lager: [{ name: 'Milch', menge: 1, einheit: 'l', wenig: true, ort: 'Keller', kategorie: 'Kühl', mindestbestand: 2 }], einkaufsliste: [{ eintrag: 'Kerzen', menge: 1, geschaeft: 'Spar' }] });
  assert.deepEqual(m, { lager: [{ name: 'Milch', menge: 1, einheit: 'l', wenig: true }], einkaufsliste: [{ eintrag: 'Kerzen' }] });
  assert.deepEqual(lagerFuerGusto(null), { lager: [], einkaufsliste: [] });
});
test('Einträge für Mercato werden geprüft und gekürzt', () => {
  assert.deepEqual(eintraegeFuerMercato([{ name: '  Ricotta ', menge: '250 g', extra: 'x' }]), [{ name: 'Ricotta', menge: '250 g' }]);
  assert.throws(() => eintraegeFuerMercato([]), /Einträge/);
  assert.throws(() => eintraegeFuerMercato(Array(21).fill({ name: 'a' })), /Einträge/);
  assert.throws(() => eintraegeFuerMercato([{ name: '' }]), /Name/);
  assert.equal(eintraegeFuerMercato([{ name: 'x'.repeat(100) }])[0].name.length, 60);
});
