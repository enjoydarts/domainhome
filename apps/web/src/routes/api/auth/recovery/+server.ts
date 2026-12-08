import { consumeRecoveryCode, sha256Hex } from '@domainhome/core';
import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { mutationError } from '#lib/server/guard';
import { openSession, soleAdmin } from '#lib/server/passkey';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies }) => {
  const denied = mutationError(request);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { code?: string } | null;
  if (!body?.code) return json({ error: 'invalid_body' }, { status: 400 });
  const db = database();
  const adminId = await soleAdmin(db);
  if (!adminId) return json({ error: 'setup_required' }, { status: 400 });
  const ok = await consumeRecoveryCode(db, adminId, await sha256Hex(body.code.trim()), new Date().toISOString());
  if (!ok) return json({ error: 'recovery_used' }, { status: 403 });
  await openSession(db, cookies, adminId);
  return json({ ok: true });
};
