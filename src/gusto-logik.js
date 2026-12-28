// Für Gusto (Essensplan): was von Mercato durch Nexarion darf. Reine Funktionen, ohne Cloudflare-Import.
// Gusto sieht vom Lager nur Name, Menge, Einheit und „wenig“, von der Liste nur den Eintrag. Kein Ort, keine Preise.
export const GUSTO = 'gusto';
export const MAX_EINTRAEGE = 20;

export function pruefeGusto(anrufer) {
  if (anrufer !== GUSTO) throw new Error('Nicht erlaubt');
}

export function lagerFuerGusto(mercato) {
  return {
    lager: (mercato?.lager ?? []).map((l) => ({ name: l.name, menge: l.menge, einheit: l.einheit ?? null, wenig: !!l.wenig })),
    einkaufsliste: (mercato?.einkaufsliste ?? []).map((e) => ({ eintrag: e.eintrag })),
  };
}

// Prüft, was Gusto auf Davids Tipp an die Einkaufsliste schicken will. Nur Name und Menge als kurzer Text.
export function eintraegeFuerMercato(eintraege) {
  if (!Array.isArray(eintraege) || eintraege.length === 0 || eintraege.length > MAX_EINTRAEGE) throw new Error(`1 bis ${MAX_EINTRAEGE} Einträge`);
  return eintraege.map((e) => {
    const name = String(e?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name) throw new Error('Name fehlt');
    return { name, menge: String(e?.menge ?? '').trim().replace(/\s+/g, ' ').slice(0, 20) };
  });
}
