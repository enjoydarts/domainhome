import {
  claimAdmin,
  consumeChallenge,
  createSession,
  newRecoveryCodes,
  newSessionToken,
  sha256Hex,
  type Executor
} from '@domainhome/core';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse
} from '@simplewebauthn/server';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { Cookies } from '@sveltejs/kit';
import { webauthn } from './env.js';
import { sessionCookie } from './guard.js';

const CHALLENGE_MS = 5 * 60 * 1000;

export async function soleAdmin(db: Executor): Promise<string | null> {
  const row = await db.get<{ id: string }>('SELECT id FROM admins LIMIT 1');
  return row?.id ?? null;
}

export async function credentialCount(db: Executor, adminId: string): Promise<number> {
  const row = await db.get<{ n: number }>('SELECT count(*) AS n FROM credentials WHERE admin_id=?', [adminId]);
  return row?.n ?? 0;
}

async function storedCredentials(db: Executor, adminId: string) {
  const rows = await db.all<{ id: string; transports: string | null }>('SELECT id, transports FROM credentials WHERE admin_id=?', [adminId]);
  return rows.map((row) => ({
    id: row.id,
    transports: row.transports ? (JSON.parse(row.transports) as string[]) : undefined
  }));
}

export async function issueRegistration(db: Executor, kind: 'setup' | 'passkey', adminId: string | null) {
  const { rpId } = webauthn();
  const exclude = adminId ? await storedCredentials(db, adminId) : [];
  const options = await generateRegistrationOptions({
    rpName: 'DomainHome',
    rpID: rpId,
    userName: 'admin',
    userID: new TextEncoder().encode('domainhome-admin'),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
    attestationType: 'none',
    excludeCredentials: exclude
  });
  await db.run('INSERT INTO webauthn_challenges (challenge, admin_id, kind, expires_at) VALUES (?, ?, ?, ?)', [
    options.challenge,
    adminId,
    kind,
    new Date(Date.now() + CHALLENGE_MS).toISOString()
  ]);
  return options;
}

export async function finishRegistration(db: Executor, kind: 'setup' | 'passkey', challenge: string, response: RegistrationResponseJSON) {
  const now = new Date().toISOString();
  const consumed = await consumeChallenge(db, challenge, kind, now);
  if (!consumed) throw new Error('challenge');
  const { rpId, origin } = webauthn();
  const verified = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: rpId,
    requireUserVerification: true
  });
  if (!verified.verified) throw new Error('auth_failed');
  let adminId = consumed.adminId ?? (await soleAdmin(db));
  if (!adminId) {
    adminId = crypto.randomUUID();
    const claimed = await claimAdmin(db, adminId, now);
    if (!claimed) adminId = await soleAdmin(db);
  }
  if (!adminId) throw new Error('setup_used');
  if (kind === 'setup' && (await credentialCount(db, adminId)) > 0) throw new Error('setup_used');
  const credential = verified.registrationInfo.credential;
  await db.run('INSERT INTO credentials (id, admin_id, public_key, counter, transports, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
    credential.id,
    adminId,
    credential.publicKey,
    credential.counter,
    JSON.stringify(credential.transports ?? []),
    now
  ]);
  return adminId;
}

export async function issueLogin(db: Executor) {
  const adminId = await soleAdmin(db);
  if (!adminId || (await credentialCount(db, adminId)) === 0) throw new Error('setup_required');
  const { rpId } = webauthn();
  const options = await generateAuthenticationOptions({
    rpID: rpId,
    userVerification: 'required',
    allowCredentials: await storedCredentials(db, adminId)
  });
  await db.run('INSERT INTO webauthn_challenges (challenge, admin_id, kind, expires_at) VALUES (?, ?, ?, ?)', [
    options.challenge,
    adminId,
    'login',
    new Date(Date.now() + CHALLENGE_MS).toISOString()
  ]);
  return options;
}

export async function finishLogin(db: Executor, challenge: string, response: AuthenticationResponseJSON) {
  const now = new Date().toISOString();
  const consumed = await consumeChallenge(db, challenge, 'login', now);
  if (!consumed?.adminId) throw new Error('challenge');
  const row = await db.get<{ id: string; public_key: ArrayBuffer; counter: number; transports: string | null }>(
    'SELECT id, public_key, counter, transports FROM credentials WHERE id=? AND admin_id=?',
    [response.id, consumed.adminId]
  );
  if (!row) throw new Error('auth_failed');
  const { rpId, origin } = webauthn();
  const verified = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: rpId,
    requireUserVerification: true,
    credential: {
      id: row.id,
      publicKey: row.public_key instanceof Uint8Array ? row.public_key : new Uint8Array(row.public_key),
      counter: row.counter,
      transports: row.transports ? (JSON.parse(row.transports) as string[]) : undefined
    }
  });
  if (!verified.verified) throw new Error('auth_failed');
  await db.run('UPDATE credentials SET counter=? WHERE id=?', [verified.authenticationInfo.newCounter, row.id]);
  return consumed.adminId;
}

export async function openSession(db: Executor, cookies: Cookies, adminId: string): Promise<void> {
  const token = newSessionToken();
  const expires = new Date(Date.now() + sessionCookie.maxAge * 1000).toISOString();
  await createSession(db, await sha256Hex(token), adminId, expires);
  cookies.set('dh_session', token, sessionCookie);
}

export async function freshRecoveryCodes(db: Executor, adminId: string): Promise<string[]> {
  await db.run('DELETE FROM recovery_codes WHERE admin_id=? AND used_at IS NULL', [adminId]);
  const codes = newRecoveryCodes(8);
  await db.batch(
    await Promise.all(
      codes.map(async (code) => ({
        sql: 'INSERT INTO recovery_codes (code_hash, admin_id) VALUES (?, ?)',
        params: [await sha256Hex(code), adminId]
      }))
    )
  );
  return codes;
}
