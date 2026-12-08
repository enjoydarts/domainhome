import { error } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { domainDetail } from '#lib/server/queries';
import { readSettings } from '#lib/server/settings';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
  const db = database();
  const detail = await domainDetail(db, params.id, await readSettings(db), locals.locale);
  if (!detail) throw error(404, 'not_found');
  return { locale: locals.locale, ...detail };
};
