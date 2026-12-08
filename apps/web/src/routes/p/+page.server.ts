import { error } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { publicDomains, showcaseOpen } from '#lib/server/public-read';
import { readSettings } from '#lib/server/settings';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ setHeaders, url }) => {
  const settings = await readSettings(database());
  if (!showcaseOpen(settings.showcase_enabled)) throw error(404, 'not_found');
  const index = settings.showcase_index === '1';
  setHeaders({
    'cache-control': 'no-store',
    'x-robots-tag': index ? 'index, follow' : 'noindex, nofollow'
  });
  const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
  const view = url.searchParams.get('view') === 'list' ? 'list' : 'card';
  const domains = (await publicDomains(database(), settings.showcase_for_sale === '1')).filter((domain) => {
    if (!q) return true;
    return `${domain.fqdn} ${domain.unicodeName ?? ''} ${domain.title ?? ''} ${domain.description ?? ''}`.toLowerCase().includes(q);
  });
  return {
    name: settings.showcase_name,
    bio: settings.showcase_bio,
    index,
    domains,
    q,
    view
  };
};
