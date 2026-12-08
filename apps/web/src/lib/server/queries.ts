import { annualMinor, daysUntil, formatMinor, sumAnnual, type Executor } from '@domainhome/core';
import { localeTag, type Locale } from '#lib/i18n';
import { formatDay, formatWhen } from '#lib/format';
import { parseThresholds, type Settings } from './settings.js';

type DomainRow = {
  id: string;
  fqdn: string;
  unicode_name: string | null;
  suffix: string | null;
  lifecycle: string;
  notes: string;
  is_public: number;
  public_title: string | null;
  public_description: string | null;
  public_url: string | null;
  public_order: number;
  revision: number;
  updated_at: string;
  connection_id: string | null;
  provider: string | null;
  label: string | null;
  expires_at: string | null;
  expiry_date_only: string | null;
  auto_renew: number | null;
  locked: number | null;
  provider_status: string | null;
  nameservers_json: string | null;
  last_seen_at: string | null;
  missing_since: string | null;
  registered_at: string | null;
};

export type DomainView = DomainRow & {
  tags: string[];
  days: number | null;
  expiryLabel: string;
  annualLabel: string;
  annualMinor: number | null;
  currency: string | null;
  priceKind: string | null;
};

const DOMAIN_SQL = `SELECT d.id, d.fqdn, d.unicode_name, d.suffix, d.lifecycle, d.notes, d.is_public,
  d.public_title, d.public_description, d.public_url, d.public_order, d.revision, d.updated_at,
  c.id AS connection_id, c.provider, c.label,
  o.expires_at, o.expiry_date_only, o.auto_renew, o.locked, o.provider_status, o.nameservers_json,
  o.last_seen_at, o.missing_since, o.registered_at
  FROM domains d
  LEFT JOIN connections c ON c.id = d.active_connection_id
  LEFT JOIN observations o ON o.domain_id = d.id AND o.connection_id = d.active_connection_id`;

export async function loadDomainViews(db: Executor, settings: Settings, locale: Locale, now = new Date()): Promise<DomainView[]> {
  const rows = await db.all<DomainRow>(`${DOMAIN_SQL} ORDER BY d.fqdn`);
  const tags = await db.all<{ domain_id: string; name: string }>(
    `SELECT dt.domain_id, t.name FROM domain_tags dt JOIN tags t ON t.id = dt.tag_id ORDER BY t.name`
  );
  const prices = await db.all<{ domain_id: string; amount_minor: number; currency: string; period_years: number | null; kind: string }>(
    `SELECT domain_id, amount_minor, currency, period_years, kind FROM prices WHERE operation='renew' ORDER BY observed_at DESC`
  );
  const tagMap = new Map<string, string[]>();
  for (const tag of tags) {
    const list = tagMap.get(tag.domain_id) ?? [];
    list.push(tag.name);
    tagMap.set(tag.domain_id, list);
  }
  const priceMap = new Map<string, { amount_minor: number; currency: string; period_years: number | null; kind: string }>();
  for (const price of prices) if (!priceMap.has(price.domain_id)) priceMap.set(price.domain_id, price);
  const tag = localeTag(locale);
  return rows.map((row) => {
    const days = daysUntil({ expiresAt: row.expires_at, expiryDateOnly: row.expiry_date_only }, now, settings.time_zone);
    const price = priceMap.get(row.id);
    const annual = price ? annualMinor(price.amount_minor, price.period_years) : null;
    const expiryLabel = row.expiry_date_only
      ? row.expiry_date_only
      : row.expires_at
        ? formatDay(row.expires_at, tag, settings.time_zone)
        : '';
    return {
      ...row,
      tags: tagMap.get(row.id) ?? [],
      days,
      expiryLabel,
      annualLabel: annual != null && price ? formatMinor(annual, price.currency, tag) : '',
      annualMinor: annual,
      currency: price?.currency ?? null,
      priceKind: price?.kind ?? null
    };
  });
}

export async function overview(db: Executor, settings: Settings, locale: Locale) {
  const domains = await loadDomainViews(db, settings, locale);
  const held = domains.filter((domain) => domain.lifecycle !== 'archived');
  const expiring = held.filter((domain) => domain.days != null && domain.days >= 0 && domain.days <= 30);
  const prices = await db.all<{ domain_id: string; amount_minor: number; currency: string; period_years: number | null }>(
    `SELECT domain_id, amount_minor, currency, period_years FROM prices WHERE operation='renew' ORDER BY observed_at DESC`
  );
  const seen = new Set<string>();
  const annualRows: { amountMinor: number; currency: string; years: number | null }[] = [];
  const heldIds = new Set(held.map((domain) => domain.id));
  for (const price of prices) {
    if (!heldIds.has(price.domain_id) || seen.has(price.domain_id)) continue;
    seen.add(price.domain_id);
    annualRows.push({ amountMinor: price.amount_minor, currency: price.currency, years: price.period_years });
  }
  const annual = sumAnnual(annualRows);
  const tag = localeTag(locale);
  const totals = annual.totals.map((total) => formatMinor(total.minor, total.currency, tag));
  const upcoming = [...held].filter((domain) => domain.days != null).sort((a, b) => (a.days ?? 0) - (b.days ?? 0)).slice(0, 8);
  const byRegistrar = countBy(held.map((domain) => domain.provider ?? '—'));
  const bySuffix = countBy(held.map((domain) => domain.suffix ?? '—'));
  const byMonth = countBy(
    held.map((domain) => (domain.expiry_date_only ? domain.expiry_date_only.slice(0, 7) : domain.expires_at ? domain.expires_at.slice(0, 7) : '—'))
  );
  const jobs = await db.all<{ id: string; status: string; error_code: string | null; finished_at: string | null; label: string | null }>(
    `SELECT j.id, j.status, j.error_code, j.finished_at, c.label FROM jobs j
     LEFT JOIN connections c ON c.id = j.connection_id ORDER BY j.created_at DESC LIMIT 6`
  );
  const unread = await db.get<{ n: number }>(`SELECT count(*) AS n FROM notifications WHERE read_at IS NULL`);
  return {
    held: held.length,
    expiring: expiring.length,
    published: domains.filter((domain) => domain.is_public === 1).length,
    totals,
    excluded: annual.excluded,
    upcoming,
    byRegistrar,
    bySuffix,
    byMonth,
    jobs: jobs.map((job) => ({ ...job, finishedLabel: formatWhen(job.finished_at, tag, settings.time_zone) })),
    unread: unread?.n ?? 0,
    thresholds: parseThresholds(settings.thresholds)
  };
}

function countBy(values: string[]): { name: string; count: number }[] {
  const map = new Map<string, number>();
  for (const value of values) map.set(value, (map.get(value) ?? 0) + 1);
  return [...map.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function filterDomains(domains: DomainView[], url: URL) {
  const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
  const provider = url.searchParams.get('provider') ?? '';
  const lifecycle = url.searchParams.get('lifecycle') ?? '';
  const visibility = url.searchParams.get('public') ?? '';
  const expiry = url.searchParams.get('expiry') ?? '';
  const page = Math.max(1, Number(url.searchParams.get('page') ?? '1') || 1);
  const filtered = domains.filter((domain) => {
    if (q) {
      const haystack = `${domain.fqdn} ${domain.unicode_name ?? ''} ${domain.tags.join(' ')}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    if (provider && domain.provider !== provider) return false;
    if (lifecycle && domain.lifecycle !== lifecycle) return false;
    if (visibility === '1' && domain.is_public !== 1) return false;
    if (visibility === '0' && domain.is_public !== 0) return false;
    if (expiry === '30' && !(domain.days != null && domain.days >= 0 && domain.days <= 30)) return false;
    if (expiry === 'expired' && !(domain.days != null && domain.days < 1)) return false;
    if (expiry === 'unknown' && domain.days != null) return false;
    return true;
  });
  const sort = url.searchParams.get('sort') === 'expiry' ? 'expiry' : 'fqdn';
  filtered.sort((a, b) => {
    if (sort === 'expiry') return (a.days ?? 99999) - (b.days ?? 99999) || a.fqdn.localeCompare(b.fqdn);
    return a.fqdn.localeCompare(b.fqdn);
  });
  const size = 50;
  const start = (page - 1) * size;
  return { rows: filtered.slice(start, start + size), total: filtered.length, page, pages: Math.max(1, Math.ceil(filtered.length / size)), q, provider, lifecycle, visibility, expiry, sort };
}

export async function domainDetail(db: Executor, id: string, settings: Settings, locale: Locale) {
  const domains = await loadDomainViews(db, settings, locale);
  const domain = domains.find((item) => item.id === id);
  if (!domain) return null;
  const observations = await db.all<{
    connection_id: string;
    label: string;
    provider: string;
    provider_status: string | null;
    expires_at: string | null;
    expiry_date_only: string | null;
    auto_renew: number | null;
    locked: number | null;
    nameservers_json: string | null;
    last_seen_at: string;
    missing_since: string | null;
    registered_at: string | null;
  }>(
    `SELECT o.connection_id, c.label, c.provider, o.provider_status, o.expires_at, o.expiry_date_only, o.auto_renew, o.locked,
      o.nameservers_json, o.last_seen_at, o.missing_since, o.registered_at
     FROM observations o JOIN connections c ON c.id = o.connection_id WHERE o.domain_id=? ORDER BY o.last_seen_at DESC`,
    [id]
  );
  const prices = await db.all<{
    kind: string;
    amount_minor: number;
    currency: string;
    period_years: number | null;
    observed_at: string;
    source: string;
  }>(`SELECT kind, amount_minor, currency, period_years, observed_at, source FROM prices WHERE domain_id=? ORDER BY observed_at DESC LIMIT 20`, [id]);
  const events = await db.all<{ kind: string; details_json: string; created_at: string }>(
    `SELECT kind, details_json, created_at FROM events WHERE domain_id=? ORDER BY created_at DESC LIMIT 20`,
    [id]
  );
  const tag = localeTag(locale);
  return {
    domain,
    observations: observations.map((row) => ({
      ...row,
      nameservers: parseHosts(row.nameservers_json),
      lastSeenLabel: formatWhen(row.last_seen_at, tag, settings.time_zone),
      missingLabel: formatWhen(row.missing_since, tag, settings.time_zone),
      registeredLabel: formatWhen(row.registered_at, tag, settings.time_zone)
    })),
    prices: prices.map((price) => ({
      ...price,
      amountLabel: formatMinor(price.amount_minor, price.currency, tag),
      observedLabel: formatWhen(price.observed_at, tag, settings.time_zone)
    })),
    events: events.map((event) => ({ ...event, createdLabel: formatWhen(event.created_at, tag, settings.time_zone) }))
  };
}

function parseHosts(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export async function connectionCards(db: Executor, locale: Locale, timeZone: string) {
  const rows = await db.all<{
    id: string;
    provider: string;
    label: string;
    enabled: number;
    last_success_at: string | null;
    next_sync_at: string | null;
    domains: number;
  }>(
    `SELECT c.id, c.provider, c.label, c.enabled, c.last_success_at, c.next_sync_at,
      (SELECT count(*) FROM observations o WHERE o.connection_id=c.id AND o.missing_since IS NULL) AS domains
     FROM connections c ORDER BY c.created_at`
  );
  const jobs = await db.all<{ connection_id: string | null; status: string; error_code: string | null }>(
    `SELECT connection_id, status, error_code FROM jobs WHERE type='sync' ORDER BY created_at DESC`
  );
  const latest = new Map<string, { status: string; error_code: string | null }>();
  for (const job of jobs) if (job.connection_id && !latest.has(job.connection_id)) latest.set(job.connection_id, job);
  const tag = localeTag(locale);
  return rows.map((row) => ({
    ...row,
    lastSuccessLabel: formatWhen(row.last_success_at, tag, timeZone),
    job: latest.get(row.id) ?? null
  }));
}

export async function costReport(db: Executor, settings: Settings, locale: Locale) {
  const domains = await loadDomainViews(db, settings, locale);
  const rates = await db.all<{
    id: string;
    base_currency: string;
    quote_currency: string;
    rate_numerator: number;
    rate_denominator: number;
    observed_at: string;
  }>(`SELECT id, base_currency, quote_currency, rate_numerator, rate_denominator, observed_at FROM fx_rates ORDER BY observed_at DESC`);
  const rows = domains.filter((domain) => domain.lifecycle !== 'archived' && domain.annualLabel);
  return { rows, rates, base: settings.base_currency };
}

export async function activityFeed(db: Executor, locale: Locale, timeZone: string) {
  const tag = localeTag(locale);
  const events = await db.all<{ id: string; kind: string; details_json: string; created_at: string; fqdn: string | null }>(
    `SELECT e.id, e.kind, e.details_json, e.created_at, d.fqdn FROM events e
     LEFT JOIN domains d ON d.id = e.domain_id ORDER BY e.created_at DESC LIMIT 80`
  );
  const notifications = await db.all<{ id: string; kind: string; created_at: string; read_at: string | null; fqdn: string | null }>(
    `SELECT n.id, n.kind, n.created_at, n.read_at, d.fqdn FROM notifications n
     LEFT JOIN domains d ON d.id = n.domain_id ORDER BY n.created_at DESC LIMIT 80`
  );
  const jobs = await db.all<{ id: string; status: string; error_code: string | null; summary_json: string | null; created_at: string; label: string | null }>(
    `SELECT j.id, j.status, j.error_code, j.summary_json, j.created_at, c.label FROM jobs j
     LEFT JOIN connections c ON c.id = j.connection_id ORDER BY j.created_at DESC LIMIT 40`
  );
  return {
    events: events.map((event) => ({ ...event, createdLabel: formatWhen(event.created_at, tag, timeZone) })),
    notifications: notifications.map((item) => ({ ...item, createdLabel: formatWhen(item.created_at, tag, timeZone) })),
    jobs: jobs.map((job) => ({ ...job, createdLabel: formatWhen(job.created_at, tag, timeZone) }))
  };
}
