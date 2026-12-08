import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { requireAdmin } from '#lib/server/guard';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params }) => {
  const denied = requireAdmin(locals.adminId);
  if (denied) return denied;
  const job = await database().get<{ id: string; status: string; error_code: string | null; summary_json: string | null }>(
    'SELECT id, status, error_code, summary_json FROM jobs WHERE id=?',
    [params.id]
  );
  if (!job) return json({ error: 'not_found' }, { status: 404 });
  return json({ id: job.id, status: job.status, error: job.error_code, summary: job.summary_json ? JSON.parse(job.summary_json) : null });
};
