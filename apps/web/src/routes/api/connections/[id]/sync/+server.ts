import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { mutationError, requireAdmin } from '#lib/server/guard';
import { advanceSync } from '#lib/server/sync';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals, params }) => {
  const denied = mutationError(request) ?? requireAdmin(locals.adminId);
  if (denied) return denied;
  try {
    const job = await advanceSync(database(), params.id);
    return json({ id: job.id, status: job.status, error: job.error_code });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'error';
    return json({ error: code }, { status: code === 'import_only' || code === 'missing_connection' ? 400 : 500 });
  }
};
