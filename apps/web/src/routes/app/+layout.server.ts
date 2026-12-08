import { database } from '#lib/server/env';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
  const unread = await database().get<{ n: number }>('SELECT count(*) AS n FROM notifications WHERE read_at IS NULL');
  return { locale: locals.locale, theme: locals.theme, unread: unread?.n ?? 0 };
};
