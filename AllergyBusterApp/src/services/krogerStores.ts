import {httpClient} from './http';
import {CHAINS_PROXY_URL} from '../constants/config';

/**
 * Kroger store search and per-store prices through the Worker (2.0 M15/M18).
 * Only a ZIP code, a store ID and product barcodes are sent; nothing that
 * identifies the user. Works without a Kroger account.
 */
const BASE = `${CHAINS_PROXY_URL}/kroger`;

export interface KrogerLocation {
  locationId: string;
  chain: string;
  name: string;
  address: {line1: string; city: string; state: string; zip: string};
}

export interface StoreItemInfo {
  /** Kroger's 13-digit product ID (UPC without check digit), used for the cart. */
  upc?: string;
  description: string;
  size: string | null;
  /** Regular and sale price in dollars; null when the store has no price. */
  price: {regular: number | null; promo: number | null} | null;
  stockLevel: 'HIGH' | 'LOW' | 'TEMPORARILY_OUT_OF_STOCK' | string | null;
  aisle: string | null;
}

export async function findKrogerStores(zip: string): Promise<KrogerLocation[]> {
  if (!/^\d{5}$/.test(zip)) {
    return [];
  }
  const res = await httpClient.get(`${BASE}/locations`, {params: {zip, limit: 20, radius: 15}, timeout: 15000});
  return (res.data?.locations ?? []) as KrogerLocation[];
}

/** Store info for up to 60 barcodes per call, keyed by gtin (unknown ones absent). */
export async function fetchStoreInfo(locationId: string, gtins: string[]): Promise<Record<string, StoreItemInfo>> {
  const unique = [...new Set(gtins)];
  const out: Record<string, StoreItemInfo> = {};
  for (let i = 0; i < unique.length; i += 60) {
    const res = await httpClient.get(`${BASE}/prices`, {
      params: {locationId, gtins: unique.slice(i, i + 60).join(',')},
      timeout: 20000,
    });
    Object.assign(out, res.data?.items ?? {});
  }
  return out;
}

/** Display name like "Kroger On the Rhine" from "Kroger - Kroger On the Rhine". */
export function storeDisplayName(l: KrogerLocation): string {
  const parts = l.name.split(' - ').map(p => p.trim()).filter(Boolean);
  const last = parts[parts.length - 1] ?? l.name;
  const chain = l.chain ? l.chain[0] + l.chain.slice(1).toLowerCase() : '';
  return chain && !last.toLowerCase().startsWith(chain.toLowerCase()) ? `${chain} ${last}` : last;
}

export function storeAddress(l: KrogerLocation): string {
  return [l.address.line1, l.address.city, l.address.state].filter(Boolean).join(', ');
}

const money = (n: number) => `$${n.toFixed(2)}`;

/** "$3.79 sale (was $3.99) · Aisle 4 · Low stock" */
export function describeStoreInfo(info: StoreItemInfo): {text: string; onSale: boolean; out: boolean} {
  const parts: string[] = [];
  const p = info.price;
  const onSale = !!(p?.promo && p.regular && p.promo < p.regular);
  if (p) {
    if (onSale) {
      parts.push(`${money(p.promo!)} sale (was ${money(p.regular!)})`);
    } else if (p.regular ?? p.promo) {
      parts.push(money((p.regular ?? p.promo)!));
    }
  }
  if (info.aisle) {
    const a = info.aisle.replace(/^AISLE\s+/i, '');
    parts.push(/^\d+$/.test(a) ? `Aisle ${a}` : info.aisle.toLowerCase().replace(/(^|\s|-)\w/g, m => m.toUpperCase()));
  }
  const out = info.stockLevel === 'TEMPORARILY_OUT_OF_STOCK';
  if (out) {
    parts.push('Out of stock');
  } else if (info.stockLevel === 'LOW') {
    parts.push('Low stock');
  }
  return {text: parts.join(' · '), onSale, out};
}
