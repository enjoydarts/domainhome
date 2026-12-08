import { database } from '#lib/server/env';
import { readSettings } from '#lib/server/settings';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const settings = await readSettings(database());
  const count = await database().get<{ n: number }>('SELECT count(*) AS n FROM domains WHERE is_public=1');
  return { locale: locals.locale, settings, publicCount: count?.n ?? 0 };
};
