import {Store} from '../types/pantry';
import {getDb} from './db';
import {nowIso} from './ids';

/** Saved stores (2.0 M15), on the device. Kroger first; id = "<retailer>:<locationId>". */

export async function listStores(): Promise<Store[]> {
  const db = await getDb();
  const {rows} = await db.execute('SELECT * FROM store ORDER BY sort_order, added_at');
  return rows.map(r => ({
    id: String(r.id),
    retailer: 'kroger',
    locationId: String(r.location_id),
    name: String(r.name),
    address: String(r.address),
  }));
}

export async function addStore(s: Omit<Store, 'id'>): Promise<string> {
  const id = `${s.retailer}:${s.locationId}`;
  const db = await getDb();
  const {rows} = await db.execute('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM store');
  await db.execute(
    `INSERT INTO store (id, retailer, location_id, name, address, sort_order, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, address = excluded.address`,
    [id, s.retailer, s.locationId, s.name, s.address, Number(rows[0]?.next ?? 0), nowIso()],
  );
  return id;
}

/** Removes a store; lists that used it keep their items and lose the store. */
export async function removeStore(id: string): Promise<void> {
  const db = await getDb();
  await db.execute('PRAGMA foreign_keys = ON');
  await db.execute('DELETE FROM store WHERE id = ?', [id]);
}
