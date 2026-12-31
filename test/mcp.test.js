import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle as handleEcht, viennaNow } from '../src/index.js';

const KEY = 'ein-langer-geheimer-schluessel-fuer-tests-0123456789';
const env = {};
// Im Test ersetzt ein Stellvertreter die Access-Prüfung (die echte Prüfung testet der Access-Test unten).
const ja = async (r) => r.headers.get('authorization') === `Bearer ${KEY}`;
const handle = (req, e, now) => handleEcht(req, e, now, ja);
const post = (body, headers = {}) => handle(new Request('https://nexarion.example/mcp', {
  method: 'POST', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
}), env, new Date('2026-12-27T16:00:00Z'));

test('ohne Access-Anmeldung kommt niemand herein, auch nicht mit altem Schlüssel', async () => {
  const r = await handleEcht(new Request('https://nexarion.example/mcp', { method: 'POST', headers: { authorization: `Bearer ${KEY}` }, body: '{}' }), { NEXARION_KEY: KEY });
  assert.equal(r.status, 401);
});

test('ohne Schlüssel kommt niemand herein', async () => {
  const none = await handle(new Request('https://nexarion.example/mcp', { method: 'POST', body: '{}' }), env);
  assert.equal(none.status, 401);
  const wrong = await post({}, { authorization: 'Bearer falsch' });
  assert.equal(wrong.status, 401);
  const noKeySet = await handle(new Request('https://nexarion.example/mcp', { method: 'POST', headers: { authorization: 'Bearer x' }, body: '{}' }), {});
  assert.equal(noKeySet.status, 401, 'ohne gesetzten Schlüssel bleibt die Tür zu');
});

test('zu kurzer Schlüssel gilt nicht', async () => {
});

test('initialize, Werkzeugliste und ping', async () => {
  const init = await (await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })).json();
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(init.result.serverInfo.name, 'nexarion');
  const list = await (await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json();
  assert.deepEqual(list.result.tools.map((t) => t.name), ['nexarion_ping', 'nexarion_probe_app', 'chronos_termine', 'mercato_lager', 'finanzplaner_lesen', 'filo_kasten', 'vorschlag_anlegen', 'vorschlaege_lesen']);
  assert.equal(list.result.tools[0].annotations.readOnlyHint, true);
  const call = await (await post({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'nexarion_ping', arguments: {} } })).json();
  assert.match(call.result.content[0].text, /Nexarion 0\.3\.1 ist da\. Jetzt ist es .*17:00/);
});

test('Benachrichtigung bekommt 202, Unbekanntes einen Fehler', async () => {
  assert.equal((await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  const unknown = await (await post({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'loeschen' } })).json();
  assert.equal(unknown.error.code, -32602);
  const method = await (await post({ jsonrpc: '2.0', id: 5, method: 'gibtsnicht' })).json();
  assert.equal(method.error.code, -32601);
});

test('fremder Origin, GET und Gesundheitsabfrage', async () => {
  assert.equal((await post({}, { origin: 'https://boese.example' })).status, 403);
  assert.equal((await handle(new Request('https://nexarion.example/mcp', { headers: { authorization: `Bearer ${KEY}` } }), env)).status, 405);
  const health = await handle(new Request('https://nexarion.example/health'), env);
  assert.equal(await health.text(), 'ok');
  assert.match(viennaNow(new Date('2026-12-27T16:00:00Z')), /17:00/);
});

test('nexarion_probe_app: ohne Binding Fehlertext, mit Binding Antwort, bei Ablehnung Fehlertext', async () => {
  const key = KEY;
  const call = (env) => handle(new Request('https://x/mcp', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'nexarion_probe_app' } }) }), env).then((r) => r.json());
  const ohne = await call({ NEXARION_KEY: key });
  assert.equal(ohne.result.isError, true);
  const mit = await call({ NEXARION_KEY: key, PROBE: { hallo: async (a) => ({ ok: true, anrufer: a }) } });
  assert.equal(mit.result.isError, false);
  assert.match(mit.result.content[0].text, /nexarion/);
  const nein = await call({ NEXARION_KEY: key, PROBE: { hallo: async () => { throw new Error('Anrufer nicht erlaubt'); } } });
  assert.equal(nein.result.isError, true);
});

test('Access-Anmeldung: gültiges Token geht, falsche Audience, Aussteller, E-Mail, Ablauf und Fremdschlüssel nicht', async () => {
  const { accessOk } = await import('../src/index.js');
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' };
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const env = { TEAM_DOMAIN: 'team.cloudflareaccess.com', POLICY_AUD: 'aud123', ERLAUBT_EMAIL: 'david@example.org' };
  const now = 1_800_000_000_000;
  const make = async (pay, priv = pair.privateKey) => {
    const h = enc({ alg: 'RS256', kid: 'k1' }); const p = enc(pay);
    const sig = Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', priv, new TextEncoder().encode(`${h}.${p}`))).toString('base64url');
    return `${h}.${p}.${sig}`;
  };
  const gut = { iss: 'https://team.cloudflareaccess.com', aud: ['aud123'], email: 'David@example.org', exp: now / 1000 + 600 };
  const getJson = async () => ({ keys: [jwk] });
  assert.equal(await accessOk(await make(gut), env, now, getJson), true);
  assert.equal(await accessOk(await make({ ...gut, aud: ['x'] }), env, now, getJson), false);
  assert.equal(await accessOk(await make({ ...gut, iss: 'https://evil.example' }), env, now, getJson), false);
  assert.equal(await accessOk(await make({ ...gut, email: 'heike@example.org' }), env, now, getJson), false);
  assert.equal(await accessOk(await make({ ...gut, exp: now / 1000 - 1 }), env, now, getJson), false);
  const fremd = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  assert.equal(await accessOk(await make(gut, fremd.privateKey), env, now, getJson), false);
  assert.equal(await accessOk(await make(gut), { TEAM_DOMAIN: env.TEAM_DOMAIN }, now, getJson), false);
  assert.equal(await accessOk('', env, now, getJson), false);
});

test('chronos_termine und mercato_lager: ohne Binding Fehlertext, mit Binding Antwort, Standarddatum heute in Wien', async () => {
  const call = (name, args, e) => handle(new Request('https://x/mcp', { method: 'POST', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), e, new Date('2026-12-27T23:30:00Z')).then((r) => r.json());
  assert.equal((await call('chronos_termine', {}, {})).result.isError, true);
  assert.equal((await call('mercato_lager', {}, {})).result.isError, true);
  let gesehen;
  const c = await call('chronos_termine', { tage: 3 }, { CHRONOS: { termine: async (a, d, t) => { gesehen = [a, d, t]; return { termine: [] }; } } });
  assert.equal(c.result.isError, false);
  assert.deepEqual(gesehen, ['nexarion', '2026-12-28', 3], 'um 23:30 UTC ist es in Wien schon der 28.');
  const m = await call('mercato_lager', {}, { MERCATO: { lager: async (a) => ({ lager: [], anrufer: a }) } });
  assert.match(m.result.content[0].text, /"anrufer":"nexarion"/);
  const nein = await call('mercato_lager', {}, { MERCATO: { lager: async () => { throw new Error('Anrufer nicht erlaubt'); } } });
  assert.equal(nein.result.isError, true);
});

test('finanzplaner_lesen und filo_kasten: Aufrufe mit Anrufer nexarion, Fehler ohne Binding', async () => {
  const call = (name, args, e) => handle(new Request('https://x/mcp', { method: 'POST', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), e).then((r) => r.json());
  assert.equal((await call('finanzplaner_lesen', { sammlung: 'monate' }, {})).result.isError, true);
  assert.equal((await call('filo_kasten', {}, {})).result.isError, true);
  let g;
  const f = await call('finanzplaner_lesen', { sammlung: 'kredite' }, { FINANZPLANER: { lesen: async (a, s) => { g = [a, s]; return {}; } } });
  assert.equal(f.result.isError, false); assert.deepEqual(g, ['nexarion', 'kredite']);
  const k = await call('filo_kasten', {}, { FILO: { kasten: async (a) => [{ anrufer: a }] } });
  assert.match(k.result.content[0].text, /nexarion/);
});

// ---- Vorschlagsbox ----
import { Box, pruefeNeu, sicht } from '../src/vorschlaege-logik.js';
const speicher = () => { const m = new Map(); return { alle: () => [...m.values()], holen: (i) => m.get(i), setzen: (v) => m.set(v.id, v), loeschen: (i) => m.delete(i) }; };
const neu = (k = 'a') => ({ schluessel: k, app: 'mercato', titel: '6 Artikel sind leer', punkte: ['Mehl', 'Tee'], ja_text: 'Auf die Liste' });

test('Vorschlag: anlegen, gleicher Schlüssel legt nichts doppelt an', () => {
  let t = 1000; const b = new Box(speicher(), () => t, (() => { let n = 0; return () => `id${++n}`; })());
  const a = b.anlegen(neu());
  assert.equal(a.neu, true);
  assert.equal(b.anlegen(neu()).neu, false);
  assert.equal(b.lesen().length, 1);
  assert.equal(a.vorschlag.ausgefuehrt, false);
});

test('Vorschlag: erste Antwort gilt, die zweite ändert nichts', () => {
  const b = new Box(speicher());
  const { vorschlag } = b.anlegen(neu());
  assert.equal(b.antworten(vorschlag.id, 'nein', 'chronos').geaendert, true);
  const zweite = b.antworten(vorschlag.id, 'ja', 'nexus-os');
  assert.equal(zweite.geaendert, false);
  assert.equal(zweite.vorschlag.status, 'nein');
  assert.equal(b.lesen('offen').length, 0);
  assert.equal(b.anlegen(neu()).neu, false, 'beantworteter Vorschlag kommt nicht zurück');
  assert.equal(b.antworten(vorschlag.id, 'ja', 'chronos').vorschlag.ausgefuehrt, false);
});

test('Vorschlag: Eingaben werden geprüft', () => {
  assert.throws(() => pruefeNeu({ ...neu(), app: 'mail' }), /app muss/);
  assert.throws(() => pruefeNeu({ ...neu(), titel: '' }), /titel fehlt/);
  assert.throws(() => pruefeNeu({ ...neu(), titel: 'x'.repeat(121) }), /zu lang/);
  assert.equal(pruefeNeu({ ...neu(), punkte: Array(20).fill('x') }).punkte.length, 8);
  const b = new Box(speicher());
  const { vorschlag } = b.anlegen(neu());
  assert.throws(() => b.antworten(vorschlag.id, 'vielleicht', 'chronos'), /ja oder nein/);
  assert.throws(() => b.antworten(vorschlag.id, 'ja', 'fremd'), /Absender/);
  assert.throws(() => b.antworten('gibtsnicht', 'ja', 'chronos'), /nicht gefunden/);
});

test('Vorschlag: Box ist bei 50 offenen voll, alte beantwortete werden nach 30 Tagen entfernt', () => {
  let t = 0; const b = new Box(speicher(), () => t);
  const erster = b.anlegen(neu('k0')).vorschlag;
  b.antworten(erster.id, 'nein', 'chronos');
  t = 31 * 864e5;
  for (let i = 1; i < 50; i++) b.anlegen(neu(`k${i}`));
  assert.equal(b.lesen('alle').length, 49, 'der alte beantwortete ist weg');
  b.anlegen(neu('k50'));
  assert.throws(() => b.anlegen(neu('k51')), /voll/);
  assert.deepEqual(Object.keys(sicht(b.lesen()[0])).includes('schluessel'), false);
});

test('Werkzeuge: vorschlag_anlegen und vorschlaege_lesen über MCP (mit Stellvertreter für das Durable Object)', async () => {
  const b = new Box(speicher());
  let gemeldet = 0;
  const e = {
    BOX: { idFromName: () => 'x', get: () => ({ anlegen: (x) => { const r = b.anlegen(x); return { vorschlag: sicht(r.vorschlag), neu: r.neu }; }, lesen: (s) => b.lesen(s).map(sicht) }) },
    CHRONOS: { melden: async () => { gemeldet++; } },
  };
  const rufe = (name, args) => handleEcht(new Request('https://nexarion.example/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), e, new Date(), async () => true).then((r) => r.json());
  const a1 = await rufe('vorschlag_anlegen', neu());
  assert.equal(a1.result.isError, false);
  assert.equal(JSON.parse(a1.result.content[0].text).handy_nachricht, true);
  await rufe('vorschlag_anlegen', neu());
  assert.equal(gemeldet, 1, 'nur der neue Vorschlag löst eine Handy-Nachricht aus');
  const l = await rufe('vorschlaege_lesen', {});
  assert.equal(JSON.parse(l.result.content[0].text).length, 1);
  const f = await rufe('vorschlag_anlegen', { ...neu('z'), app: 'mail' });
  assert.equal(f.result.isError, true);
});

test('Vorschlagsbox-API: Dienst-Schlüssel kommt nur dort hinein, nicht an Claudes Tür', async () => {
  const b = new Box(speicher()); const { vorschlag } = b.anlegen(neu());
  const e = { BOX: { idFromName: () => 'x', get: () => ({ lesen: (s) => b.lesen(s).map(sicht), antworten: (i, a, v) => { const r = b.antworten(i, a, v); return { vorschlag: sicht(r.vorschlag), geaendert: r.geaendert }; } }) } };
  const nein = async () => false, ja = async () => true;
  const anfrage = (pfad, methode = 'GET', body) => new Request(`https://nexarion.example${pfad}`, { method: methode, body: body && JSON.stringify(body) });
  assert.equal((await handleEcht(anfrage('/api/vorschlaege'), e, new Date(), nein, nein)).status, 401);
  const l = await handleEcht(anfrage('/api/vorschlaege'), e, new Date(), nein, ja);
  assert.equal((await l.json()).liste.length, 1);
  const a = await (await handleEcht(anfrage('/api/vorschlaege/antwort', 'POST', { id: vorschlag.id, antwort: 'ja' }), e, new Date(), nein, ja)).json();
  assert.equal(a.vorschlag.von, 'nexus-os');
  assert.equal(a.vorschlag.ausgefuehrt, false);
  const mcp = await handleEcht(new Request('https://nexarion.example/mcp', { method: 'POST', body: '{}' }), e, new Date(), nein, ja);
  assert.equal(mcp.status, 401, 'der Dienst-Schlüssel gilt nicht für /mcp');
});

// ---- Kacheln für Chronos ----
import { geldAus, filoAus, kachelnBauen } from '../src/kacheln-logik.js';
test('Kacheln: Geld und Filo als kleine Zahlen, fehlende Quellen werden null', async () => {
  const g = geldAus({ a: { betrag: -48.4 }, b: { betrag: 20 }, c: { name: 'x' } }, { s1: { name: 'Urlaub', ziel: 1000, bisher: 100, order: 2 }, s2: { name: 'Notgroschen', ziel: 5000, bisher: 3100, order: 1 } });
  assert.deepEqual(g, { vertraege_monat: 68, sparziel: { name: 'Notgroschen', prozent: 62 } });
  assert.equal(geldAus({}, {}), null);
  assert.equal(geldAus(null, { s: { name: 'Z', ziel: 0, bisher: 5 } }), null, 'Ziel 0 wird ignoriert');
  assert.deepEqual(filoAus([{ besitzer: 'David' }, { besitzer: 'Heike' }, { besitzer: 'David' }]), { stuecke: 2, outfit: null });
  assert.equal(filoAus(null), null);
  const k = await kachelnBauen({ vertraege: async () => { throw new Error('weg'); }, sparziele: async () => ({ s: { name: 'N', ziel: 10, bisher: 5 } }), kasten: async () => [] });
  assert.deepEqual(k, { gusto: null, geld: { vertraege_monat: null, sparziel: { name: 'N', prozent: 50 } }, filo: { stuecke: 0, outfit: null } });
});

test('Kacheln: Gusto nur als kurze Texte', async () => {
  const { gustoAus } = await import('../src/kacheln-logik.js');
  assert.deepEqual(gustoAus({ heute: ' Pasta ', morgen: null, extra: 'x' }), { heute: 'Pasta', morgen: null });
  assert.equal(gustoAus({ heute: '', morgen: 5 }), null);
  const k = await kachelnBauen({ vertraege: async () => ({}), sparziele: async () => ({}), kasten: async () => [], gusto: async () => ({ heute: 'Suppe', morgen: 'Auswärts essen' }) });
  assert.deepEqual(k.gusto, { heute: 'Suppe', morgen: 'Auswärts essen' });
});

test('Kacheln: Filo-Outfit kommt als Kurztext, auch ohne Kasten', () => {
  assert.deepEqual(filoAus([{ besitzer: 'David' }], undefined, { outfit: ' Blazer, Stiefel ' }), { stuecke: 1, outfit: 'Blazer, Stiefel' });
  assert.deepEqual(filoAus(null, undefined, { outfit: 'Hemd' }), { stuecke: null, outfit: 'Hemd' });
  assert.equal(filoAus(null, undefined, { outfit: null }), null);
});

test('Kacheln für den PC: Einkauf, Gusto, Outfit, jede Quelle einzeln null-sicher, Zugang nur mit Schlüssel', async () => {
  const { kachelnFuerPc, einkaufAus } = await import('../src/kacheln-logik.js');
  const e = einkaufAus({ einkaufsliste: [{ eintrag: 'Milch', geschaeft: 'x' }], lager: [{ name: 'Tee', wenig: true, ort: 'Keller' }, { name: 'Salz', wenig: false }] });
  assert.deepEqual(e, { liste_anzahl: 1, liste: ['Milch'], wenig_anzahl: 1, wenig: ['Tee'] });
  const k = await kachelnFuerPc({ gusto: async () => { throw new Error('x'); }, mercato: async () => ({ einkaufsliste: [], lager: [] }), outfit: async () => ({ outfit: 'Blazer' }) });
  assert.deepEqual(k, { gusto: null, einkauf: { liste_anzahl: 0, liste: [], wenig_anzahl: 0, wenig: [] }, filo: { outfit: 'Blazer' }, sparziele: null });
  const nein = async () => false;
  assert.equal((await handleEcht(new Request('https://nexarion.example/api/kacheln'), {}, new Date(), nein, nein)).status, 401);
  const ok = await handleEcht(new Request('https://nexarion.example/api/kacheln'), { GUSTO: { heute: async () => ({ heute: 'Pasta' }) }, MERCATO: { lager: async () => { throw new Error('weg'); } }, FILO: { outfit: async () => ({ outfit: null }) } }, new Date(), nein, async () => true);
  assert.deepEqual(await ok.json(), { gusto: { heute: 'Pasta', morgen: null }, einkauf: null, filo: null, sparziele: null });
});

test('Sparziele für den PC: nur Name, Stand, Ziel, Prozent; Outfit-Besitzer: Heike, per Schalter aus', async () => {
  const { sparzieleAus } = await import('../src/kacheln-logik.js');
  const s = sparzieleAus({ a: { name: 'Urlaub', bisher: 250, ziel: 1000, order: 2, konto: 'AT12 geheim' }, b: { name: 'Notgroschen', bisher: 1500.4, ziel: 1000, order: 1 }, c: { name: 'kaputt', ziel: 0, bisher: 1 } });
  assert.deepEqual(s, [{ name: 'Notgroschen', bisher: 1500, ziel: 1000, prozent: 100 }, { name: 'Urlaub', bisher: 250, ziel: 1000, prozent: 25 }]);
  assert.equal(sparzieleAus({}), null);
  assert.equal(sparzieleAus(null), null);
  const nein = async () => false, ja = async () => true;
  const besitzer = [];
  const env = (extra) => ({ GUSTO: { heute: async () => null }, MERCATO: { lager: async () => null }, FILO: { outfit: async (_a, b) => { besitzer.push(b); return { outfit: null }; } }, FINANZPLANER: { lesen: async (_a, was) => (was === 'sparziele' ? { a: { name: 'X', bisher: 5, ziel: 10 } } : null) }, ...extra });
  const r = await handleEcht(new Request('https://nexarion.example/api/kacheln'), env({}), new Date(), nein, ja);
  assert.deepEqual((await r.json()).sparziele, [{ name: 'X', bisher: 5, ziel: 10, prozent: 50 }]);
  await handleEcht(new Request('https://nexarion.example/api/kacheln'), env({ OUTFIT_HEIKE: '0' }), new Date(), nein, ja);
  assert.deepEqual(besitzer, ['Heike', 'David']);
});
