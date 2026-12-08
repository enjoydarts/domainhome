import { tokenMatches } from '@domainhome/core';
import { json } from '@sveltejs/kit';
import { bindings, database } from '#lib/server/env';
import { mutationError } from '#lib/server/guard';
import { credentialCount, issueRegistration, soleAdmin } from '#lib/server/passkey';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
  const denied = mutationError(request);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { token?: string } | null;
  const token = bindings().SETUP_TOKEN;
  if (!token) return json({ error: 'missing_env' }, { status: 500 });
  if (!body?.token || !(await tokenMatches(body.token, token))) return json({ error: 'auth_failed' }, { status: 403 });
  const db = database();
  const adminId = await soleAdmin(db);
  if (adminId && (await credentialCount(db, adminId)) > 0) return json({ error: 'setup_used' }, { status: 409 });
  const options = await issueRegistration(db, 'setup', adminId);
  return json({ options });
};
