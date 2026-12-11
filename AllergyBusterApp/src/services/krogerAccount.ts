import {Linking} from 'react-native';
import {httpClient} from './http';
import {CHAINS_PROXY_URL} from '../constants/config';
import {getDb} from '../storage/db';
import {nowIso} from '../storage/ids';
import {skipNextHomeReset} from '../navigation/resetGuard';

/**
 * Kroger account connection (2.0, plan 2.3a). The Worker runs the OAuth
 * sign-in and keeps Kroger's tokens encrypted; this phone keeps only a
 * random device key that identifies its connection. Needed only to send a
 * list to the Kroger cart; store prices work without it.
 */
const BASE = `${CHAINS_PROXY_URL}/kroger`;
const KEY = 'kroger_device';

export interface KrogerAccountStatus {
  connected: boolean;
  connectedAt: string | null;
}

export async function getDeviceKey(): Promise<string | null> {
  const db = await getDb();
  const {rows} = await db.execute('SELECT value_json FROM user_preference WHERE key = ?', [KEY]);
  try {
    const v = rows[0] ? JSON.parse(String(rows[0].value_json)) : null;
    return typeof v?.deviceKey === 'string' ? v.deviceKey : null;
  } catch {
    return null;
  }
}

async function setDeviceKey(deviceKey: string | null): Promise<void> {
  const db = await getDb();
  if (!deviceKey) {
    await db.execute('DELETE FROM user_preference WHERE key = ?', [KEY]);
    return;
  }
  await db.execute(
    `INSERT INTO user_preference (key, value_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    [KEY, JSON.stringify({deviceKey}), nowIso()],
  );
}

const headers = (deviceKey: string | null) => (deviceKey ? {'X-Device-Key': deviceKey} : {});

/** Opens Kroger's sign-in page in the browser. The status updates when the user comes back. */
export async function connectKroger(): Promise<void> {
  const res = await httpClient.post(`${BASE}/account/start`, null, {headers: headers(await getDeviceKey()), timeout: 15000});
  const {deviceKey, authUrl} = res.data ?? {};
  if (typeof deviceKey !== 'string' || typeof authUrl !== 'string') {
    throw new Error('Kroger sign-in is unavailable');
  }
  await setDeviceKey(deviceKey);
  skipNextHomeReset(); // stay on this screen when the user returns from the browser
  await Linking.openURL(authUrl);
}

export async function getKrogerAccountStatus(): Promise<KrogerAccountStatus> {
  const deviceKey = await getDeviceKey();
  if (!deviceKey) {
    return {connected: false, connectedAt: null};
  }
  const res = await httpClient.get(`${BASE}/account`, {headers: headers(deviceKey), timeout: 15000});
  return {connected: !!res.data?.connected, connectedAt: res.data?.connectedAt ?? null};
}

export async function disconnectKroger(): Promise<void> {
  const deviceKey = await getDeviceKey();
  if (deviceKey) {
    await httpClient.post(`${BASE}/account/disconnect`, null, {headers: headers(deviceKey), timeout: 15000});
  }
  await setDeviceKey(null);
}

export class KrogerNotConnectedError extends Error {}

/**
 * Adds items to the shopper's Kroger cart (they check out with Kroger).
 * Throws KrogerNotConnectedError if the account isn't (or is no longer) connected.
 */
export async function sendToKrogerCart(items: {upc: string; quantity: number}[], modality: 'PICKUP' | 'DELIVERY'): Promise<number> {
  const deviceKey = await getDeviceKey();
  if (!deviceKey) {
    throw new KrogerNotConnectedError('not connected');
  }
  try {
    const res = await httpClient.post(`${BASE}/cart/add`, {items, modality}, {headers: headers(deviceKey), timeout: 30000});
    return Number(res.data?.added ?? 0);
  } catch (err: any) {
    if (err?.response?.status === 401) {
      throw new KrogerNotConnectedError('not connected');
    }
    throw err;
  }
}
