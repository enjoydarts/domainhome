import { database } from '#lib/server/env';
import { readSettings } from '#lib/server/settings';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
  const settings = await readSettings(database());
  const body = settings.showcase_enabled === '1' && settings.showcase_index === '1' ? 'User-agent: *\nAllow: /p\nDisallow: /\n' : 'User-agent: *\nDisallow: /\n';
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
};
