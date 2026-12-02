import {SnoozeRecord} from '../utils/advisor';
import {getDb} from './db';
import {nowIso} from './ids';

/** Shopping Advisor settings and "Not now" records (user_preference rows). */
const SETTINGS_KEY = 'advisor';
const SNOOZE_KEY = 'advisor_snooze';

export interface AdvisorSettings {
  /** The name the user gave their advisor. */
  name: string;
  enabled: boolean;
}

export const DEFAULT_ADVISOR: AdvisorSettings = {name: 'Shopping Advisor', enabled: true};

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const db = await getDb();
  const {rows} = await db.execute('SELECT value_json FROM user_preference WHERE key = ?', [key]);
  try {
    return rows[0] ? {...fallback, ...JSON.parse(String(rows[0].value_json))} : fallback;
  } catch {
    return fallback;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO user_preference (key, value_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value), nowIso()],
  );
}

export async function getAdvisorSettings(): Promise<AdvisorSettings> {
  const s = await readJson<AdvisorSettings>(SETTINGS_KEY, DEFAULT_ADVISOR);
  const name = String(s.name ?? '').trim().slice(0, 30);
  return {name: name || DEFAULT_ADVISOR.name, enabled: s.enabled !== false};
}

export async function setAdvisorSettings(s: AdvisorSettings): Promise<void> {
  await writeJson(SETTINGS_KEY, {name: s.name.trim().slice(0, 30) || DEFAULT_ADVISOR.name, enabled: s.enabled});
}

export async function getSnoozes(): Promise<Record<string, SnoozeRecord>> {
  return readJson<Record<string, SnoozeRecord>>(SNOOZE_KEY, {});
}

export async function setSnooze(itemKey: string, record: SnoozeRecord): Promise<void> {
  const all = await getSnoozes();
  all[itemKey] = record;
  await writeJson(SNOOZE_KEY, all);
}
