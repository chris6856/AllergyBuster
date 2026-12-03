/**
 * Kroger customer account connection (2.0, plan 2.3a): authorization-code
 * flow so a shopper can later send a list to their Kroger cart.
 *
 *   POST /kroger/account/start          → {deviceKey, authUrl}
 *        Optional header X-Device-Key to reconnect an existing device.
 *   GET  /kroger/callback?code&state     ← Kroger redirects here after sign-in
 *   GET  /kroger/account                 (X-Device-Key) → {connected, connectedAt}
 *   POST /kroger/account/disconnect      (X-Device-Key) → {connected: false}
 *
 * The app holds only a random device key (made here, 256 bits). Kroger's
 * tokens are stored in KV under a hash of that key, encrypted with AES-GCM
 * using a key derived from the client secret AND the device key, so the KV
 * data alone can't be decrypted. Nothing else about the shopper is stored.
 */

import {kvDelete, kvGet, kvGetJson, kvPut} from './cache';

export interface KrogerAccountEnv {
  KROGER_CLIENT_ID: string;
  KROGER_CLIENT_SECRET: string;
  KROGER_API_BASE?: string;
  KROGER_REDIRECT_URI?: string;
  TIPS_CACHE: KVNamespace;
}

const DEFAULT_BASE = 'https://api.kroger.com/v1';
const SCOPES = 'cart.basic:write profile.compact';
const STATE_TTL = 10 * 60;
const ACCOUNT_TTL = 180 * 24 * 3600; // re-written on each token refresh
const DEVICE_KEY_RE = /^[0-9a-f]{64}$/;

const JSON_HEADERS = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {status, headers: JSON_HEADERS});

const base = (env: KrogerAccountEnv) => (env.KROGER_API_BASE || DEFAULT_BASE).replace(/\/+$/, '');
const ns = (env: KrogerAccountEnv) => (base(env).includes('api-ce.') ? 'kroger:ce:' : 'kroger:prod:');

const hex = (buf: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf))].map(b => b.toString(16).padStart(2, '0')).join('');
const fromHex = (h: string) => new Uint8Array(h.match(/../g)!.map(b => parseInt(b, 16)));
const randomHex = (bytes: number) => hex(crypto.getRandomValues(new Uint8Array(bytes)));

async function sha256(s: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
}

async function aesKey(env: KrogerAccountEnv, deviceKey: string): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.KROGER_CLIENT_SECRET), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {name: 'HKDF', hash: 'SHA-256', salt: fromHex(deviceKey), info: new TextEncoder().encode('allergybuster-kroger-account-v1')},
    ikm,
    {name: 'AES-GCM', length: 256},
    false,
    ['encrypt', 'decrypt'],
  );
}

export interface KrogerAccount {
  accessToken: string;
  refreshToken: string;
  /** ms since epoch */
  expiresAt: number;
  connectedAt: string;
}

const accountKey = async (env: KrogerAccountEnv, deviceKey: string) => `${ns(env)}acct:${await sha256(deviceKey)}`;

async function saveAccount(env: KrogerAccountEnv, deviceKey: string, acct: KrogerAccount): Promise<void> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await aesKey(env, deviceKey), new TextEncoder().encode(JSON.stringify(acct)));
  await kvPut(env.TIPS_CACHE, await accountKey(env, deviceKey), JSON.stringify({iv: hex(iv), data: hex(data)}), ACCOUNT_TTL);
}

async function loadAccount(env: KrogerAccountEnv, deviceKey: string): Promise<KrogerAccount | null> {
  const stored = await kvGetJson<{iv: string; data: string}>(env.TIPS_CACHE, await accountKey(env, deviceKey));
  if (!stored) {
    return null;
  }
  try {
    const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: fromHex(stored.iv)}, await aesKey(env, deviceKey), fromHex(stored.data));
    return JSON.parse(new TextDecoder().decode(plain)) as KrogerAccount;
  } catch {
    return null; // e.g. client secret rotated: the shopper reconnects
  }
}

async function tokenRequest(env: KrogerAccountEnv, body: Record<string, string>) {
  const res = await fetch(`${base(env)}/connect/oauth2/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${btoa(`${env.KROGER_CLIENT_ID}:${env.KROGER_CLIENT_SECRET}`)}`,
    },
    body: new URLSearchParams(body).toString(),
  });
  if (!res.ok) {
    console.error('Kroger user token error', res.status, await res.text());
    return null;
  }
  return (await res.json()) as {access_token: string; refresh_token?: string; expires_in?: number};
}

/**
 * A valid customer access token for this device (refreshing it if needed),
 * or null if not connected. For the cart endpoint.
 */
export async function getUserToken(env: KrogerAccountEnv, deviceKey: string): Promise<string | null> {
  if (!DEVICE_KEY_RE.test(deviceKey)) {
    return null;
  }
  const acct = await loadAccount(env, deviceKey);
  if (!acct) {
    return null;
  }
  if (acct.expiresAt - Date.now() > 60_000) {
    return acct.accessToken;
  }
  const t = await tokenRequest(env, {grant_type: 'refresh_token', refresh_token: acct.refreshToken});
  if (!t) {
    await kvDelete(env.TIPS_CACHE, await accountKey(env, deviceKey)); // refresh token expired or revoked
    return null;
  }
  await saveAccount(env, deviceKey, {
    ...acct,
    accessToken: t.access_token,
    refreshToken: t.refresh_token ?? acct.refreshToken,
    expiresAt: Date.now() + (t.expires_in ?? 1800) * 1000,
  });
  return t.access_token;
}

const deviceKeyOf = (request: Request) => (request.headers.get('X-Device-Key') ?? '').toLowerCase();

function page(title: string, message: string, status = 200): Response {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>body{font-family:-apple-system,system-ui,sans-serif;max-width:480px;margin:48px auto;padding:0 20px;color:#222;text-align:center}
h1{font-size:22px}p{font-size:17px;line-height:1.5;color:#444}</style></head>
<body><h1>${title}</h1><p>${message}</p></body></html>`;
  return new Response(html, {status, headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}});
}

async function handleStart(request: Request, env: KrogerAccountEnv): Promise<Response> {
  if (!env.KROGER_CLIENT_ID || !env.KROGER_CLIENT_SECRET || !env.KROGER_REDIRECT_URI) {
    return json({error: 'Kroger integration is not configured'}, 503);
  }
  const existing = deviceKeyOf(request);
  const deviceKey = DEVICE_KEY_RE.test(existing) ? existing : randomHex(32);
  const state = randomHex(16);
  await kvPut(env.TIPS_CACHE, `${ns(env)}state:${state}`, deviceKey, STATE_TTL);
  const url = new URL(`${base(env)}/connect/oauth2/authorize`);
  url.searchParams.set('scope', SCOPES);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', env.KROGER_CLIENT_ID);
  url.searchParams.set('redirect_uri', env.KROGER_REDIRECT_URI);
  url.searchParams.set('state', state);
  return json({deviceKey, authUrl: url.toString()});
}

async function handleCallback(url: URL, env: KrogerAccountEnv): Promise<Response> {
  const state = url.searchParams.get('state') ?? '';
  const code = url.searchParams.get('code');
  const stateKey = `${ns(env)}state:${state}`;
  const deviceKey = /^[0-9a-f]{32}$/.test(state) ? await kvGet(env.TIPS_CACHE, stateKey) : null;
  if (!deviceKey || !DEVICE_KEY_RE.test(deviceKey)) {
    return page('Link expired', 'This sign-in link has expired. Go back to AllergyBuster and tap "Connect Kroger account" again.', 400);
  }
  await kvDelete(env.TIPS_CACHE, stateKey); // one use only
  if (!code) {
    return page('Not connected', 'Kroger sign-in was cancelled. You can go back to AllergyBuster and try again anytime.');
  }
  const t = await tokenRequest(env, {grant_type: 'authorization_code', code, redirect_uri: env.KROGER_REDIRECT_URI ?? ''});
  if (!t?.refresh_token) {
    return page('Not connected', "Kroger didn't complete the sign-in. Go back to AllergyBuster and try again.", 502);
  }
  await saveAccount(env, deviceKey, {
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: Date.now() + (t.expires_in ?? 1800) * 1000,
    connectedAt: new Date().toISOString(),
  });
  return page('Kroger account connected', 'You can close this page and go back to AllergyBuster.');
}

const MAX_CART_ITEMS = 100;
const KROGER_ID_RE = /^\d{13}$/;

export interface CartItemInput {
  upc: string;
  quantity: number;
}

/** Validates the app's cart request. Kroger IDs are 13 digits (UPC without check digit). */
export function parseCartBody(body: unknown): {items: CartItemInput[]; modality: 'PICKUP' | 'DELIVERY'} | null {
  const b = (body ?? {}) as {items?: unknown; modality?: unknown};
  const modality = b.modality === 'DELIVERY' ? 'DELIVERY' : b.modality === 'PICKUP' ? 'PICKUP' : null;
  if (!modality || !Array.isArray(b.items) || b.items.length === 0 || b.items.length > MAX_CART_ITEMS) {
    return null;
  }
  const items: CartItemInput[] = [];
  for (const raw of b.items as {upc?: unknown; quantity?: unknown}[]) {
    const upc = String(raw?.upc ?? '');
    const quantity = Math.floor(Number(raw?.quantity));
    if (!KROGER_ID_RE.test(upc) || !(quantity >= 1 && quantity <= 99)) {
      return null;
    }
    items.push({upc, quantity});
  }
  return {items, modality};
}

/**
 * POST /kroger/cart/add  (X-Device-Key)  {items: [{upc, quantity}], modality}
 * Adds items to the shopper's Kroger cart (Kroger PUT /cart/add). This only
 * fills the cart: the shopper reviews and checks out with Kroger.
 */
async function handleCartAdd(request: Request, env: KrogerAccountEnv): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({error: 'Invalid JSON body'}, 400);
  }
  const parsed = parseCartBody(body);
  if (!parsed) {
    return json({error: 'items (1–100, 13-digit Kroger UPCs, quantity 1–99) and modality PICKUP or DELIVERY are required'}, 400);
  }
  const token = await getUserToken(env, deviceKeyOf(request));
  if (!token) {
    return json({error: 'not_connected'}, 401);
  }
  const res = await fetch(`${base(env)}/cart/add`, {
    method: 'PUT',
    headers: {'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${token}`},
    body: JSON.stringify({items: parsed.items.map(i => ({...i, modality: parsed.modality}))}),
  });
  if (res.status === 401) {
    return json({error: 'not_connected'}, 401);
  }
  if (!res.ok) {
    console.error('Kroger cart add error', res.status, await res.text());
    return json({error: `Kroger cart request failed (${res.status})`}, 502);
  }
  return json({added: parsed.items.length});
}

/** Returns a Response for account paths, or null if the path isn't one. */
export async function handleKrogerAccount(request: Request, env: KrogerAccountEnv): Promise<Response | null> {
  const url = new URL(request.url);
  const p = url.pathname;
  if (p === '/kroger/callback' && request.method === 'GET') {
    return handleCallback(url, env);
  }
  if (p === '/kroger/cart/add' && request.method === 'POST') {
    return handleCartAdd(request, env);
  }
  if (p === '/kroger/account/start' && request.method === 'POST') {
    return handleStart(request, env);
  }
  if (p === '/kroger/account' && request.method === 'GET') {
    const key = deviceKeyOf(request);
    const acct = DEVICE_KEY_RE.test(key) ? await loadAccount(env, key) : null;
    return json({connected: !!acct, connectedAt: acct?.connectedAt ?? null});
  }
  if (p === '/kroger/account/disconnect' && request.method === 'POST') {
    const key = deviceKeyOf(request);
    if (DEVICE_KEY_RE.test(key)) {
      await kvDelete(env.TIPS_CACHE, await accountKey(env, key));
    }
    return json({connected: false});
  }
  return null;
}
