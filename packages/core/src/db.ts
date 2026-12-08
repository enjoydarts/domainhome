import { sha256Hex } from './auth.js';
import type { DomainInsert, DomainPatch, DomainRecord, ObservationRecord, ObservationWrite, PriceInput, SyncEvent, SyncPlan } from './sync.js';

export type Statement = { sql: string; params?: unknown[] };

export interface Executor {
  all<T>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T>(sql: string, params?: unknown[]): Promise<T | null>;
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  batch(statements: Statement[]): Promise<void>;
}

export async function revisionToken(db: Executor): Promise<string> {
  const domains = await db.all('SELECT id, revision, updated_at FROM domains ORDER BY id');
  const observations = await db.all(
    `SELECT domain_id, connection_id, last_seen_at, ifnull(missing_since, '') AS missing_since
     FROM observations ORDER BY domain_id, connection_id`
  );
  return sha256Hex(JSON.stringify({ domains, observations }));
}

export async function loadDomains(db: Executor): Promise<DomainRecord[]> {
  const rows = await db.all<{
    id: string;
    fqdn: string;
    unicode_name: string | null;
    suffix: string | null;
    active_connection_id: string | null;
    notes: string;
    is_public: number;
    lifecycle: string;
    revision: number;
  }>('SELECT id, fqdn, unicode_name, suffix, active_connection_id, notes, is_public, lifecycle, revision FROM domains');
  return rows.map((row) => ({
    id: row.id,
    fqdn: row.fqdn,
    unicodeName: row.unicode_name,
    suffix: row.suffix,
    activeConnectionId: row.active_connection_id,
    notes: row.notes,
    isPublic: row.is_public,
    lifecycle: row.lifecycle,
    revision: row.revision
  }));
}

export async function loadObservations(db: Executor): Promise<ObservationRecord[]> {
  const rows = await db.all<{
    domain_id: string;
    connection_id: string;
    provider_id: string | null;
    registered_at: string | null;
    expires_at: string | null;
    expiry_date_only: string | null;
    auto_renew: number | null;
    locked: number | null;
    provider_status: string | null;
    nameservers_json: string | null;
    last_seen_at: string;
    missing_since: string | null;
  }>('SELECT * FROM observations');
  return rows.map((row) => ({
    domainId: row.domain_id,
    connectionId: row.connection_id,
    providerId: row.provider_id,
    registeredAt: row.registered_at,
    expiresAt: row.expires_at,
    expiryDateOnly: row.expiry_date_only,
    autoRenew: row.auto_renew,
    locked: row.locked,
    providerStatus: row.provider_status,
    nameserversJson: row.nameservers_json,
    lastSeenAt: row.last_seen_at,
    missingSince: row.missing_since
  }));
}

export async function loadEventKeys(db: Executor): Promise<string[]> {
  const rows = await db.all<{ kind: string; domain_id: string | null; connection_id: string | null; details_json: string }>(
    'SELECT kind, domain_id, connection_id, details_json FROM events'
  );
  return rows.map((row) => {
    const details = JSON.parse(row.details_json) as { otherConnectionId?: string };
    const other = details.otherConnectionId ?? '';
    if (row.kind === 'conflict') return `conflict:${row.domain_id}:${row.connection_id}:${other}`;
    if (row.kind === 'transfer_candidate') return `transfer_candidate:${row.domain_id}:${row.connection_id}:${other}`;
    return `${row.kind}:${row.domain_id}:${row.connection_id}`;
  });
}

export async function commitSync(db: Executor, plan: SyncPlan, connectionId: string, now: string, newId: () => string): Promise<void> {
  const statements: Statement[] = [];
  for (const domain of plan.inserts) statements.push(insertDomain(domain, now));
  for (const patch of plan.patches) {
    const statement = updateDomain(patch, now);
    if (statement) statements.push(statement);
  }
  for (const tag of await tagStatements(db, plan.inserts, newId)) statements.push(tag);
  for (const observation of plan.observations) statements.push(upsertObservation(observation));
  for (const missing of plan.missing) {
    statements.push({
      sql: 'UPDATE observations SET missing_since=? WHERE domain_id=? AND connection_id=? AND missing_since IS NULL',
      params: [missing.since, missing.domainId, connectionId]
    });
  }
  for (const event of plan.events) statements.push(insertEvent(event, now, newId()));
  if (statements.length) await db.batch(statements);
}

async function tagStatements(db: Executor, inserts: DomainInsert[], newId: () => string): Promise<Statement[]> {
  const statements: Statement[] = [];
  for (const domain of inserts) {
    if (!domain.tag) continue;
    const existing = await db.get<{ id: string }>('SELECT id FROM tags WHERE name=?', [domain.tag]);
    const tagId = existing?.id ?? newId();
    if (!existing) statements.push({ sql: 'INSERT INTO tags (id, name) VALUES (?, ?)', params: [tagId, domain.tag] });
    statements.push({ sql: 'INSERT OR IGNORE INTO domain_tags (domain_id, tag_id) VALUES (?, ?)', params: [domain.id, tagId] });
  }
  return statements;
}

function insertDomain(domain: DomainInsert, now: string): Statement {
  return {
    sql: `INSERT INTO domains (
      id, fqdn, unicode_name, suffix, active_connection_id, lifecycle, notes, is_public, public_order, revision, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'held', ?, 0, 0, 0, ?, ?)`,
    params: [domain.id, domain.fqdn, domain.unicodeName, domain.suffix, domain.activeConnectionId, domain.notes, now, now]
  };
}

function updateDomain(patch: DomainPatch, now: string): Statement | null {
  const sets: string[] = [];
  const params: unknown[] = [];
  if (patch.unicodeName !== undefined) {
    sets.push('unicode_name=?');
    params.push(patch.unicodeName);
  }
  if (patch.suffix !== undefined) {
    sets.push('suffix=?');
    params.push(patch.suffix);
  }
  if (patch.activeConnectionId !== undefined) {
    sets.push('active_connection_id=?');
    params.push(patch.activeConnectionId);
  }
  if (!sets.length) return null;
  sets.push('updated_at=?');
  params.push(now, patch.id);
  return { sql: `UPDATE domains SET ${sets.join(', ')} WHERE id=?`, params };
}

function upsertObservation(row: ObservationWrite): Statement {
  return {
    sql: `INSERT INTO observations (
      domain_id, connection_id, provider_id, registered_at, expires_at, expiry_date_only,
      auto_renew, locked, provider_status, nameservers_json, last_seen_at, missing_since
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(domain_id, connection_id) DO UPDATE SET
      provider_id=excluded.provider_id,
      registered_at=excluded.registered_at,
      expires_at=excluded.expires_at,
      expiry_date_only=excluded.expiry_date_only,
      auto_renew=excluded.auto_renew,
      locked=excluded.locked,
      provider_status=excluded.provider_status,
      nameservers_json=excluded.nameservers_json,
      last_seen_at=excluded.last_seen_at,
      missing_since=excluded.missing_since`,
    params: [
      row.domainId,
      row.connectionId,
      row.providerId,
      row.registeredAt,
      row.expiresAt,
      row.expiryDateOnly,
      row.autoRenew,
      row.locked,
      row.providerStatus,
      row.nameserversJson,
      row.lastSeenAt,
      row.missingSince
    ]
  };
}

function insertEvent(event: SyncEvent, now: string, id: string): Statement {
  return {
    sql: 'INSERT INTO events (id, domain_id, connection_id, kind, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    params: [id, event.domainId, event.connectionId, event.kind, JSON.stringify(event.details), now]
  };
}

export async function latestRenewal(db: Executor, domainId: string, connectionId: string | null): Promise<{
  amountMinor: number;
  currency: string;
  periodYears: number | null;
  kind: string;
  operation: string;
} | null> {
  const row = await db.get<{
    amount_minor: number;
    currency: string;
    period_years: number | null;
    kind: string;
    operation: string;
  }>(
    `SELECT amount_minor, currency, period_years, kind, operation FROM prices
     WHERE domain_id=? AND operation='renew' AND ifnull(connection_id, '')=?
     ORDER BY observed_at DESC LIMIT 1`,
    [domainId, connectionId ?? '']
  );
  if (!row) return null;
  return {
    amountMinor: row.amount_minor,
    currency: row.currency,
    periodYears: row.period_years,
    kind: row.kind,
    operation: row.operation
  };
}

export function insertPrice(id: string, price: PriceInput): Statement {
  return {
    sql: `INSERT INTO prices (
      id, domain_id, connection_id, operation, kind, amount_minor, currency, period_years, observed_at, source, includes_tax, includes_fees
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)`,
    params: [
      id,
      price.domainId,
      price.connectionId,
      price.operation,
      price.kind,
      price.amountMinor,
      price.currency.toUpperCase(),
      price.periodYears,
      price.observedAt,
      price.source
    ]
  };
}
