import { database } from '#lib/server/env';
import { connectionCards } from '#lib/server/queries';
import { readSettings } from '#lib/server/settings';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const db = database();
  const settings = await readSettings(db);
  return { locale: locals.locale, connections: await connectionCards(db, locals.locale, settings.time_zone), egress: Boolean(false) };
};
