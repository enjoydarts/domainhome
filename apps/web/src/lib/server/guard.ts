import { AuthError, assertMutation } from '@domainhome/core';
import { json } from '@sveltejs/kit';
import { webauthn } from './env.js';

export function mutationError(request: Request): Response | null {
  try {
    const { origin } = webauthn();
    assertMutation(
      { origin: request.headers.get('origin'), requestHeader: request.headers.get('x-domainhome-request') },
      origin
    );
    return null;
  } catch (error) {
    if (error instanceof AuthError) return json({ error: error.code }, { status: 403 });
    if (error instanceof Error && error.message === 'missing_env') return json({ error: 'missing_env' }, { status: 500 });
    throw error;
  }
}

export function requireAdmin(adminId: string | null): Response | null {
  if (!adminId) return json({ error: 'session' }, { status: 401 });
  return null;
}

export const sessionCookie = {
  path: '/',
  httpOnly: true,
  secure: true,
  sameSite: 'lax' as const,
  maxAge: 60 * 60 * 24 * 14
};
