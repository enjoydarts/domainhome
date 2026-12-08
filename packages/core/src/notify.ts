export type ExpirySource = {
  domainId: string;
  expiresAt: string | null;
  expiryDateOnly: string | null;
  autoRenew: number | null;
};

export function zonedYmd(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  if (!year || !month || !day) throw new Error('timezone');
  return `${year}-${month}-${day}`;
}

export function diffDays(fromYmd: string, toYmd: string): number {
  const [fromYear, fromMonth, fromDay] = fromYmd.split('-').map(Number);
  const [toYear, toMonth, toDay] = toYmd.split('-').map(Number);
  const from = Date.UTC(fromYear, fromMonth - 1, fromDay);
  const to = Date.UTC(toYear, toMonth - 1, toDay);
  return Math.round((to - from) / 86_400_000);
}

export function daysUntil(source: Pick<ExpirySource, 'expiresAt' | 'expiryDateOnly'>, now: Date, timeZone: string): number | null {
  const today = zonedYmd(now, timeZone);
  if (source.expiryDateOnly && !source.expiresAt) return diffDays(today, source.expiryDateOnly);
  if (source.expiresAt) return diffDays(today, zonedYmd(new Date(source.expiresAt), timeZone));
  return null;
}

export type PlannedNotification = {
  domainId: string;
  kind: string;
  dedupeKey: string;
  days: number;
};

export function planNotifications(input: {
  rows: ExpirySource[];
  now: Date;
  timeZone: string;
  thresholds: number[];
}): PlannedNotification[] {
  const thresholds = [...input.thresholds].filter((value) => value > 0).sort((a, b) => b - a);
  const planned: PlannedNotification[] = [];
  for (const row of input.rows) {
    const days = daysUntil(row, input.now, input.timeZone);
    if (days == null) continue;
    const expiryKey = row.expiresAt ?? row.expiryDateOnly ?? 'unknown';
    if (days < 1) {
      planned.push({
        domainId: row.domainId,
        kind: 'expired',
        dedupeKey: `${row.domainId}:expired:${expiryKey}`,
        days
      });
      continue;
    }
    const threshold = [...thresholds].reverse().find((value) => value >= days);
    if (!threshold) continue;
    planned.push({
      domainId: row.domainId,
      kind: `expiry_${threshold}`,
      dedupeKey: `${row.domainId}:${threshold}:${expiryKey}`,
      days
    });
  }
  return planned;
}

export function expiryLabel(days: number | null, unknownLabel: string): string {
  if (days == null) return unknownLabel;
  return String(days);
}
