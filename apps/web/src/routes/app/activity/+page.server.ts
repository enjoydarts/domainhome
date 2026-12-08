import { database } from '#lib/server/env';
import { activityFeed } from '#lib/server/queries';
import { readSettings } from '#lib/server/settings';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const settings = await readSettings(database());
  return { locale: locals.locale, ...(await activityFeed(database(), locals.locale, settings.time_zone)) };
};
