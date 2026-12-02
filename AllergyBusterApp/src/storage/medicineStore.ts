import {Medicine} from '../types/medicine';
import {getDb} from './db';
import {newId, nowIso} from './ids';
import {SqlRow} from './sqlTypes';

function parseList(v: unknown): string[] {
  try {
    const x = JSON.parse(String(v ?? '[]'));
    return Array.isArray(x) ? x.map(String) : [];
  } catch {
    return [];
  }
}

function toMedicine(r: SqlRow): Medicine {
  return {
    id: String(r.id),
    enteredName: String(r.entered_name),
    displayName: String(r.display_name),
    rxcui: r.rxcui == null ? null : String(r.rxcui),
    ingredients: parseList(r.ingredients_json),
    classes: parseList(r.classes_json),
    addedAt: String(r.added_at),
  };
}

export async function listMedicines(): Promise<Medicine[]> {
  const db = await getDb();
  const {rows} = await db.execute('SELECT * FROM medicine ORDER BY display_name COLLATE NOCASE');
  return rows.map(toMedicine);
}

export async function addMedicine(m: Omit<Medicine, 'id' | 'addedAt'>): Promise<string> {
  const name = m.displayName.trim();
  if (!name) {
    throw new Error('Medicine name is required');
  }
  const db = await getDb();
  if (m.rxcui) {
    const {rows} = await db.execute('SELECT id FROM medicine WHERE rxcui = ?', [m.rxcui]);
    if (rows[0]) {
      return String(rows[0].id); // already in the list
    }
  }
  const id = newId('med');
  await db.execute(
    `INSERT INTO medicine (id, entered_name, display_name, rxcui, ingredients_json, classes_json, added_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      m.enteredName.trim(),
      name,
      m.rxcui,
      JSON.stringify([...new Set(m.ingredients.map(i => i.toLowerCase()))]),
      JSON.stringify([...new Set(m.classes)]),
      nowIso(),
    ],
  );
  return id;
}

export async function removeMedicine(id: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM medicine WHERE id = ?', [id]);
}
