import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { mutationError, requireAdmin } from '#lib/server/guard';
import { finishRegistration } from '#lib/server/passkey';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
  const denied = mutationError(request) ?? requireAdmin(locals.adminId);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { challenge?: string; response?: RegistrationResponseJSON } | null;
  if (!body?.challenge || !body.response) return json({ error: 'invalid_body' }, { status: 400 });
  try {
    await finishRegistration(database(), 'passkey', body.challenge, body.response);
    return json({ ok: true });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'auth_failed';
    return json({ error: code }, { status: 400 });
  }
};
