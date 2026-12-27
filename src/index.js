// Nexarion Stufe 0: ein MCP-Server (Streamable HTTP, ohne Zustand) mit einem Werkzeug „nexarion_ping“.
// Anmeldung in dieser Probe: ein geheimer Schlüssel im Kopf „Authorization“ (Claude: „API-Schlüssel“).
// Ohne gesetzten NEXARION_KEY lässt der Server niemanden herein. Später ersetzt OAuth den Schlüssel.
const VERSION = '0.0.2';
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26'];
const ORIGINS = new Set(['https://claude.ai', 'https://claude.com']);

const TOOLS = [{
  name: 'nexarion_ping',
  description: 'Prüft, ob Claude durch die Tür zu Nexarion kommt. Gibt eine Begrüßung, die Version und die Zeit in Wien zurück. Liest keine Daten aus Apps.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, {
  name: 'nexarion_probe_app',
  description: 'Probe für Stufe 0: ruft die Test-App „nexarion-probe“ über eine private Verbindung (Service-Binding) auf und meldet, wer anfragt. Enthält keine echten Daten.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}];

const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function sha(text) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

// Vergleich ohne Zeitunterschied: beide Seiten erst hashen, dann Byte für Byte vergleichen.
export async function keyMatches(header, key) {
  if (!key || key.length < 24 || !header) return false;
  const given = header.replace(/^Bearer\s+/i, '').trim();
  const [a, b] = await Promise.all([sha(given), sha(key)]);
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

// Zweites Schloss: Cloudflare Access (Managed OAuth) setzt den Kopf Cf-Access-Jwt-Assertion.
// Geprüft werden Signatur, Aussteller (TEAM_DOMAIN), Ablauf, Audience (POLICY_AUD) und, wenn gesetzt, die E-Mail (ERLAUBT_EMAIL).
const b64u = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(t.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
let jwks = { at: 0, keys: [] };
export async function accessOk(token, env, now = Date.now(), getJson = async (u) => (await fetch(u)).json()) {
  if (!token || !env.TEAM_DOMAIN || !env.POLICY_AUD) return false;
  try {
    const [h, p, sig] = token.split('.');
    const dec = new TextDecoder();
    const head = JSON.parse(dec.decode(b64u(h)));
    const pay = JSON.parse(dec.decode(b64u(p)));
    if (head.alg !== 'RS256') return false;
    if (pay.iss !== `https://${env.TEAM_DOMAIN}` || !(pay.exp * 1000 > now)) return false;
    if (!(Array.isArray(pay.aud) ? pay.aud : [pay.aud]).includes(env.POLICY_AUD)) return false;
    if (env.ERLAUBT_EMAIL && String(pay.email ?? '').toLowerCase() !== env.ERLAUBT_EMAIL.toLowerCase()) return false;
    if (now - jwks.at > 3600000 || !jwks.keys.some((k) => k.kid === head.kid)) {
      jwks = { at: now, keys: (await getJson(`https://${env.TEAM_DOMAIN}/cdn-cgi/access/certs`)).keys };
    }
    const jwk = jwks.keys.find((k) => k.kid === head.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(sig), new TextEncoder().encode(`${h}.${p}`));
  } catch { return false; }
}

export function viennaNow(now = new Date()) {
  return new Intl.DateTimeFormat('de-AT', { timeZone: 'Europe/Vienna', dateStyle: 'full', timeStyle: 'short' }).format(now);
}

async function handleMessage(msg, now, env = {}) {
  const { id, method, params } = msg ?? {};
  if (typeof method !== 'string') return id === undefined ? null : rpcError(id, -32600, 'Ungültige Anfrage');
  if (id === undefined) return null; // Benachrichtigung, keine Antwort
  switch (method) {
    case 'initialize': {
      const wanted = params?.protocolVersion;
      return rpcResult(id, {
        protocolVersion: PROTOCOLS.includes(wanted) ? wanted : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'nexarion', version: VERSION },
        instructions: 'Nexarion ist die Tür zu Davids Apps. In dieser Probe gibt es nur nexarion_ping.',
      });
    }
    case 'ping': return rpcResult(id, {});
    case 'tools/list': return rpcResult(id, { tools: TOOLS });
    case 'tools/call': {
      if (params?.name === 'nexarion_probe_app') {
        if (!env.PROBE) return rpcResult(id, { content: [{ type: 'text', text: 'Die Test-App ist noch nicht verbunden (Binding PROBE fehlt).' }], isError: true });
        try {
          const antwort = await env.PROBE.hallo('nexarion');
          return rpcResult(id, { content: [{ type: 'text', text: `Test-App antwortet: ${JSON.stringify(antwort)}` }], isError: false });
        } catch (e) {
          return rpcResult(id, { content: [{ type: 'text', text: `Test-App hat abgelehnt oder ist nicht erreichbar: ${String(e?.message ?? e).slice(0, 200)}` }], isError: true });
        }
      }
      if (params?.name !== 'nexarion_ping') return rpcError(id, -32602, 'Unbekanntes Werkzeug');
      const text = `Nexarion ${VERSION} ist da. Jetzt ist es ${viennaNow(now)} in Wien.`;
      return rpcResult(id, { content: [{ type: 'text', text }], isError: false });
    }
    default: return rpcError(id, -32601, 'Unbekannte Methode');
  }
}

export async function handle(request, env, now = new Date()) {
  const url = new URL(request.url);
  if (url.pathname === '/health') return new Response('ok', { headers: { 'cache-control': 'no-store' } });
  if (url.pathname !== '/mcp') return new Response('Nicht gefunden', { status: 404 });
  const origin = request.headers.get('origin');
  if (origin && !ORIGINS.has(origin)) return new Response('Nicht erlaubt', { status: 403 });
  const mitAccess = await accessOk(request.headers.get('cf-access-jwt-assertion'), env);
  if (!mitAccess && !(await keyMatches(request.headers.get('authorization'), env.NEXARION_KEY))) {
    return new Response('Anmeldung erforderlich', { status: 401, headers: { 'www-authenticate': 'Bearer' } });
  }
  if (request.method !== 'POST') return new Response('Nur POST', { status: 405, headers: { allow: 'POST' } });
  let body;
  try { body = await request.json(); } catch { return reply(rpcError(null, -32700, 'Kein gültiges JSON'), 400); }
  const batch = Array.isArray(body);
  const answers = (await Promise.all((batch ? body : [body]).map((m) => handleMessage(m, now, env)))).filter(Boolean);
  if (!answers.length) return new Response(null, { status: 202 });
  return reply(batch ? answers : answers[0]);
}

export default { fetch: (request, env) => handle(request, env) };
