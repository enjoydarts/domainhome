import type { Executor } from './db.js';

export async function claimAdmin(db: Executor, id: string, now: string): Promise<boolean> {
  const result = await db.run(
    'INSERT INTO admins (id, created_at) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM admins)',
    [id, now]
  );
  return result.changes === 1;
}

export async function consumeChallenge(
  db: Executor,
  challenge: string,
  kind: string,
  now: string
): Promise<{ adminId: string | null } | null> {
  const result = await db.run(
    'UPDATE webauthn_challenges SET used_at=? WHERE challenge=? AND kind=? AND used_at IS NULL AND expires_at>?',
    [now, challenge, kind, now]
  );
  if (result.changes !== 1) return null;
  const row = await db.get<{ admin_id: string | null }>('SELECT admin_id FROM webauthn_challenges WHERE challenge=?', [challenge]);
  return { adminId: row?.admin_id ?? null };
}

export async function consumeRecoveryCode(db: Executor, adminId: string, codeHash: string, now: string): Promise<boolean> {
  const result = await db.run(
    'UPDATE recovery_codes SET used_at=? WHERE code_hash=? AND admin_id=? AND used_at IS NULL',
    [now, codeHash, adminId]
  );
  return result.changes === 1;
}

export async function createSession(db: Executor, tokenHash: string, adminId: string, expiresAt: string): Promise<void> {
  await db.run('INSERT INTO sessions (token_hash, admin_id, expires_at) VALUES (?, ?, ?)', [tokenHash, adminId, expiresAt]);
}

export async function adminForSession(db: Executor, tokenHash: string, now: string): Promise<string | null> {
  const row = await db.get<{ admin_id: string }>('SELECT admin_id FROM sessions WHERE token_hash=? AND expires_at>?', [tokenHash, now]);
  return row?.admin_id ?? null;
}

export async function deleteSession(db: Executor, tokenHash: string): Promise<void> {
  await db.run('DELETE FROM sessions WHERE token_hash=?', [tokenHash]);
}
