// Vorschlagsbox in Cloudflare: ein Durable Object (SQLite) hält die Vorschläge, eine Steckdose gibt sie an Chronos weiter.
import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import { Box, ANTWORTER, sicht } from './vorschlaege-logik.js';
import { eintraegeFuerMercato, lagerFuerGusto, pruefeGusto } from './gusto-logik.js';
import { kachelnBauen } from './kacheln-logik.js';

export class Vorschlagsbox extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS vorschlag (id TEXT PRIMARY KEY, daten TEXT NOT NULL)');
    this.box = new Box({
      alle: () => this.sql.exec('SELECT daten FROM vorschlag').toArray().map((r) => JSON.parse(r.daten)),
      holen: (id) => { const r = this.sql.exec('SELECT daten FROM vorschlag WHERE id = ?', id).toArray()[0]; return r ? JSON.parse(r.daten) : null; },
      setzen: (v) => this.sql.exec('INSERT OR REPLACE INTO vorschlag (id, daten) VALUES (?, ?)', v.id, JSON.stringify(v)),
      loeschen: (id) => this.sql.exec('DELETE FROM vorschlag WHERE id = ?', id),
    });
  }
  anlegen(e) { const r = this.box.anlegen(e); return { vorschlag: sicht(r.vorschlag), neu: r.neu }; }
  lesen(status) { return this.box.lesen(status).map(sicht); }
  antworten(id, antwort, von) { const r = this.box.antworten(id, antwort, von); return { vorschlag: sicht(r.vorschlag), geaendert: r.geaendert }; }
}

export const box = (env) => env.BOX.get(env.BOX.idFromName('haupt'));

// Steckdose für Chronos (und später Nexus OS). Cloudflare gibt die Identität des Anrufers nicht weiter, also prüft sie sich selbst.
export class Steckdose extends WorkerEntrypoint {
  async liste(anrufer) {
    if (!ANTWORTER.includes(anrufer) || anrufer === 'claude') throw new Error('Nicht erlaubt');
    return box(this.env).lesen('offen');
  }
  async antworten(anrufer, id, antwort) {
    if (!ANTWORTER.includes(anrufer) || anrufer === 'claude') throw new Error('Nicht erlaubt');
    return box(this.env).antworten(String(id), antwort, anrufer);
  }
  // Für Gusto: Lager und offene Liste aus Mercato, nur das Nötigste.
  async lager(anrufer) {
    pruefeGusto(anrufer);
    return lagerFuerGusto(await this.env.MERCATO.lager('nexarion'));
  }
  // Für Gusto, erst nach Davids Tipp in der App: fehlende Zutaten auf Mercatos Einkaufsliste.
  async einkaufAnlegen(anrufer, eintraege) {
    pruefeGusto(anrufer);
    return this.env.MERCATO.einkaufAnlegen('nexarion', eintraegeFuerMercato(eintraege));
  }

  // Für die Kacheln auf Chronos „Heute“: nur lesend, nur für Chronos, nur kleine Zahlen und Kurztexte.
  async kacheln(anrufer) {
    if (anrufer !== 'chronos') throw new Error('Nicht erlaubt');
    const e = this.env;
    return kachelnBauen({
      vertraege: () => e.FINANZPLANER.lesen('nexarion', 'vertraege'),
      sparziele: () => e.FINANZPLANER.lesen('nexarion', 'sparziele'),
      kasten: () => e.FILO.kasten('nexarion'),
      gusto: () => e.GUSTO.heute('nexarion'),
      outfit: () => e.FILO.outfit('nexarion', 'David'),
    });
  }
}
