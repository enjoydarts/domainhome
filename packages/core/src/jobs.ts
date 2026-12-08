import { createAdapter, isRetryable, nextDelayMs, RegistrarError, type RegistrarAdapter } from './adapters.js';
import {
  commitSync,
  insertPrice,
  latestRenewal,
  loadDomains,
  loadEventKeys,
  loadObservations,
  type Executor
} from './db.js';
import { normalizeDomain } from './normalize.js';
import { planSync, shouldInsertPrice, type Snapshot } from './sync.js';

export type JobRow = {
  id: string;
  connection_id: string | null;
  type: string;
  status: string;
  cursor: string | null;
  attempts: number;
  summary_json: string | null;
  error_code: string | null;
};

type FetchSummary = {
  phase: 'fetched';
  expected: number;
  blockMissing: boolean;
  invalid: { fqdn: string; message: string }[];
  pages: number;
};

export async function enqueueSync(db: Executor, connectionId: string, now: string, newId: () => string): Promise<string> {
  const existing = await db.get<{ id: string }>(
    `SELECT id FROM jobs WHERE connection_id=? AND type='sync' AND status IN ('queued','running') ORDER BY created_at DESC LIMIT 1`,
    [connectionId]
  );
  if (existing) return existing.id;
  const id = newId();
  await db.run(
    `INSERT INTO jobs (id, connection_id, type, status, attempts, next_run_at, created_at) VALUES (?, ?, 'sync', 'queued', 0, ?, ?)`,
    [id, connectionId, now, now]
  );
  return id;
}

export async function runSyncJob(
  db: Executor,
  jobId: string,
  options: {
    now: Date;
    owner: string;
    leaseMs: number;
    maxPages: number;
    newId: () => string;
    decrypt: (row: { ciphertext: Uint8Array | null; nonce: Uint8Array | null; provider: string; id: string }) => Promise<Record<string, string>>;
    fetchImpl?: typeof fetch;
    adapterFor?: (provider: string, config: Record<string, unknown>, secrets: Record<string, string>) => RegistrarAdapter;
    rand?: () => number;
  }
): Promise<JobRow> {
  const nowIso = options.now.toISOString();
  const leaseUntil = new Date(options.now.getTime() + options.leaseMs).toISOString();
  const claimed = await db.run(
    `UPDATE jobs SET status='running', lease_owner=?, lease_until=?
     WHERE id=? AND type='sync' AND status IN ('queued','running') AND next_run_at<=?
       AND (lease_until IS NULL OR lease_until<=?)`,
    [options.owner, leaseUntil, jobId, nowIso, nowIso]
  );
  const current = await readJob(db, jobId);
  if (!current || claimed.changes === 0) return current ?? Promise.reject(new Error('missing_job'));
  if (current.status === 'succeeded' || current.status === 'failed' || current.status === 'partial') return current;
  try {
    if (current.cursor !== '__done__') {
      const sliced = await fetchSlice(db, current, options, nowIso);
      if (sliced === 'continue') return readJob(db, jobId);
    }
    await finish(db, jobId, options, nowIso);
    return readJob(db, jobId);
  } catch (error) {
    await retryOrFail(db, jobId, error, options, nowIso);
    return readJob(db, jobId);
  }
}

async function fetchSlice(db: Executor, job: JobRow, options: Parameters<typeof runSyncJob>[2], nowIso: string): Promise<'continue' | 'done'> {
  if (!job.connection_id) throw new RegistrarError('missing_connection', 'Job has no connection');
  const connection = await db.get<{
    id: string;
    provider: string;
    config_json: string;
    ciphertext: Uint8Array | null;
    nonce: Uint8Array | null;
    enabled: number;
  }>('SELECT id, provider, config_json, ciphertext, nonce, enabled FROM connections WHERE id=?', [job.connection_id]);
  if (!connection || connection.enabled !== 1) throw new RegistrarError('missing_connection', 'Connection is unavailable');
  const secrets = await options.decrypt(connection);
  const config = JSON.parse(connection.config_json) as Record<string, unknown>;
  const adapter = options.adapterFor
    ? options.adapterFor(connection.provider, config, secrets)
    : createAdapter(connection.provider, config, secrets, { fetchImpl: options.fetchImpl });
  await adapter.validate();
  let cursor = job.cursor ?? undefined;
  let pages = 0;
  const summary = readSummary(job);
  while (pages < options.maxPages) {
    const page = await adapter.listPage(cursor);
    pages += 1;
    for (const item of page.items) {
      try {
        const name = normalizeDomain(item.fqdn);
        await db.run('INSERT OR REPLACE INTO staging (job_id, fqdn, snapshot_json) VALUES (?, ?, ?)', [
          job.id,
          name.fqdn,
          JSON.stringify({ ...item, fqdn: name.fqdn })
        ]);
      } catch (error) {
        summary.invalid.push({ fqdn: item.fqdn, message: error instanceof Error ? error.message : 'invalid' });
        summary.blockMissing = true;
      }
    }
    summary.pages += 1;
    if (!page.nextCursor) {
      const counted = await db.get<{ n: number }>('SELECT count(*) AS n FROM staging WHERE job_id=?', [job.id]);
      summary.expected = counted?.n ?? 0;
      summary.phase = 'fetched';
      await db.run('UPDATE jobs SET cursor=?, summary_json=?, lease_until=? WHERE id=?', [
        '__done__',
        JSON.stringify(summary),
        new Date(options.now.getTime() + options.leaseMs).toISOString(),
        job.id
      ]);
      return 'done';
    }
    cursor = page.nextCursor;
  }
  await db.run('UPDATE jobs SET status=?, cursor=?, summary_json=?, lease_owner=NULL, lease_until=NULL, next_run_at=? WHERE id=?', [
    'queued',
    cursor,
    JSON.stringify(summary),
    nowIso,
    job.id
  ]);
  return 'continue';
}

async function finish(db: Executor, jobId: string, options: Parameters<typeof runSyncJob>[2], nowIso: string): Promise<void> {
  const job = await readJob(db, jobId);
  if (!job.connection_id) throw new RegistrarError('missing_connection', 'Job has no connection');
  const summary = readSummary(job);
  const staged = await db.all<{ fqdn: string; snapshot_json: string }>('SELECT fqdn, snapshot_json FROM staging WHERE job_id=?', [jobId]);
  if (staged.length !== summary.expected) throw new RegistrarError('staging_lost', 'Staged pages do not match the completed fetch');
  const snapshots = staged.map((row) => JSON.parse(row.snapshot_json) as Snapshot);
  const plan = planSync({
    connectionId: job.connection_id,
    now: nowIso,
    complete: !summary.blockMissing,
    snapshots,
    domains: await loadDomains(db),
    observations: await loadObservations(db),
    eventKeys: await loadEventKeys(db),
    newId: options.newId
  });
  await commitSync(db, plan, job.connection_id, nowIso, options.newId);
  const priceErrors = await writeQuotes(db, job.connection_id, snapshots.map((item) => item.fqdn), options, nowIso);
  const status = priceErrors > 0 || summary.invalid.length > 0 || plan.counts.errors > 0 ? 'partial' : 'succeeded';
  const finished = {
    ...summary,
    counts: plan.counts,
    priceErrors,
    missing: plan.missing.length
  };
  await db.batch([
    { sql: 'DELETE FROM staging WHERE job_id=?', params: [jobId] },
    {
      sql: `UPDATE jobs SET status=?, cursor=NULL, lease_owner=NULL, lease_until=NULL, finished_at=?, summary_json=?, error_code=NULL WHERE id=?`,
      params: [status, nowIso, JSON.stringify(finished), jobId]
    },
    {
      sql: `UPDATE connections SET last_success_at=?, next_sync_at=? WHERE id=?`,
      params: [nowIso, new Date(options.now.getTime() + 24 * 60 * 60 * 1000).toISOString(), job.connection_id]
    }
  ]);
}

async function writeQuotes(
  db: Executor,
  connectionId: string,
  fqdns: string[],
  options: Parameters<typeof runSyncJob>[2],
  nowIso: string
): Promise<number> {
  const connection = await db.get<{ id: string; provider: string; config_json: string; ciphertext: Uint8Array | null; nonce: Uint8Array | null }>(
    'SELECT id, provider, config_json, ciphertext, nonce FROM connections WHERE id=?',
    [connectionId]
  );
  if (!connection) return 0;
  const secrets = await options.decrypt({ ...connection, provider: connection.provider });
  const config = JSON.parse(connection.config_json) as Record<string, unknown>;
  const adapter = options.adapterFor
    ? options.adapterFor(connection.provider, config, secrets)
    : createAdapter(connection.provider, config, secrets, { fetchImpl: options.fetchImpl });
  if (!adapter.quoteRenewals) return 0;
  let errors = 0;
  try {
    const quotes = await adapter.quoteRenewals(fqdns);
    const statements = [];
    for (const entry of quotes) {
      if (!entry.quote) continue;
      let name;
      try {
        name = normalizeDomain(entry.fqdn);
      } catch {
        errors += 1;
        continue;
      }
      const domain = await db.get<{ id: string }>('SELECT id FROM domains WHERE fqdn=?', [name.fqdn]);
      if (!domain) continue;
      const price = {
        domainId: domain.id,
        connectionId,
        operation: 'renew' as const,
        kind: entry.quote.kind,
        amountMinor: entry.quote.minor,
        currency: entry.quote.currency,
        periodYears: entry.quote.years,
        observedAt: entry.quote.observedAt || nowIso,
        source: connection.provider
      };
      const latest = await latestRenewal(db, domain.id, connectionId);
      if (!shouldInsertPrice(latest, price)) continue;
      statements.push(insertPrice(options.newId(), price));
    }
    if (statements.length) await db.batch(statements);
  } catch (error) {
    if (error instanceof RegistrarError && isRetryable(error.code)) throw error;
    errors += 1;
  }
  return errors;
}

async function retryOrFail(db: Executor, jobId: string, error: unknown, options: Parameters<typeof runSyncJob>[2], nowIso: string): Promise<void> {
  const job = await readJob(db, jobId);
  const code = error instanceof RegistrarError ? error.code : 'sync_failed';
  const retryable = error instanceof RegistrarError && isRetryable(code);
  const attempts = job.attempts + 1;
  if (retryable && attempts < 5 && code !== 'staging_lost') {
    const delay = nextDelayMs(attempts, error instanceof RegistrarError ? error.retryAfterMs : undefined, options.rand ?? Math.random);
    const next = new Date(options.now.getTime() + delay).toISOString();
    await db.run(
      `UPDATE jobs SET status='queued', attempts=?, error_code=?, lease_owner=NULL, lease_until=NULL, next_run_at=? WHERE id=?`,
      [attempts, code, next, jobId]
    );
    return;
  }
  await db.batch([
    { sql: 'DELETE FROM staging WHERE job_id=?', params: [jobId] },
    {
      sql: `UPDATE jobs SET status='failed', attempts=?, error_code=?, lease_owner=NULL, lease_until=NULL, finished_at=?, summary_json=? WHERE id=?`,
      params: [attempts, code, nowIso, job.summary_json, jobId]
    }
  ]);
  if (job.connection_id) {
    const next = new Date(options.now.getTime() + 6 * 60 * 60 * 1000).toISOString();
    await db.run('UPDATE connections SET next_sync_at=? WHERE id=? AND (next_sync_at IS NULL OR next_sync_at<=?)', [
      next,
      job.connection_id,
      nowIso
    ]);
  }
}

function readSummary(job: JobRow): FetchSummary {
  if (!job.summary_json) return { phase: 'fetched', expected: 0, blockMissing: false, invalid: [], pages: 0 };
  const parsed = JSON.parse(job.summary_json) as Partial<FetchSummary>;
  return {
    phase: 'fetched',
    expected: parsed.expected ?? 0,
    blockMissing: parsed.blockMissing ?? false,
    invalid: parsed.invalid ?? [],
    pages: parsed.pages ?? 0
  };
}

async function readJob(db: Executor, jobId: string): Promise<JobRow> {
  const job = await db.get<JobRow>(
    'SELECT id, connection_id, type, status, cursor, attempts, summary_json, error_code FROM jobs WHERE id=?',
    [jobId]
  );
  if (!job) throw new Error('missing_job');
  return job;
}

export async function enqueueDueSyncs(db: Executor, nowIso: string, newId: () => string): Promise<number> {
  const rows = await db.all<{ id: string }>(
    `SELECT id FROM connections
     WHERE enabled=1 AND provider IN ('spaceship','dynadot','cloudflare','namecheap')
       AND next_sync_at IS NOT NULL AND next_sync_at<=?`,
    [nowIso]
  );
  for (const row of rows) await enqueueSync(db, row.id, nowIso, newId);
  return rows.length;
}
