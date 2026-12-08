import type { Executor } from '@domainhome/core';
import type { Locale } from '#lib/i18n';

export const SETTING_DEFAULTS = {
  locale: 'ja',
  theme: 'system',
  time_zone: 'Asia/Tokyo',
  base_currency: 'JPY',
  thresholds: '30,14,7,1',
  showcase_enabled: '0',
  showcase_index: '0',
  showcase_name: '',
  showcase_bio: '',
  showcase_for_sale: '0'
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;
export type Settings = Record<SettingKey, string>;

export async function readSettings(db: Executor): Promise<Settings> {
  const rows = await db.all<{ key: string; value: string }>('SELECT key, value FROM settings');
  const values: Settings = { ...SETTING_DEFAULTS };
  for (const row of rows) {
    if (row.key in SETTING_DEFAULTS) values[row.key as SettingKey] = row.value;
  }
  if (!validTimeZone(values.time_zone)) values.time_zone = SETTING_DEFAULTS.time_zone;
  return values;
}

export function validTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function parseThresholds(value: string): number[] {
  const numbers = value
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((part) => Number.isInteger(part) && part > 0 && part <= 365);
  return numbers.length ? numbers : [30, 14, 7, 1];
}

export function localeOf(value: string): Locale {
  return value === 'en' ? 'en' : 'ja';
}

export async function writeSettings(db: Executor, patch: Partial<Settings>): Promise<void> {
  const statements = Object.entries(patch)
    .filter((entry): entry is [SettingKey, string] => entry[0] in SETTING_DEFAULTS && typeof entry[1] === 'string')
    .map(([key, value]) => ({ sql: 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', params: [key, value] }));
  if (statements.length) await db.batch(statements);
}
