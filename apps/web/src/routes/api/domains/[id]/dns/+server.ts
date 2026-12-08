import { checkDns } from '@domainhome/core';
import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { mutationError, requireAdmin } from '#lib/server/guard';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals, params }) => {
  const denied = mutationError(request) ?? requireAdmin(locals.adminId);
  if (denied) return denied;
  const domain = await dbFqdn(params.id);
  if (!domain) return json({ error: 'not_found' }, { status: 404 });
  try {
    return json({ results: await checkDns(domain) });
  } catch {
    return json({ error: 'dns_failed' }, { status: 502 });
  }
};

async function dbFqdn(id: string): Promise<string | null> {
  const row = await database().get<{ fqdn: string }>('SELECT fqdn FROM domains WHERE id=?', [id]);
  return row?.fqdn ?? null;
}
