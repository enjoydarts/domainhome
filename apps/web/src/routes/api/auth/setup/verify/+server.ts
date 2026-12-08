import { tokenMatches } from '@domainhome/core';
import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import { json } from '@sveltejs/kit';
import { bindings, database } from '#lib/server/env';
import { mutationError } from '#lib/server/guard';
import { finishRegistration, freshRecoveryCodes, openSession } from '#lib/server/passkey';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies }) => {
  const denied = mutationError(request);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { token?: string; challenge?: string; response?: RegistrationResponseJSON } | null;
  const token = bindings().SETUP_TOKEN;
  if (!token || !body?.token || !body.challenge || !body.response) return json({ error: 'invalid_body' }, { status: 400 });
  if (!(await tokenMatches(body.token, token))) return json({ error: 'auth_failed' }, { status: 403 });
  const db = database();
  try {
    const adminId = await finishRegistration(db, 'setup', body.challenge, body.response);
    const recoveryCodes = await freshRecoveryCodes(db, adminId);
    await openSession(db, cookies, adminId);
    return json({ recoveryCodes });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'auth_failed';
    return json({ error: code }, { status: code === 'setup_used' ? 409 : 400 });
  }
};
