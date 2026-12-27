import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle, keyMatches, viennaNow } from '../src/index.js';

const KEY = 'ein-langer-geheimer-schluessel-fuer-tests-0123456789';
const env = { NEXARION_KEY: KEY };
const post = (body, headers = {}) => handle(new Request('https://nexarion.example/mcp', {
  method: 'POST', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
}), env, new Date('2026-12-27T16:00:00Z'));

test('ohne Schlüssel kommt niemand herein', async () => {
  const none = await handle(new Request('https://nexarion.example/mcp', { method: 'POST', body: '{}' }), env);
  assert.equal(none.status, 401);
  const wrong = await post({}, { authorization: 'Bearer falsch' });
  assert.equal(wrong.status, 401);
  const noKeySet = await handle(new Request('https://nexarion.example/mcp', { method: 'POST', headers: { authorization: 'Bearer x' }, body: '{}' }), {});
  assert.equal(noKeySet.status, 401, 'ohne gesetzten Schlüssel bleibt die Tür zu');
});

test('zu kurzer Schlüssel gilt nicht', async () => {
  assert.equal(await keyMatches('Bearer kurz', 'kurz'), false);
  assert.equal(await keyMatches(`Bearer ${KEY}`, KEY), true);
  assert.equal(await keyMatches(KEY, KEY), true, 'auch ohne Bearer-Vorsatz');
});

test('initialize, Werkzeugliste und ping', async () => {
  const init = await (await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })).json();
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(init.result.serverInfo.name, 'nexarion');
  const list = await (await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json();
  assert.deepEqual(list.result.tools.map((t) => t.name), ['nexarion_ping', 'nexarion_probe_app']);
  assert.equal(list.result.tools[0].annotations.readOnlyHint, true);
  const call = await (await post({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'nexarion_ping', arguments: {} } })).json();
  assert.match(call.result.content[0].text, /Nexarion 0\.0\.1 ist da\. Jetzt ist es .*17:00/);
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
  const key = 'k'.repeat(32);
  const call = (env) => handle(new Request('https://x/mcp', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'nexarion_probe_app' } }) }), env).then((r) => r.json());
  const ohne = await call({ NEXARION_KEY: key });
  assert.equal(ohne.result.isError, true);
  const mit = await call({ NEXARION_KEY: key, PROBE: { hallo: async (a) => ({ ok: true, anrufer: a }) } });
  assert.equal(mit.result.isError, false);
  assert.match(mit.result.content[0].text, /nexarion/);
  const nein = await call({ NEXARION_KEY: key, PROBE: { hallo: async () => { throw new Error('Anrufer nicht erlaubt'); } } });
  assert.equal(nein.result.isError, true);
});
