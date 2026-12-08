import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { mutationError } from '#lib/server/guard';
import { issueLogin } from '#lib/server/passkey';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
  const denied = mutationError(request);
  if (denied) return denied;
  try {
    return json({ options: await issueLogin(database()) });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'auth_failed';
    return json({ error: code }, { status: 400 });
  }
};
