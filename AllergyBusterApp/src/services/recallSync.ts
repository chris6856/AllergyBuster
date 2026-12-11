import {httpClient} from './http';
import {parseEnforcement, Recall, RecallSource} from '../utils/recallParse';
import {getSyncMeta, listRecallMatches, markNotified, pruneRecalls, RecallMatch, setSyncMeta, upsertRecalls} from '../storage/recallStore';

/**
 * Automated recall alerts (2.0): FDA's public enforcement reports (openFDA)
 * are downloaded to the device — the first time the last 12 months, then
 * once a day only newly reported ones (with a 7-day overlap, because FDA
 * reports can appear late). Matching against shopping list items happens on
 * the device, so nothing about the user's lists is sent anywhere.
 */
const ENDPOINTS: Record<RecallSource, string> = {
  fda_food: 'https://api.fda.gov/food/enforcement.json',
  fda_drug: 'https://api.fda.gov/drug/enforcement.json',
};
const PAGE = 1000;
const MAX_SKIP = 25000; // openFDA's limit for skip paging
const SYNC_EVERY_MS = 24 * 3600 * 1000;
const FIRST_DAYS = 365;
const OVERLAP_DAYS = 7;

const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '');
const fromYmd = (s: string) => new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T00:00:00Z`);

export async function fetchRecalls(source: RecallSource, from: string, to: string): Promise<Recall[]> {
  const out: Recall[] = [];
  for (let skip = 0; skip <= MAX_SKIP; skip += PAGE) {
    let results: any[] = [];
    let total = 0;
    try {
      const res = await httpClient.get(ENDPOINTS[source], {
        params: {search: `report_date:[${from} TO ${to}]`, limit: PAGE, skip},
        timeout: 30000,
      });
      results = res.data?.results ?? [];
      total = Number(res.data?.meta?.results?.total ?? 0);
    } catch (err: any) {
      if (err?.response?.status === 404) {
        break; // openFDA's "no matches"
      }
      throw err;
    }
    for (const r of results) {
      const parsed = parseEnforcement(r, source);
      if (parsed) {
        out.push(parsed);
      }
    }
    if (results.length < PAGE || skip + PAGE >= total) {
      break;
    }
  }
  return out;
}

/**
 * Downloads new recalls if the last sync was over a day ago, and returns
 * list items matched by a recall the user hasn't been told about yet
 * (marking them as notified via `notify`).
 */
export async function syncRecalls(
  notify: (matches: RecallMatch[]) => Promise<boolean>,
  now: Date = new Date(),
): Promise<RecallMatch[]> {
  const meta = await getSyncMeta();
  if (meta.lastSyncAt && now.getTime() - Date.parse(meta.lastSyncAt) < SYNC_EVERY_MS) {
    return [];
  }
  const start = meta.throughDate
    ? new Date(fromYmd(meta.throughDate).getTime() - OVERLAP_DAYS * 86400000)
    : new Date(now.getTime() - FIRST_DAYS * 86400000);
  const from = ymd(start);
  const to = ymd(now);
  for (const source of Object.keys(ENDPOINTS) as RecallSource[]) {
    await upsertRecalls(await fetchRecalls(source, from, to));
  }
  await pruneRecalls(now);
  await setSyncMeta({lastSyncAt: now.toISOString(), throughDate: to});

  const fresh = await listRecallMatches(true);
  if (fresh.length && (await notify(fresh))) {
    await markNotified(fresh);
  }
  return fresh;
}
