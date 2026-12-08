import { describe, expect, it } from 'vitest';
import { RegistrarError } from '../src/adapters.js';
import { commitSync, loadDomains, loadObservations } from '../src/db.js';
import { enqueueSync, runSyncJob } from '../src/jobs.js';
import { planSync, type DomainRecord, type ObservationRecord } from '../src/sync.js';
import { ids, memoryExecutor } from './helpers.js';

const now = '2026-12-08T00:00:00.000Z';

function domain(partial: Partial<DomainRecord> = {}): DomainRecord {
  return {
    id: 'd1',
    fqdn: 'example.com',
    unicodeName: null,
    suffix: 'com',
    activeConnectionId: 'old',
    notes: 'keep me',
    isPublic: 1,
    lifecycle: 'active',
    revision: 3,
    ...partial
  };
}

function observation(partial: Partial<ObservationRecord> = {}): ObservationRecord {
  return {
    domainId: 'd1',
    connectionId: 'old',
    providerId: null,
    registeredAt: null,
    expiresAt: '2027-01-01T00:00:00.000Z',
    expiryDateOnly: null,
    autoRenew: 0,
    locked: 1,
    providerStatus: 'active',
    nameserversJson: null,
    lastSeenAt: '2026-01-01T00:00:00.000Z',
    missingSince: null,
    ...partial
  };
}

describe('sync plan', () => {
  it('creates private domains and does not overwrite notes, publicity, or unknown fields', () => {
    const created = planSync({
      connectionId: 'new',
      now,
      complete: true,
      snapshots: [{ fqdn: 'Example.ORG.', autoRenew: true }],
      domains: [],
      observations: [],
      eventKeys: [],
      newId: ids
    });
    expect(created.inserts[0]).toMatchObject({ fqdn: 'example.org', notes: '', activeConnectionId: 'new' });
    expect(created.counts.added).toBe(1);

    const kept = planSync({
      connectionId: 'old',
      now,
      complete: true,
      snapshots: [{ fqdn: 'example.com', status: 'active' }],
      domains: [domain()],
      observations: [observation()],
      eventKeys: [],
      newId: ids
    });
    expect(kept.inserts).toHaveLength(0);
    expect(kept.observations[0]).toMatchObject({ autoRenew: 0, locked: 1, expiresAt: '2027-01-01T00:00:00.000Z' });
    expect(kept.counts.unchanged).toBe(1);
  });

  it('marks a transfer candidate without deleting the domain, and a second pass is idempotent', async () => {
    const db = memoryExecutor();
    await db.run(
      `INSERT INTO connections (id, provider, label, created_at) VALUES ('old', 'dynadot', 'Old', ?), ('new', 'cloudflare', 'New', ?)`,
      [now, now]
    );
    await db.run(
      `INSERT INTO domains (id, fqdn, suffix, active_connection_id, notes, is_public, lifecycle, revision, created_at, updated_at)
       VALUES ('d1', 'example.com', 'com', 'old', 'keep me', 1, 'active', 3, ?, ?)`,
      [now, now]
    );
    await db.run(
      `INSERT INTO observations (domain_id, connection_id, expires_at, auto_renew, locked, provider_status, last_seen_at)
       VALUES ('d1', 'old', '2027-01-01T00:00:00.000Z', 0, 1, 'active', ?)`,
      ['2026-01-01T00:00:00.000Z']
    );
    const first = planSync({
      connectionId: 'new',
      now,
      complete: true,
      snapshots: [{ fqdn: 'example.com', status: 'active', expiresAt: '2027-05-01T00:00:00.000Z' }],
      domains: [domain()],
      observations: [observation()],
      eventKeys: [],
      newId: ids
    });
    expect(first.counts.conflicts).toBe(1);
    await commitSync(db, first, 'new', now, ids);
    const missing = planSync({
      connectionId: 'old',
      now,
      complete: true,
      snapshots: [],
      domains: await loadDomains(db),
      observations: await loadObservations(db),
      eventKeys: [],
      newId: ids
    });
    expect(missing.counts.missing).toBe(1);
    expect(missing.events.some((event) => event.kind === 'transfer_candidate')).toBe(true);
    await commitSync(db, missing, 'old', now, ids);
    const stored = await loadDomains(db);
    expect(stored.find((item) => item.fqdn === 'example.com')).toMatchObject({ id: 'd1', notes: 'keep me', isPublic: 1 });
    const again = planSync({
      connectionId: 'old',
      now,
      complete: true,
      snapshots: [],
      domains: stored,
      observations: await loadObservations(db),
      eventKeys: missing.events.map((event) => event.key),
      newId: ids
    });
    expect(again.counts.missing).toBe(0);
    expect(again.events).toHaveLength(0);
  });

  it('does not drop existing domains when a later page fails', async () => {
    const db = memoryExecutor();
    await db.run(`INSERT INTO connections (id, provider, label, config_json, enabled, created_at) VALUES ('c1', 'spaceship', 'S', '{}', 1, ?)`, [now]);
    await db.run(
      `INSERT INTO domains (id, fqdn, notes, is_public, lifecycle, revision, created_at, updated_at) VALUES ('d1', 'keep.example', 'memo', 1, 'held', 0, ?, ?)`,
      [now, now]
    );
    await db.run(
      `INSERT INTO observations (domain_id, connection_id, provider_status, last_seen_at) VALUES ('d1', 'c1', 'active', ?)`,
      [now]
    );
    const jobId = await enqueueSync(db, 'c1', now, ids);
    let calls = 0;
    const finished = await runSyncJob(db, jobId, {
      now: new Date(now),
      owner: 'test',
      leaseMs: 60_000,
      maxPages: 5,
      newId: ids,
      decrypt: async () => ({}),
      rand: () => 0,
      adapterFor: () => ({
        async validate() {},
        async listPage() {
          calls += 1;
          if (calls === 1) return { items: [{ fqdn: 'new.example', status: 'active' }], nextCursor: '2' };
          throw new RegistrarError('rate_limited', 'Rate limited', 1000);
        }
      })
    });
    expect(finished.status).toBe('queued');
    const domains = await loadDomains(db);
    expect(domains.map((item) => item.fqdn)).toEqual(['keep.example']);
    const observation = await loadObservations(db);
    expect(observation[0].missingSince).toBeNull();
  });
});
