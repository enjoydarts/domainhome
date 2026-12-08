import { sha256Hex } from './auth.js';
import { commitSync, insertPrice, loadDomains, loadEventKeys, loadObservations, revisionToken, type Executor } from './db.js';
import { buildImportPlan, type ImportLine, type ImportPayload } from './import-plan.js';
import type { SyncCounts } from './sync.js';

const BATCH_LIMIT = 400;

type StoredPreview = { connectionId: string; payload: ImportPayload };

export type PreviewView = {
  id: string;
  expiresAt: string;
  lines: ImportLine[];
  counts: SyncCounts;
  complete: boolean;
};

export async function storeImportPreview(
  db: Executor,
  input: { id: string; connectionId: string; payload: ImportPayload; now: string; ttlMs: number; newId: () => string }
): Promise<PreviewView> {
  const connection = await db.get<{ id: string }>('SELECT id FROM connections WHERE id=?', [input.connectionId]);
  if (!connection) throw new Error('missing_connection');
  const clean = input.payload.rows.every((row) => row.fqdn && !row.error);
  const payload: ImportPayload = { ...input.payload, complete: input.payload.complete && clean };
  const built = await plan(db, payload, input.connectionId, input.now, input.newId);
  const normalized = JSON.stringify({ connectionId: input.connectionId, payload } satisfies StoredPreview);
  const hash = await sha256Hex(normalized);
  const revision = await revisionToken(db);
  const expiresAt = new Date(Date.parse(input.now) + input.ttlMs).toISOString();
  await db.run(
    `INSERT INTO import_previews (id, connection_id, payload_hash, normalized_json, revision_json, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [input.id, input.connectionId, hash, normalized, revision, expiresAt]
  );
  return { id: input.id, expiresAt, lines: built.lines, counts: built.plan.counts, complete: payload.complete };
}

export async function applyImportPreview(
  db: Executor,
  input: { previewId: string; now: string; newId: () => string }
): Promise<{ status: 'applied'; lines: ImportLine[]; counts: SyncCounts } | { status: 'already_applied' | 'expired' | 'missing' | 'stale' }> {
  const row = await db.get<{
    connection_id: string | null;
    payload_hash: string;
    normalized_json: string;
    revision_json: string;
    expires_at: string;
    applied_at: string | null;
  }>(
    'SELECT connection_id, payload_hash, normalized_json, revision_json, expires_at, applied_at FROM import_previews WHERE id=?',
    [input.previewId]
  );
  if (!row) return { status: 'missing' };
  if (row.applied_at) return { status: 'already_applied' };
  if (row.expires_at <= input.now) return { status: 'expired' };
  if ((await sha256Hex(row.normalized_json)) !== row.payload_hash) return { status: 'stale' };
  if ((await revisionToken(db)) !== row.revision_json) return { status: 'stale' };
  const stored = JSON.parse(row.normalized_json) as StoredPreview;
  if (!row.connection_id || stored.connectionId !== row.connection_id) return { status: 'missing' };
  const built = await plan(db, stored.payload, stored.connectionId, input.now, input.newId);
  const estimate =
    built.plan.inserts.length * 2 +
    built.plan.patches.length +
    built.plan.observations.length +
    built.plan.missing.length +
    built.plan.events.length +
    built.prices.length;
  if (estimate > BATCH_LIMIT) throw new Error('batch_too_large');
  await commitSync(db, built.plan, stored.connectionId, input.now, input.newId);
  if (built.prices.length) await db.batch(built.prices.map((price) => insertPrice(input.newId(), price)));
  const marked = await db.run('UPDATE import_previews SET applied_at=? WHERE id=? AND applied_at IS NULL', [input.now, input.previewId]);
  if (marked.changes !== 1) return { status: 'already_applied' };
  return { status: 'applied', lines: built.lines, counts: built.plan.counts };
}

async function plan(db: Executor, payload: ImportPayload, connectionId: string, now: string, newId: () => string) {
  const latestRows = await db.all<{
    domain_id: string;
    amount_minor: number;
    currency: string;
    period_years: number | null;
    kind: string;
    operation: string;
  }>(
    `SELECT domain_id, amount_minor, currency, period_years, kind, operation FROM prices
     WHERE operation='renew' ORDER BY observed_at DESC`
  );
  const latestPrices = new Map<string, { amountMinor: number; currency: string; periodYears: number | null; kind: string; operation: string }>();
  for (const row of latestRows) {
    if (latestPrices.has(row.domain_id)) continue;
    latestPrices.set(row.domain_id, {
      amountMinor: row.amount_minor,
      currency: row.currency,
      periodYears: row.period_years,
      kind: row.kind,
      operation: row.operation
    });
  }
  return buildImportPlan({
    payload,
    connectionId,
    now,
    domains: await loadDomains(db),
    observations: await loadObservations(db),
    eventKeys: await loadEventKeys(db),
    latestPrices,
    newId
  });
}
