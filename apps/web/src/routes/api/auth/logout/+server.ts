import { deleteSession, sha256Hex } from '@domainhome/core';
import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { mutationError, sessionCookie } from '#lib/server/guard';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies }) => {
  const denied = mutationError(request);
  if (denied) return denied;
  const token = cookies.get('dh_session');
  if (token) await deleteSession(database(), await sha256Hex(token));
  cookies.delete('dh_session', { path: sessionCookie.path });
  return json({ ok: true });
};
