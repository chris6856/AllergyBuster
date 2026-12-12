/**
 * Instacart shopping lists (2.1). Instacart is a second way to shop a list,
 * next to the Kroger cart: the Worker asks the Instacart Developer Platform
 * to build a shopping-list page, and the app opens it. The user picks any
 * Instacart store there and checks out with Instacart. No account
 * connection is needed, and nothing about the user is sent: only item names,
 * quantities and barcodes.
 *
 *   GET  /instacart/status  -> {enabled}
 *   POST /instacart/list    body {title, items: [{name, quantity?, upc?}]}
 *                           -> 200 {url} | 400 {error} | 502 {error} | 503 {error}
 *
 * Secrets / vars:
 *   INSTACART_API_KEY   (wrangler secret put) — the button stays hidden until set
 *   INSTACART_API_BASE  https://connect.dev.instacart.tools (development key)
 *                       or https://connect.instacart.com (production key)
 */

export interface InstacartEnv {
  INSTACART_API_KEY?: string;
  INSTACART_API_BASE?: string;
}

const DEFAULT_BASE = 'https://connect.dev.instacart.tools';
const LINKBACK_URL = 'https://yourhealthiq.health';
const MAX_ITEMS = 100;
const MAX_NAME = 120;

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Content-Type': 'application/json',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {status, headers: HEADERS});
}

export interface InstacartItem {
  name: string;
  quantity: number;
  upc: string | null;
}

/** Instacart takes 12-digit UPC-A or 14-digit GTIN-14. */
export function toInstacartUpc(code: unknown): string | null {
  if (typeof code !== 'string' || !/^\d+$/.test(code)) {
    return null;
  }
  if (code.length === 12 || code.length === 14) {
    return code;
  }
  if (code.length === 13) {
    return code.startsWith('0') ? code.slice(1) : `0${code}`;
  }
  return null;
}

/** Validates the app's request. Returns null when there is nothing usable. */
export function parseListRequest(body: unknown): {title: string; items: InstacartItem[]} | null {
  if (!body || typeof body !== 'object') {
    return null;
  }
  const b = body as {title?: unknown; items?: unknown};
  if (!Array.isArray(b.items)) {
    return null;
  }
  const title = typeof b.title === 'string' && b.title.trim() ? b.title.trim().slice(0, 80) : 'My shopping list';
  const seenUpc = new Set<string>();
  const items: InstacartItem[] = [];
  for (const raw of b.items.slice(0, MAX_ITEMS)) {
    if (!raw || typeof raw !== 'object') {
      continue;
    }
    const r = raw as {name?: unknown; quantity?: unknown; upc?: unknown};
    const name = typeof r.name === 'string' ? r.name.trim().slice(0, MAX_NAME) : '';
    if (!name) {
      continue;
    }
    const q = typeof r.quantity === 'number' && Number.isFinite(r.quantity) ? Math.round(r.quantity) : 1;
    let upc = toInstacartUpc(r.upc);
    // Instacart rejects the same UPC on two lines; the second goes by name.
    if (upc && seenUpc.has(upc)) {
      upc = null;
    }
    if (upc) {
      seenUpc.add(upc);
    }
    items.push({name, quantity: Math.min(Math.max(q, 1), 99), upc});
  }
  return items.length ? {title, items} : null;
}

/** The Instacart "Create shopping list page" request body. */
export function buildProductsLinkBody(title: string, items: InstacartItem[]) {
  return {
    title,
    link_type: 'shopping_list',
    expires_in: 30,
    line_items: items.map(i => ({
      name: i.name,
      display_text: i.name,
      line_item_measurements: [{quantity: i.quantity, unit: 'each'}],
      ...(i.upc ? {upcs: [i.upc]} : {}),
    })),
    landing_page_configuration: {partner_linkback_url: LINKBACK_URL},
  };
}

async function handleList(request: Request, env: InstacartEnv): Promise<Response> {
  if (!env.INSTACART_API_KEY) {
    return json({error: 'Instacart is not available yet'}, 503);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({error: 'Invalid JSON'}, 400);
  }
  const parsed = parseListRequest(body);
  if (!parsed) {
    return json({error: 'No items'}, 400);
  }
  const base = (env.INSTACART_API_BASE || DEFAULT_BASE).replace(/\/+$/, '');
  let res: Response;
  try {
    res = await fetch(`${base}/idp/v1/products/products_link`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.INSTACART_API_KEY}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(buildProductsLinkBody(parsed.title, parsed.items)),
    });
  } catch {
    return json({error: 'Instacart is unreachable'}, 502);
  }
  if (!res.ok) {
    console.log('instacart products_link failed', res.status, (await res.text()).slice(0, 500));
    return json({error: 'Instacart could not build the list'}, 502);
  }
  const data = (await res.json().catch(() => null)) as {products_link_url?: unknown} | null;
  const url = data?.products_link_url;
  if (typeof url !== 'string' || !/^https?:\/\//.test(url)) {
    return json({error: 'Instacart could not build the list'}, 502);
  }
  return json({url});
}

/** Returns a response for /instacart/* routes, or null for other paths. */
export async function handleInstacart(request: Request, env: InstacartEnv): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  if (path === '/instacart/status' && request.method === 'GET') {
    return json({enabled: Boolean(env.INSTACART_API_KEY)});
  }
  if (path === '/instacart/list' && request.method === 'POST') {
    return handleList(request, env);
  }
  return null;
}
