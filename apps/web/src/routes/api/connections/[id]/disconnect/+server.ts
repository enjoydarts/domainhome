import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { mutationError, requireAdmin } from '#lib/server/guard';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals, params }) => {
  const denied = mutationError(request) ?? requireAdmin(locals.adminId);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { confirm?: boolean } | null;
  if (body?.confirm !== true) return json({ error: 'invalid_body' }, { status: 400 });
  const now = new Date().toISOString();
  const db = database();
  const existing = await db.get('SELECT id FROM connections WHERE id=?', [params.id]);
  if (!existing) return json({ error: 'not_found' }, { status: 404 });
  await db.batch([
    { sql: 'UPDATE connections SET enabled=0, ciphertext=NULL, nonce=NULL, key_version=NULL WHERE id=?', params: [params.id] },
    {
      sql: `UPDATE jobs SET status='failed', error_code='disconnected', finished_at=? WHERE connection_id=? AND status IN ('queued','running')`,
      params: [now, params.id]
    }
  ]);
  return json({ ok: true });
};
