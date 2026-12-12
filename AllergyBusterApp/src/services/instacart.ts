import {useQuery} from '@tanstack/react-query';
import {httpClient} from './http';
import {CHAINS_PROXY_URL} from '../constants/config';
import {InstacartLine} from '../utils/instacartList';

/**
 * Instacart shopping lists (2.1). The Worker builds an Instacart
 * shopping-list page from item names, quantities and barcodes; the app
 * opens it. No account is needed.
 */
const BASE = `${CHAINS_PROXY_URL}/instacart`;

/** The button shows only once Instacart is switched on in the Worker. */
export async function getInstacartEnabled(): Promise<boolean> {
  try {
    const res = await httpClient.get(`${BASE}/status`, {timeout: 8000});
    return res.data?.enabled === true;
  } catch {
    return false;
  }
}

export function useInstacartEnabled(): boolean {
  const {data} = useQuery({queryKey: ['instacart-enabled'], queryFn: getInstacartEnabled, staleTime: 6 * 3600 * 1000});
  return data === true;
}

/** Returns the Instacart page URL for the chosen lines. */
export async function createInstacartList(title: string, lines: InstacartLine[]): Promise<string> {
  const res = await httpClient.post(
    `${BASE}/list`,
    {title, items: lines.map(l => ({name: l.label, quantity: l.quantity, upc: l.upc}))},
    {timeout: 20000},
  );
  const url = res.data?.url;
  if (typeof url !== 'string' || !/^https?:\/\//.test(url)) {
    throw new Error('Instacart is unavailable');
  }
  return url;
}
