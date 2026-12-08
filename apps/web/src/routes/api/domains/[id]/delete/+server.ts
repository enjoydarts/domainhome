import { json } from '@sveltejs/kit';
import { deletionConfirmed } from '#lib/server/domain-input';
import { database } from '#lib/server/env';
import { mutationError, requireAdmin } from '#lib/server/guard';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals, params }) => {
  const denied = mutationError(request) ?? requireAdmin(locals.adminId);
  if (denied) return denied;
  const db = database();
  const domain = await db.get<{ fqdn: string }>('SELECT fqdn FROM domains WHERE id=?', [params.id]);
  if (!domain) return json({ error: 'not_found' }, { status: 404 });
  if (!deletionConfirmed(await request.json().catch(() => null), domain.fqdn)) return json({ error: 'invalid_body' }, { status: 400 });
  await db.batch([
    { sql: 'DELETE FROM domain_tags WHERE domain_id=?', params: [params.id] },
    { sql: 'DELETE FROM observations WHERE domain_id=?', params: [params.id] },
    { sql: 'DELETE FROM prices WHERE domain_id=?', params: [params.id] },
    { sql: 'DELETE FROM events WHERE domain_id=?', params: [params.id] },
    { sql: 'DELETE FROM notifications WHERE domain_id=?', params: [params.id] },
    { sql: 'DELETE FROM domains WHERE id=?', params: [params.id] }
  ]);
  return json({ ok: true });
};
