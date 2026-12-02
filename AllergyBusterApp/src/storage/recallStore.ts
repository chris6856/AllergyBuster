import {Recall} from '../utils/recallParse';
import {getDb} from './db';
import {nowIso} from './ids';
import {SqlRow} from './sqlTypes';

/** Recalls are kept for this long after their report date. */
const KEEP_DAYS = 400;
const META_KEY = 'recall_sync';

export interface RecallSyncMeta {
  /** When the last successful sync finished (ISO). */
  lastSyncAt: string | null;
  /** Latest report date covered (YYYYMMDD). */
  throughDate: string | null;
}

export type StoredRecall = Omit<Recall, 'gtins'>;

/** A recall that matches an item on one of the user's lists. */
export interface RecallMatch {
  recall: StoredRecall;
  gtin: string;
  label: string;
  listName: string;
}

function toRecall(r: SqlRow, prefix = ''): StoredRecall {
  return {
    id: String(r[`${prefix}id`]),
    source: String(r[`${prefix}source`]) as Recall['source'],
    product: String(r[`${prefix}product`]),
    firm: String(r[`${prefix}firm`]),
    reason: String(r[`${prefix}reason`]),
    classification: String(r[`${prefix}classification`]),
    status: String(r[`${prefix}status`]),
    reportDate: r[`${prefix}report_date`] == null ? null : String(r[`${prefix}report_date`]),
  };
}

/** Inserts or updates recalls (status changes, e.g. Ongoing → Terminated). */
export async function upsertRecalls(recalls: Recall[]): Promise<void> {
  if (recalls.length === 0) {
    return;
  }
  const db = await getDb();
  await db.transaction(async tx => {
    for (const r of recalls) {
      await tx.execute(
        `INSERT INTO recall (id, source, product, firm, reason, classification, status, report_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET product = excluded.product, firm = excluded.firm,
           reason = excluded.reason, classification = excluded.classification,
           status = excluded.status, report_date = excluded.report_date`,
        [r.id, r.source, r.product, r.firm, r.reason, r.classification, r.status, r.reportDate],
      );
      for (const g of r.gtins) {
        await tx.execute('INSERT OR IGNORE INTO recall_gtin (gtin, recall_id) VALUES (?, ?)', [g, r.id]);
      }
    }
  });
}

/** Recalls naming this barcode, newest first. */
export async function recallsForGtin(gtin: string): Promise<StoredRecall[]> {
  const db = await getDb();
  const {rows} = await db.execute(
    `SELECT r.* FROM recall_gtin g JOIN recall r ON r.id = g.recall_id
     WHERE g.gtin = ? ORDER BY r.report_date DESC`,
    [gtin],
  );
  return rows.map(r => toRecall(r));
}

/** Recalls matching items on any shopping list (onlyNew: not yet notified). */
export async function listRecallMatches(onlyNew = false): Promise<RecallMatch[]> {
  const db = await getDb();
  const {rows} = await db.execute(
    `SELECT DISTINCT r.*, i.gtin AS item_gtin, i.label AS item_label, l.name AS list_name
     FROM shopping_list_item i
     JOIN shopping_list l ON l.id = i.list_id
     JOIN recall_gtin g ON g.gtin = i.gtin
     JOIN recall r ON r.id = g.recall_id
     ${onlyNew ? 'LEFT JOIN recall_notice n ON n.recall_id = r.id AND n.gtin = i.gtin WHERE n.recall_id IS NULL' : ''}
     ORDER BY r.report_date DESC`,
  );
  const seen = new Set<string>();
  const out: RecallMatch[] = [];
  for (const r of rows) {
    const key = `${r.id}|${r.item_gtin}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push({recall: toRecall(r), gtin: String(r.item_gtin), label: String(r.item_label), listName: String(r.list_name)});
    }
  }
  return out;
}

export async function markNotified(matches: RecallMatch[]): Promise<void> {
  const db = await getDb();
  const at = nowIso();
  for (const m of matches) {
    await db.execute('INSERT OR IGNORE INTO recall_notice (recall_id, gtin, notified_at) VALUES (?, ?, ?)', [m.recall.id, m.gtin, at]);
  }
}

/** Drops recalls reported more than KEEP_DAYS before `now`. */
export async function pruneRecalls(now: Date = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
  const db = await getDb();
  await db.execute('PRAGMA foreign_keys = ON');
  await db.execute('DELETE FROM recall WHERE report_date IS NOT NULL AND report_date < ?', [cutoff]);
}

export async function getSyncMeta(): Promise<RecallSyncMeta> {
  const db = await getDb();
  const {rows} = await db.execute('SELECT value_json FROM user_preference WHERE key = ?', [META_KEY]);
  try {
    const v = rows[0] ? JSON.parse(String(rows[0].value_json)) : {};
    return {lastSyncAt: v.lastSyncAt ?? null, throughDate: v.throughDate ?? null};
  } catch {
    return {lastSyncAt: null, throughDate: null};
  }
}

export async function setSyncMeta(meta: RecallSyncMeta): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO user_preference (key, value_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    [META_KEY, JSON.stringify(meta), nowIso()],
  );
}
