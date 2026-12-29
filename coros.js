// Zugang zum offiziellen Coros-MCP-Server: OAuth (PKCE) und Tool-Aufrufe.
const DISCOVERY = 'https://mcp.coros.com/.well-known/oauth-protected-resource/mcp';
const SCOPE = 'openid mcp.tools offline_access';
const PROTOCOL = '2025-06-18';
const KEY = 'coros-auth';
const PENDING = 'coros-pending';

const load = () => JSON.parse(localStorage.getItem(KEY) || 'null');
const save = (value) => localStorage.setItem(KEY, JSON.stringify(value));

const base64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

const get = (url, options = {}) => fetch(url, { signal: AbortSignal.timeout(20000), ...options });

async function json(response, step) {
  if (!response.ok) throw Object.assign(new Error(`${step}: HTTP ${response.status}`), { status: response.status });
  return response.json();
}

// Nur Coros-Adressen annehmen, egal was die Metadaten nennen.
function corosUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.coros.com')) {
    throw new Error('Unerwartete Adresse in den Coros-Metadaten');
  }
  return url.href;
}

export const isConnected = () => Boolean(load()?.refreshToken || load()?.accessToken);

// Löscht den Zugang hier und widerruft ihn bei Coros. Liefert false, wenn Coros den Widerruf nicht bestätigt hat.
export async function disconnect() {
  const auth = load();
  localStorage.removeItem(KEY);
  localStorage.removeItem(PENDING);
  session = null;
  if (!auth) return true;
  const token = auth.refreshToken || auth.accessToken;
  const body = new URLSearchParams({ client_id: auth.clientId, token, token_type_hint: auth.refreshToken ? 'refresh_token' : 'access_token' });
  if (auth.clientSecret) body.set('client_secret', auth.clientSecret);
  try { return (await get(corosUrl(auth.revokeUrl ?? new URL('revoke', auth.tokenUrl)), { method: 'POST', body })).ok; } catch { return false; }
}

export async function startLogin(redirectUri) {
  const resource = await json(await get(DISCOVERY), 'Metadaten');
  const issuer = corosUrl(resource.authorization_servers[0]).replace(/\/$/, '');
  const meta = await json(await get(`${issuer}/.well-known/oauth-authorization-server`), 'Anmeldeserver');
  const client = await json(await get(corosUrl(meta.registration_endpoint), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Kraft-App',
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: SCOPE,
    }),
  }), 'Registrierung');

  const verifier = random();
  const state = random();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  // localStorage, weil die Rückkehr auf dem iPhone in einem anderen Fenster landen kann.
  localStorage.setItem(PENDING, JSON.stringify({
    until: Date.now() + 15 * 60000, state, verifier, redirectUri,
    clientId: client.client_id,
    clientSecret: client.client_secret || null,
    tokenUrl: corosUrl(meta.token_endpoint),
    revokeUrl: meta.revocation_endpoint ? corosUrl(meta.revocation_endpoint) : undefined,
    resource: corosUrl(resource.resource),
  }));
  const url = new URL(corosUrl(meta.authorization_endpoint));
  url.search = new URLSearchParams({
    response_type: 'code', client_id: client.client_id, redirect_uri: redirectUri, scope: SCOPE,
    state, code_challenge: base64url(new Uint8Array(digest)), code_challenge_method: 'S256',
    resource: resource.resource,
  });
  return url.href;
}

const expired = () => Object.assign(new Error('Anmeldung abgelaufen'), { code: 'login' });

async function requestToken(auth, params) {
  const body = new URLSearchParams({ client_id: auth.clientId, resource: auth.resource, ...params });
  if (auth.clientSecret) body.set('client_secret', auth.clientSecret);
  const token = await json(await get(auth.tokenUrl, { method: 'POST', body }), 'Token');
  // Während der Erneuerung getrennt: den Zugang nicht wieder anlegen.
  if (params.grant_type === 'refresh_token' && !load()) throw expired();
  save({
    clientId: auth.clientId, clientSecret: auth.clientSecret, tokenUrl: auth.tokenUrl, revokeUrl: auth.revokeUrl, resource: auth.resource,
    accessToken: token.access_token,
    refreshToken: token.refresh_token || auth.refreshToken || null,
    expiresAt: Date.now() + (token.expires_in || 300) * 1000,
  });
}

// Liefert true, wenn die aktuelle Adresse eine Rückkehr von der Anmeldung war.
export async function finishLogin(search) {
  const params = new URLSearchParams(search);
  if (!params.has('code') && !params.has('error')) return false;
  const pending = JSON.parse(localStorage.getItem(PENDING) || 'null');
  localStorage.removeItem(PENDING);
  if (!pending || pending.until < Date.now() || params.get('state') !== pending.state) throw new Error('Anmeldung passt nicht zu dieser Sitzung');
  if (params.has('error')) throw new Error(`Coros-Anmeldung: ${params.get('error')}`);
  await requestToken(pending, {
    grant_type: 'authorization_code', code: params.get('code'),
    redirect_uri: pending.redirectUri, code_verifier: pending.verifier,
  });
  return true;
}

export async function refresh() {
  const auth = load();
  if (!auth?.refreshToken) throw expired();
  try { await requestToken(auth, { grant_type: 'refresh_token', refresh_token: auth.refreshToken }); } catch (e) {
    if (![400, 401].includes(e.status)) throw e;
    if (load() && load().refreshToken !== auth.refreshToken) return; // ein anderes Fenster war schneller
    localStorage.removeItem(KEY); // unbrauchbar, damit „Mit Coros verbinden“ wieder erscheint
    throw expired();
  }
}

let session = null;
let nextId = 1;

async function post(message) {
  if (!load()) throw expired();
  if (load().expiresAt < Date.now() + 30000) await refresh();
  const auth = load();
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    Authorization: `Bearer ${auth.accessToken}`,
  };
  if (session) headers['MCP-Protocol-Version'] = session.protocol;
  if (session?.id) headers['Mcp-Session-Id'] = session.id;
  const response = await get(auth.resource, { method: 'POST', headers, body: JSON.stringify(message) });
  if (response.status === 401) { localStorage.removeItem(KEY); throw expired(); }
  if (!response.ok) throw new Error(`Coros ${message.method}: HTTP ${response.status}`);
  const text = await response.text();
  if (message.id === undefined) return { response };
  const isStream = (response.headers.get('content-type') || '').includes('text/event-stream');
  const messages = isStream
    ? text.split(/\r?\n\r?\n/)
        .map((event) => event.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n'))
        .filter(Boolean).map((data) => JSON.parse(data))
    : [JSON.parse(text)];
  const reply = messages.find((m) => m.id === message.id);
  if (!reply) throw new Error('Coros: keine passende Antwort');
  if (reply.error) throw new Error(`Coros: ${reply.error.message}`);
  return { response, result: reply.result };
}

const request = (method, params = {}) => post({ jsonrpc: '2.0', id: nextId++, method, params });

export async function connect() {
  session = null;
  const { response, result } = await request('initialize', {
    protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'Kraft-App', version: '0.1.0' },
  });
  // Ist der Header per CORS nicht freigegeben, bleibt die ID null.
  session = { id: response.headers.get('mcp-session-id'), protocol: result.protocolVersion };
  await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
  return { ...session, server: result.serverInfo };
}

export const listTools = async () => (await request('tools/list')).result.tools;
export const callTool = async (name, args) => (await request('tools/call', { name, arguments: args })).result;
