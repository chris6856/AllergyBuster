import {getDb} from './db';
import {nowIso} from './ids';

/**
 * Loyalty numbers per retailer (2.0 M18), on the device only. For Kroger
 * this is the Plus Card number or the Alt ID (usually a phone number).
 */
const KEY = 'loyalty';

export type LoyaltyNumbers = Partial<Record<'kroger', string>>;

/** Digits only, 7–19 long (Alt ID phone numbers to card numbers); otherwise null. */
export function cleanLoyaltyNumber(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 19 ? digits : null;
}

/** "513 555 0100" / "4800 1234 5678" style grouping for reading aloud at checkout. */
export function formatLoyaltyNumber(digits: string): string {
  if (digits.length === 10) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export async function getLoyaltyNumbers(): Promise<LoyaltyNumbers> {
  const db = await getDb();
  const {rows} = await db.execute('SELECT value_json FROM user_preference WHERE key = ?', [KEY]);
  try {
    return rows[0] ? (JSON.parse(String(rows[0].value_json)) as LoyaltyNumbers) : {};
  } catch {
    return {};
  }
}

export async function setLoyaltyNumber(retailer: 'kroger', number: string | null): Promise<void> {
  const all = await getLoyaltyNumbers();
  if (number) {
    all[retailer] = number;
  } else {
    delete all[retailer];
  }
  const db = await getDb();
  await db.execute(
    `INSERT INTO user_preference (key, value_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    [KEY, JSON.stringify(all), nowIso()],
  );
}
