import {ProductCategory} from '../types/product';
import {ApprovalStatus, Fulfilment, ShoppingList, ShoppingListItem} from '../types/pantry';
import {getDb} from './db';
import {newId, nowIso} from './ids';
import {SqlRow} from './sqlTypes';

export const DEFAULT_LIST_NAME = 'My Shopping List';

/** Returns the first list, creating "My Shopping List" if there are none. */
export async function ensureDefaultList(): Promise<string> {
  const db = await getDb();
  const {rows} = await db.execute('SELECT id FROM shopping_list ORDER BY sort_order, created_at LIMIT 1');
  if (rows[0]) {
    return String(rows[0].id);
  }
  return createList(DEFAULT_LIST_NAME);
}

export async function createList(name: string): Promise<string> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('List name is required');
  }
  const db = await getDb();
  const id = newId('list');
  const now = nowIso();
  const {rows} = await db.execute('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM shopping_list');
  await db.execute(
    'INSERT INTO shopping_list (id, name, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    [id, trimmed, Number(rows[0]?.next ?? 0), now, now],
  );
  return id;
}

export async function renameList(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('List name is required');
  }
  const db = await getDb();
  await db.execute('UPDATE shopping_list SET name = ?, updated_at = ? WHERE id = ?', [trimmed, nowIso(), id]);
}

export async function deleteList(id: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM shopping_list WHERE id = ?', [id]);
}

/**
 * Copies a list and its items (all unticked) under a new name, placed right
 * after the original. Returns the new list's id.
 */
export async function duplicateList(id: string, name: string): Promise<string> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('List name is required');
  }
  const db = await getDb();
  const newListId = newId('list');
  const now = nowIso();
  await db.transaction(async tx => {
    const {rows: src} = await tx.execute('SELECT sort_order, store_id, fulfilment FROM shopping_list WHERE id = ?', [id]);
    if (!src[0]) {
      throw new Error('List not found');
    }
    const order = Number(src[0].sort_order);
    // Make room directly after the original.
    await tx.execute('UPDATE shopping_list SET sort_order = sort_order + 1 WHERE sort_order > ?', [order]);
    await tx.execute(
      'INSERT INTO shopping_list (id, name, sort_order, created_at, updated_at, store_id, fulfilment) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [newListId, trimmed, order + 1, now, now, src[0].store_id == null ? null : String(src[0].store_id), String(src[0].fulfilment ?? 'in_store')],
    );
    const {rows: items} = await tx.execute(
      'SELECT gtin, label, quantity, sort_order FROM shopping_list_item WHERE list_id = ? ORDER BY sort_order, added_at',
      [id],
    );
    for (const it of items) {
      await tx.execute(
        `INSERT INTO shopping_list_item (id, list_id, gtin, label, quantity, checked, sort_order, added_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
        [newId('item'), newListId, it.gtin == null ? null : String(it.gtin), String(it.label), Number(it.quantity), Number(it.sort_order), now],
      );
    }
  });
  return newListId;
}

/** Moves a list one place earlier (-1) or later (+1) in the list order. */
export async function moveList(id: string, direction: -1 | 1): Promise<void> {
  const db = await getDb();
  await db.transaction(async tx => {
    const {rows} = await tx.execute('SELECT id FROM shopping_list ORDER BY sort_order, created_at');
    const ids = rows.map(r => String(r.id));
    const i = ids.indexOf(id);
    const j = i + direction;
    if (i < 0 || j < 0 || j >= ids.length) {
      return;
    }
    [ids[i], ids[j]] = [ids[j], ids[i]];
    // Renumber all lists so the order is always 0..n-1 (also repairs ties).
    for (let k = 0; k < ids.length; k++) {
      await tx.execute('UPDATE shopping_list SET sort_order = ? WHERE id = ?', [k, ids[k]]);
    }
  });
}

export async function getLists(): Promise<ShoppingList[]> {
  const db = await getDb();
  const {rows} = await db.execute(
    `SELECT l.id, l.name, l.store_id, l.fulfilment,
            COUNT(i.id) AS item_count,
            COALESCE(SUM(CASE WHEN i.checked = 0 THEN 1 ELSE 0 END), 0) AS unchecked_count
     FROM shopping_list l
     LEFT JOIN shopping_list_item i ON i.list_id = l.id
     GROUP BY l.id
     ORDER BY l.sort_order, l.created_at`,
  );
  return rows.map(r => ({
    id: String(r.id),
    name: String(r.name),
    itemCount: Number(r.item_count),
    uncheckedCount: Number(r.unchecked_count),
    storeId: r.store_id == null ? null : String(r.store_id),
    fulfilment: (['in_store', 'pickup', 'delivery'].includes(String(r.fulfilment)) ? String(r.fulfilment) : 'in_store') as Fulfilment,
  }));
}

function toItem(r: SqlRow): ShoppingListItem {
  return {
    id: String(r.id),
    listId: String(r.list_id),
    gtin: r.gtin ? String(r.gtin) : null,
    label: String(r.label),
    quantity: Number(r.quantity),
    checked: Number(r.checked) === 1,
    approvalStatus: r.status ? (String(r.status) as ApprovalStatus) : null,
    recheckNeeded: r.status != null && r.approved_hash !== r.latest_hash,
    category: r.category ? (String(r.category) as ProductCategory) : null,
    recall: r.recall_id
      ? {
          id: String(r.recall_id),
          classification: String(r.recall_class),
          status: String(r.recall_status),
          reason: String(r.recall_reason),
          reportDate: r.recall_date == null ? null : String(r.recall_date),
        }
      : null,
  };
}

/** Unchecked items first (in the order added), then checked items. */
export async function getItems(listId: string): Promise<ShoppingListItem[]> {
  const db = await getDb();
  const {rows} = await db.execute(
    `SELECT i.id, i.list_id, i.gtin, i.label, i.quantity, i.checked,
            p.category, a.status,
            rc.id AS recall_id, rc.classification AS recall_class, rc.status AS recall_status,
            rc.reason AS recall_reason, rc.report_date AS recall_date,
            sa.content_hash AS approved_hash,
            (SELECT content_hash FROM product_snapshot WHERE gtin = i.gtin ORDER BY id DESC LIMIT 1) AS latest_hash
     FROM shopping_list_item i
     LEFT JOIN product p ON p.gtin = i.gtin
     LEFT JOIN product_approval a ON a.gtin = i.gtin
     LEFT JOIN product_snapshot sa ON sa.id = a.snapshot_id
     LEFT JOIN recall rc ON rc.id = (
       SELECT g.recall_id FROM recall_gtin g JOIN recall r2 ON r2.id = g.recall_id
       WHERE g.gtin = i.gtin ORDER BY r2.report_date DESC LIMIT 1)
     WHERE i.list_id = ?
     ORDER BY i.checked, i.sort_order, i.added_at`,
    [listId],
  );
  return rows.map(toItem);
}

/**
 * Adds a saved product (by gtin) or a free-text item. Adding a product that
 * is already on the list unchecked increases its quantity instead.
 */
export async function addItem(
  listId: string,
  item: {gtin?: string | null; label: string; quantity?: number},
): Promise<string> {
  const label = item.label.trim();
  if (!label) {
    throw new Error('Item name is required');
  }
  const qty = Math.max(1, Math.floor(item.quantity ?? 1));
  const db = await getDb();
  let id = '';
  await db.transaction(async tx => {
    if (item.gtin) {
      const {rows} = await tx.execute(
        'SELECT id FROM shopping_list_item WHERE list_id = ? AND gtin = ? AND checked = 0 LIMIT 1',
        [listId, item.gtin],
      );
      if (rows[0]) {
        id = String(rows[0].id);
        await tx.execute('UPDATE shopping_list_item SET quantity = quantity + ? WHERE id = ?', [qty, id]);
        return;
      }
    }
    id = newId('item');
    const {rows: order} = await tx.execute(
      'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM shopping_list_item WHERE list_id = ?',
      [listId],
    );
    await tx.execute(
      `INSERT INTO shopping_list_item (id, list_id, gtin, label, quantity, checked, sort_order, added_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
      [id, listId, item.gtin ?? null, label, qty, Number(order[0]?.next ?? 0), nowIso()],
    );
    await tx.execute('UPDATE shopping_list SET updated_at = ? WHERE id = ?', [nowIso(), listId]);
  });
  return id;
}

export async function setChecked(itemId: string, checked: boolean): Promise<void> {
  const db = await getDb();
  await db.execute('UPDATE shopping_list_item SET checked = ? WHERE id = ?', [checked ? 1 : 0, itemId]);
}

export async function setQuantity(itemId: string, quantity: number): Promise<void> {
  const db = await getDb();
  if (quantity < 1) {
    await db.execute('DELETE FROM shopping_list_item WHERE id = ?', [itemId]);
    return;
  }
  await db.execute('UPDATE shopping_list_item SET quantity = ? WHERE id = ?', [Math.floor(quantity), itemId]);
}

export async function removeItem(itemId: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM shopping_list_item WHERE id = ?', [itemId]);
}

/** After a shopping trip: remove ticked items, or untick them for reuse. */
/** Key that identifies "the same thing" across trips: gtin, else normalised label. */
export function purchaseItemKey(gtin: string | null, label: string): string {
  return gtin ? gtin : `label:${label.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

/**
 * After a shopping trip: record the ticked items as purchases (2.0 M16
 * purchase history), then remove them or untick them for reuse.
 */
export async function finishTrip(listId: string, mode: 'remove' | 'reset'): Promise<number> {
  const db = await getDb();
  let recorded = 0;
  await db.transaction(async tx => {
    const {rows} = await tx.execute(
      'SELECT gtin, label, quantity FROM shopping_list_item WHERE list_id = ? AND checked = 1',
      [listId],
    );
    const at = nowIso();
    for (const r of rows) {
      const gtin = r.gtin == null ? null : String(r.gtin);
      const label = String(r.label);
      await tx.execute(
        `INSERT INTO purchase_event (id, item_key, gtin, label, quantity, list_id, purchased_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [newId('buy'), purchaseItemKey(gtin, label), gtin, label, Number(r.quantity), listId, at],
      );
      recorded++;
    }
    if (mode === 'remove') {
      await tx.execute('DELETE FROM shopping_list_item WHERE list_id = ? AND checked = 1', [listId]);
    } else {
      await tx.execute('UPDATE shopping_list_item SET checked = 0 WHERE list_id = ?', [listId]);
    }
  });
  return recorded;
}

export interface PurchaseEvent {
  itemKey: string;
  gtin: string | null;
  label: string;
  quantity: number;
  purchasedAt: string;
}

/** Purchase history, newest first (optionally for one item). */
export async function getPurchaseHistory(itemKey?: string): Promise<PurchaseEvent[]> {
  const db = await getDb();
  const {rows} = await db.execute(
    `SELECT item_key, gtin, label, quantity, purchased_at FROM purchase_event
     ${itemKey ? 'WHERE item_key = ?' : ''} ORDER BY purchased_at DESC`,
    itemKey ? [itemKey] : [],
  );
  return rows.map(r => ({
    itemKey: String(r.item_key),
    gtin: r.gtin == null ? null : String(r.gtin),
    label: String(r.label),
    quantity: Number(r.quantity),
    purchasedAt: String(r.purchased_at),
  }));
}

/** Which saved store a list is for, and how it will be shopped (M13/M15). */
export async function setListStore(listId: string, storeId: string | null, fulfilment: Fulfilment): Promise<void> {
  const db = await getDb();
  await db.execute('UPDATE shopping_list SET store_id = ?, fulfilment = ?, updated_at = ? WHERE id = ?', [storeId, fulfilment, nowIso(), listId]);
}

/** Purchase keys of everything still to buy on any list (for the Shopping Advisor). */
export async function openItemKeys(): Promise<Set<string>> {
  const db = await getDb();
  const {rows} = await db.execute('SELECT gtin, label FROM shopping_list_item WHERE checked = 0');
  return new Set(rows.map(r => purchaseItemKey(r.gtin == null ? null : String(r.gtin), String(r.label))));
}

/** Lists that contain a product (to show "On your list" on the product screen). */
export async function listsContaining(gtin: string): Promise<string[]> {
  const db = await getDb();
  const {rows} = await db.execute(
    'SELECT DISTINCT list_id FROM shopping_list_item WHERE gtin = ? AND checked = 0',
    [gtin],
  );
  return rows.map(r => String(r.list_id));
}
