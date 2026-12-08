import { applyImportPreview } from '@domainhome/core';
import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { mutationError, requireAdmin } from '#lib/server/guard';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
  const denied = mutationError(request) ?? requireAdmin(locals.adminId);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { previewId?: string } | null;
  if (!body?.previewId) return json({ error: 'invalid_body' }, { status: 400 });
  try {
    const result = await applyImportPreview(database(), {
      previewId: body.previewId,
      now: new Date().toISOString(),
      newId: () => crypto.randomUUID()
    });
    const status = result.status === 'applied' || result.status === 'already_applied' ? 200 : 409;
    return json(result, { status });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'error';
    return json({ error: code }, { status: code === 'batch_too_large' ? 400 : 500 });
  }
};
