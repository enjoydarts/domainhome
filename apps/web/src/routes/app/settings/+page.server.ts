import { database } from '#lib/server/env';
import { readSettings } from '#lib/server/settings';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => ({ locale: locals.locale, settings: await readSettings(database()) });
