import { describe, expect, it } from 'vitest';
import { claimAdmin, consumeChallenge, consumeRecoveryCode, createSession, adminForSession, deleteSession } from '../src/account.js';
import { sha256Hex } from '../src/auth.js';
import { ids, memoryExecutor } from './helpers.js';

const now = '2026-12-08T12:00:00.000Z';

describe('account', () => {
  it('claims a single admin and rejects a second claim', async () => {
    const db = memoryExecutor();
    expect(await claimAdmin(db, 'admin-1', now)).toBe(true);
    expect(await claimAdmin(db, 'admin-2', now)).toBe(false);
    const admins = await db.all<{ id: string }>('SELECT id FROM admins');
    expect(admins.map((row) => row.id)).toEqual(['admin-1']);
  });

  it('uses a challenge and a recovery code once', async () => {
    const db = memoryExecutor();
    await claimAdmin(db, 'admin-1', now);
    await db.run(
      `INSERT INTO webauthn_challenges (challenge, admin_id, kind, expires_at) VALUES ('chal', 'admin-1', 'login', '2026-12-08T12:05:00.000Z')`
    );
    expect(await consumeChallenge(db, 'chal', 'login', now)).toEqual({ adminId: 'admin-1' });
    expect(await consumeChallenge(db, 'chal', 'login', now)).toBeNull();
    const hash = await sha256Hex('recovery-code');
    await db.run('INSERT INTO recovery_codes (code_hash, admin_id) VALUES (?, ?)', [hash, 'admin-1']);
    expect(await consumeRecoveryCode(db, 'admin-1', hash, now)).toBe(true);
    expect(await consumeRecoveryCode(db, 'admin-1', hash, now)).toBe(false);
  });

  it('rejects an expired challenge and an expired session', async () => {
    const db = memoryExecutor();
    await claimAdmin(db, 'admin-1', now);
    await db.run(
      `INSERT INTO webauthn_challenges (challenge, admin_id, kind, expires_at) VALUES ('old', 'admin-1', 'login', '2026-12-08T11:00:00.000Z')`
    );
    expect(await consumeChallenge(db, 'old', 'login', now)).toBeNull();
    const token = await sha256Hex('session-token');
    await createSession(db, token, 'admin-1', '2026-12-08T11:00:00.000Z');
    expect(await adminForSession(db, token, now)).toBeNull();
    await createSession(db, await sha256Hex('live'), 'admin-1', '2026-12-22T12:00:00.000Z');
    expect(await adminForSession(db, await sha256Hex('live'), now)).toBe('admin-1');
    await deleteSession(db, await sha256Hex('live'));
    expect(await adminForSession(db, await sha256Hex('live'), now)).toBeNull();
    expect(ids()).toMatch(/^id-/);
  });
});
