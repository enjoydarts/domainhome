import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { mutationError, requireAdmin } from '#lib/server/guard';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
  const denied = mutationError(request) ?? requireAdmin(locals.adminId);
  if (denied) return denied;
  await database().run(`UPDATE notifications SET read_at=? WHERE read_at IS NULL`, [new Date().toISOString()]);
  return json({ ok: true });
};
