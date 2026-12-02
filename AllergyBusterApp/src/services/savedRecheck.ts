import {ProductRecord} from '../types/product';
import {lookupViaWorker} from './lookupService';
import {getSavedProduct, latestLookupHash, recheckCandidates, saveProduct, touchProduct} from '../storage/pantryStore';
import {productContentHash} from '../utils/contentHash';
import {getDb} from '../storage/db';
import {nowIso} from '../storage/ids';

/**
 * Weekly recheck of saved products (2.0 monitoring). Each product is looked
 * up again; if the database's ingredient/allergen data changed, a new
 * snapshot is stored, which turns on "Recheck needed" for products the user
 * already decided on (the decision itself never changes automatically).
 *
 * A lookup is only compared with the previous LOOKUP, never with the user's
 * label photo, so photographed products aren't flagged just because the
 * database text differs from the photo.
 */
const EVERY_MS = 7 * 24 * 3600 * 1000;
const BATCH = 40;
const META_KEY = 'saved_recheck';

export interface RecheckResult {
  checked: number;
  /** Products with a decision whose ingredients changed (now "Recheck needed"). */
  changed: {gtin: string; name: string}[];
}

async function lastRun(): Promise<string | null> {
  const db = await getDb();
  const {rows} = await db.execute('SELECT value_json FROM user_preference WHERE key = ?', [META_KEY]);
  try {
    return rows[0] ? (JSON.parse(String(rows[0].value_json)).lastRunAt ?? null) : null;
  } catch {
    return null;
  }
}

async function setLastRun(at: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO user_preference (key, value_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    [META_KEY, JSON.stringify({lastRunAt: at}), nowIso()],
  );
}

/**
 * Runs the recheck if the last one was over a week ago. Uses only the
 * Worker lookup (no direct fallbacks, so rate-limited sources aren't hit
 * in the background); if the Worker is unreachable the run stops and is
 * retried next launch.
 */
export async function runWeeklyRecheck(
  notify: (changed: RecheckResult['changed']) => Promise<unknown>,
  now: Date = new Date(),
  lookup: (gtin: string) => Promise<ProductRecord | null> = lookupViaWorker,
): Promise<RecheckResult | null> {
  const last = await lastRun();
  if (last && now.getTime() - Date.parse(last) < EVERY_MS) {
    return null;
  }
  const result: RecheckResult = {checked: 0, changed: []};
  for (const c of await recheckCandidates(BATCH)) {
    const record = await lookup(c.gtin); // throws if the Worker is down: stop, retry later
    result.checked++;
    const prevLookup = await latestLookupHash(c.gtin);
    if (!record || !record.gtin || prevLookup === null || productContentHash(record) === prevLookup) {
      // Not found, never looked up before (photo only), or unchanged.
      await touchProduct(c.gtin);
      continue;
    }
    const saved = await saveProduct(record, 'lookup');
    if (!saved.changed) {
      await touchProduct(c.gtin);
      continue;
    }
    const after = await getSavedProduct(c.gtin);
    if (after?.approval && after.recheckNeeded) {
      result.changed.push({gtin: c.gtin, name: after.name});
    }
  }
  await setLastRun(now.toISOString());
  if (result.changed.length) {
    await notify(result.changed);
  }
  return result;
}
