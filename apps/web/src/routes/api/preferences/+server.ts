import { json } from '@sveltejs/kit';
import { mutationError } from '#lib/server/guard';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies }) => {
  const denied = mutationError(request);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { locale?: string; theme?: string } | null;
  if (body?.locale === 'ja' || body?.locale === 'en') {
    cookies.set('dh_locale', body.locale, { path: '/', sameSite: 'lax', secure: true, maxAge: 60 * 60 * 24 * 365 });
  }
  if (body?.theme === 'light' || body?.theme === 'dark' || body?.theme === 'system') {
    cookies.set('dh_theme', body.theme, { path: '/', sameSite: 'lax', secure: true, maxAge: 60 * 60 * 24 * 365 });
  }
  return json({ ok: true });
};
