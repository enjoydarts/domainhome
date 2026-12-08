import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { mutationError } from '#lib/server/guard';
import { finishLogin, openSession } from '#lib/server/passkey';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies }) => {
  const denied = mutationError(request);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { challenge?: string; response?: AuthenticationResponseJSON } | null;
  if (!body?.challenge || !body.response) return json({ error: 'invalid_body' }, { status: 400 });
  try {
    const adminId = await finishLogin(database(), body.challenge, body.response);
    await openSession(database(), cookies, adminId);
    return json({ ok: true });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'auth_failed';
    return json({ error: code }, { status: 400 });
  }
};
