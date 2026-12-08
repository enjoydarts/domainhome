import { database } from '#lib/server/env';
import { overview } from '#lib/server/queries';
import { readSettings } from '#lib/server/settings';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const db = database();
  const settings = await readSettings(db);
  return { locale: locals.locale, ...(await overview(db, settings, locals.locale)) };
};
