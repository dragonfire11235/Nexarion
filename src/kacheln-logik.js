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

export function filoAus(kasten, besitzer = /david/i, outfit = null) {
  const meine = (kasten ?? []).filter((t) => besitzer.test(String(t?.besitzer ?? '')));
  const text = typeof outfit?.outfit === 'string' && outfit.outfit.trim() ? outfit.outfit.trim().slice(0, 80) : null;
  if (!Array.isArray(kasten) && !text) return null;
  return { stuecke: Array.isArray(kasten) ? meine.length : null, outfit: text };
}

// Gusto liefert heute und morgen als Kurztext (Abendessen). Mehr kommt nicht durch.
export function gustoAus(g) {
  if (!g || typeof g !== 'object') return null;
  const t = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : null);
  const r = { heute: t(g.heute), morgen: t(g.morgen) };
  return r.heute || r.morgen ? r : null;
}

export async function kachelnBauen(quellen) {
  const sicher = async (f) => { try { return await f(); } catch { return null; } };
  const [vertraege, sparziele, kasten, gusto, outfit] = await Promise.all([
    sicher(() => quellen.vertraege()), sicher(() => quellen.sparziele()), sicher(() => quellen.kasten()), sicher(() => quellen.gusto?.()), sicher(() => quellen.outfit?.()),
  ]);
  return { gusto: gustoAus(gusto), geld: geldAus(vertraege, sparziele), filo: filoAus(kasten, undefined, outfit) };
}

// Für den PC (Cake OS / Nexus OS): Gusto, Einkauf aus Mercato und Filo-Outfit. Nie Finanzen, nie Preise, nie Fotos.
export function einkaufAus(mercato) {
  if (!mercato || typeof mercato !== 'object') return null;
  const kurz = (v) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const liste = (mercato.einkaufsliste ?? []).map((e) => kurz(e.eintrag)).filter(Boolean);
  const wenig = (mercato.lager ?? []).filter((l) => l?.wenig).map((l) => kurz(l.name)).filter(Boolean);
  return { liste_anzahl: liste.length, liste: liste.slice(0, 8), wenig_anzahl: wenig.length, wenig: wenig.slice(0, 8) };
}

// Sparziele für den Sparziel-Baustein in Cake OS: nur Name, Stand, Ziel und Prozent, nie Konten oder Buchungen.
export function sparzieleAus(sparziele) {
  const liste = Object.values(sparziele ?? {})
    .filter((z) => typeof z?.name === 'string' && z.name.trim() && zahl(z.ziel) > 0 && zahl(z.bisher) !== null)
    .sort((a, b) => (zahl(a.order) ?? 1e9) - (zahl(b.order) ?? 1e9))
    .slice(0, 8)
    .map((z) => ({ name: z.name.trim().slice(0, 40), bisher: Math.round(z.bisher), ziel: Math.round(z.ziel), prozent: Math.max(0, Math.min(100, Math.round((z.bisher / z.ziel) * 100))) }));
  return liste.length ? liste : null;
}

export async function kachelnFuerPc(quellen) {
  const sicher = async (f) => { try { return await f(); } catch { return null; } };
  const [gusto, mercato, outfit, sparziele] = await Promise.all([sicher(() => quellen.gusto?.()), sicher(() => quellen.mercato?.()), sicher(() => quellen.outfit?.()), sicher(() => quellen.sparziele?.())]);
  const text = typeof outfit?.outfit === 'string' && outfit.outfit.trim() ? outfit.outfit.trim().slice(0, 80) : null;
  return { gusto: gustoAus(gusto), einkauf: einkaufAus(mercato), filo: text ? { outfit: text } : null, sparziele: sparzieleAus(sparziele) };
}
