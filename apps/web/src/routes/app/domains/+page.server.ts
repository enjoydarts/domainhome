import { database } from '#lib/server/env';
import { filterDomains, loadDomainViews } from '#lib/server/queries';
import { readSettings } from '#lib/server/settings';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
  const db = database();
  const settings = await readSettings(db);
  const domains = await loadDomainViews(db, settings, locals.locale);
  const providers = [...new Set(domains.map((domain) => domain.provider).filter((value): value is string => Boolean(value)))];
  return { locale: locals.locale, providers, ...filterDomains(domains, url) };
};
