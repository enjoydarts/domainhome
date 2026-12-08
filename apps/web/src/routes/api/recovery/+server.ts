import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { mutationError, requireAdmin } from '#lib/server/guard';
import { freshRecoveryCodes } from '#lib/server/passkey';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
  const denied = mutationError(request) ?? requireAdmin(locals.adminId);
  if (denied) return denied;
  const codes = await freshRecoveryCodes(database(), locals.adminId as string);
  return json({ recoveryCodes: codes });
};
