// Kacheln für Chronos „Heute“: kleine Zahlen und Kurztexte, nie Rohdaten. Reine Funktionen (testbar ohne Cloudflare).
// Jedes Feld darf null sein. Was nicht aus den Daten ableitbar ist (Fälligkeitstage, Monatsrest, Outfit, Gusto), liefert diese Version nicht.
const zahl = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function geldAus(vertraege, sparziele) {
  const v = Object.values(vertraege ?? {}).map((x) => zahl(x?.betrag)).filter((b) => b !== null);
  const summe = v.length ? Math.round(v.reduce((s, b) => s + Math.abs(b), 0)) : null;
  const ziele = Object.values(sparziele ?? {})
    .filter((z) => typeof z?.name === 'string' && zahl(z.ziel) > 0 && zahl(z.bisher) !== null)
    .sort((a, b) => (zahl(a.order) ?? 1e9) - (zahl(b.order) ?? 1e9));
  const z = ziele[0];
  const sparziel = z ? { name: z.name.slice(0, 40), prozent: Math.max(0, Math.min(100, Math.round((z.bisher / z.ziel) * 100))) } : null;
  if (summe === null && !sparziel) return null;
  return { vertraege_monat: summe, sparziel };
}

export function filoAus(kasten, besitzer = /david/i) {
  const meine = (kasten ?? []).filter((t) => besitzer.test(String(t?.besitzer ?? '')));
  return Array.isArray(kasten) ? { stuecke: meine.length } : null;
}

export async function kachelnBauen(quellen) {
  const sicher = async (f) => { try { return await f(); } catch { return null; } };
  const [vertraege, sparziele, kasten] = await Promise.all([
    sicher(() => quellen.vertraege()), sicher(() => quellen.sparziele()), sicher(() => quellen.kasten()),
  ]);
  return { gusto: null, geld: geldAus(vertraege, sparziele), filo: filoAus(kasten) };
}
