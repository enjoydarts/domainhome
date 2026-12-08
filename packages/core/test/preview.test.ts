import { describe, expect, it } from 'vitest';
import { applyImportPreview, storeImportPreview } from '../src/preview.js';
import type { ImportPayload } from '../src/import-plan.js';
import { memoryExecutor } from './helpers.js';

const now = '2026-12-08T12:00:00.000Z';
let n = 0;
const newId = () => `preview-${++n}`;

function payload(fqdns: string[], complete: boolean): ImportPayload {
  return {
    format: 'generic',
    complete,
    rows: fqdns.map((fqdn, index) => ({ line: index + 2, fqdn, expiryDateOnly: '2027-02-23', status: 'active' }))
  };
}

async function connection(db: ReturnType<typeof memoryExecutor>) {
  await db.run(
    `INSERT INTO connections (id, provider, label, config_json, enabled, created_at) VALUES ('c1', 'onamae', 'Onamae', '{}', 1, ?)`,
    [now]
  );
}

describe('import preview', () => {
  it('keeps a partial file from marking other domains missing', async () => {
    const db = memoryExecutor();
    await connection(db);
    await db.run(
      `INSERT INTO domains (id, fqdn, lifecycle, notes, is_public, created_at, updated_at, active_connection_id)
       VALUES ('d-keep', 'example.net', 'held', 'keep me', 1, ?, ?, 'c1')`,
      [now, now]
    );
    await db.run(
      `INSERT INTO observations (domain_id, connection_id, last_seen_at) VALUES ('d-keep', 'c1', ?)`,
      [now]
    );
    const stored = await storeImportPreview(db, {
      id: 'p1',
      connectionId: 'c1',
      payload: payload(['example.jp'], false),
      now,
      ttlMs: 30 * 60 * 1000,
      newId
    });
    expect(stored.lines.some((line) => line.action === 'missing')).toBe(false);
    const applied = await applyImportPreview(db, { previewId: 'p1', now, newId });
    expect(applied.status).toBe('applied');
    const kept = await db.get<{ notes: string; is_public: number; missing_since: string | null }>(
      `SELECT d.notes, d.is_public, o.missing_since FROM domains d JOIN observations o ON o.domain_id=d.id WHERE d.fqdn='example.net'`
    );
    expect(kept).toMatchObject({ notes: 'keep me', is_public: 1, missing_since: null });
    const added = await db.get<{ is_public: number; lifecycle: string }>(
      `SELECT is_public, lifecycle FROM domains WHERE fqdn='example.jp'`
    );
    expect(added).toEqual({ is_public: 0, lifecycle: 'held' });
  });

  it('marks missing only for an explicit complete list, then ignores a second apply and an expired preview', async () => {
    const db = memoryExecutor();
    await connection(db);
    await db.run(
      `INSERT INTO domains (id, fqdn, lifecycle, notes, is_public, created_at, updated_at, active_connection_id)
       VALUES ('d-old', 'example.net', 'held', '', 0, ?, ?, 'c1')`,
      [now, now]
    );
    await db.run(`INSERT INTO observations (domain_id, connection_id, last_seen_at) VALUES ('d-old', 'c1', ?)`, [now]);
    await storeImportPreview(db, {
      id: 'full',
      connectionId: 'c1',
      payload: payload(['example.jp'], true),
      now,
      ttlMs: 30 * 60 * 1000,
      newId
    });
    expect((await applyImportPreview(db, { previewId: 'full', now, newId })).status).toBe('applied');
    const missing = await db.get<{ missing_since: string | null }>(
      `SELECT missing_since FROM observations WHERE domain_id='d-old'`
    );
    expect(missing?.missing_since).toBe(now);
    expect((await applyImportPreview(db, { previewId: 'full', now, newId })).status).toBe('already_applied');
    const count = await db.get<{ n: number }>(`SELECT count(*) AS n FROM domains`);
    expect(count?.n).toBe(2);

    await storeImportPreview(db, {
      id: 'old',
      connectionId: 'c1',
      payload: payload(['example.org'], false),
      now: '2026-12-08T10:00:00.000Z',
      ttlMs: 1000,
      newId
    });
    expect((await applyImportPreview(db, { previewId: 'old', now, newId })).status).toBe('expired');
    expect(await db.get(`SELECT id FROM domains WHERE fqdn='example.org'`)).toBeNull();
  });
});
