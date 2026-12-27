// Vorschlagsbox: reine Logik ohne Cloudflare. Der Speicher wird von außen gereicht (Durable Object oder Test).
// Erste Version: Nexarion merkt sich nur die Antworten. Es führt nichts aus (das kommt in Stufe 3, mit Protokoll und Rückgängig).
export const APPS = ['chronos', 'mercato', 'filo', 'finanzplaner', 'gusto', 'sonstiges'];
export const ANTWORTER = ['chronos', 'nexus-os', 'claude'];
export const MAX_OFFEN = 50;
const BEHALTEN_TAGE = 30;

const text = (v, max, name, pflicht = false) => {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (!t) { if (pflicht) throw new Error(`${name} fehlt`); return ''; }
  if (t.length > max) throw new Error(`${name} ist zu lang (höchstens ${max} Zeichen)`);
  return t;
};

export function pruefeNeu(e) {
  if (!e || typeof e !== 'object') throw new Error('Eingabe fehlt');
  if (!APPS.includes(e.app)) throw new Error(`app muss eines sein von: ${APPS.join(', ')}`);
  const punkte = Array.isArray(e.punkte) ? e.punkte.slice(0, 8).map((p) => text(p, 40, 'punkte')).filter(Boolean) : [];
  return {
    schluessel: text(e.schluessel, 80, 'schluessel', true),
    app: e.app,
    titel: text(e.titel, 120, 'titel', true),
    text: text(e.text, 400, 'text'),
    punkte,
    ja_text: text(e.ja_text, 30, 'ja_text') || 'Ja',
    nein_text: text(e.nein_text, 30, 'nein_text') || 'Nein',
  };
}

export class Box {
  // speicher: { alle(): Vorschlag[], holen(id), setzen(v), loeschen(id) }
  constructor(speicher, jetzt = () => Date.now(), neueId = () => crypto.randomUUID().slice(0, 8)) {
    this.s = speicher; this.jetzt = jetzt; this.neueId = neueId;
  }

  anlegen(eingabe) {
    const n = pruefeNeu(eingabe);
    const alle = this.s.alle();
    const vorhanden = alle.find((v) => v.schluessel === n.schluessel);
    if (vorhanden) return { vorschlag: vorhanden, neu: false };
    if (alle.filter((v) => v.status === 'offen').length >= MAX_OFFEN) throw new Error(`Die Box ist voll (${MAX_OFFEN} offene Vorschläge)`);
    const grenze = this.jetzt() - BEHALTEN_TAGE * 864e5;
    for (const v of alle) if (v.status !== 'offen' && v.beantwortet < grenze) this.s.loeschen(v.id);
    const v = { id: this.neueId(), ...n, status: 'offen', erstellt: this.jetzt(), beantwortet: null, von: null, ausgefuehrt: false };
    this.s.setzen(v);
    return { vorschlag: v, neu: true };
  }

  lesen(status = 'offen') {
    const alle = this.s.alle().sort((a, b) => b.erstellt - a.erstellt);
    return status === 'alle' ? alle : alle.filter((v) => v.status === status);
  }

  antworten(id, antwort, von) {
    if (!ANTWORTER.includes(von)) throw new Error('Unbekannter Absender');
    if (antwort !== 'ja' && antwort !== 'nein') throw new Error('Antwort muss ja oder nein sein');
    const v = this.s.holen(id);
    if (!v) throw new Error('Vorschlag nicht gefunden');
    if (v.status !== 'offen') return { vorschlag: v, geaendert: false }; // erste Antwort gilt, auch wenn das zweite Gerät später tippt
    const neu = { ...v, status: antwort, beantwortet: this.jetzt(), von, ausgefuehrt: false };
    this.s.setzen(neu);
    return { vorschlag: neu, geaendert: true };
  }
}

// Was Apps und Claude sehen: nur diese Felder.
export const sicht = (v) => ({
  id: v.id, app: v.app, titel: v.titel, text: v.text, punkte: v.punkte, ja_text: v.ja_text, nein_text: v.nein_text,
  status: v.status, erstellt: new Date(v.erstellt).toISOString(), beantwortet: v.beantwortet ? new Date(v.beantwortet).toISOString() : null,
  von: v.von, ausgefuehrt: v.ausgefuehrt,
});
