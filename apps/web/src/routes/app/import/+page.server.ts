import { database } from '#lib/server/env';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const connections = await database().all<{ id: string; label: string; provider: string }>(
    'SELECT id, label, provider FROM connections ORDER BY created_at'
  );
  return { locale: locals.locale, connections };
};
