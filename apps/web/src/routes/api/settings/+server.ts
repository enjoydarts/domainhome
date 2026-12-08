import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { mutationError, requireAdmin } from '#lib/server/guard';
import { validTimeZone, writeSettings, type Settings } from '#lib/server/settings';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals, cookies }) => {
  const denied = mutationError(request) ?? requireAdmin(locals.adminId);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as Partial<Settings> | null;
  if (!body) return json({ error: 'invalid_body' }, { status: 400 });
  const patch: Partial<Settings> = {};
  if (body.locale === 'ja' || body.locale === 'en') patch.locale = body.locale;
  if (body.theme === 'light' || body.theme === 'dark' || body.theme === 'system') patch.theme = body.theme;
  if (typeof body.time_zone === 'string' && validTimeZone(body.time_zone)) patch.time_zone = body.time_zone;
  if (typeof body.base_currency === 'string' && /^[A-Za-z]{3}$/.test(body.base_currency)) patch.base_currency = body.base_currency.toUpperCase();
  if (typeof body.thresholds === 'string' && /^[0-9,\s]+$/.test(body.thresholds)) patch.thresholds = body.thresholds;
  for (const key of ['showcase_enabled', 'showcase_index', 'showcase_for_sale'] as const) {
    if (body[key] === '0' || body[key] === '1') patch[key] = body[key];
  }
  if (typeof body.showcase_name === 'string') patch.showcase_name = body.showcase_name.slice(0, 80);
  if (typeof body.showcase_bio === 'string') patch.showcase_bio = body.showcase_bio.slice(0, 1000);
  await writeSettings(database(), patch);
  if (patch.locale) cookies.set('dh_locale', patch.locale, { path: '/', sameSite: 'lax', secure: true, maxAge: 60 * 60 * 24 * 365 });
  if (patch.theme) cookies.set('dh_theme', patch.theme, { path: '/', sameSite: 'lax', secure: true, maxAge: 60 * 60 * 24 * 365 });
  return json({ ok: true });
};
