import { redirect } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { credentialCount, soleAdmin } from '#lib/server/passkey';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  if (locals.adminId) throw redirect(303, '/app');
  const db = database();
  const adminId = await soleAdmin(db);
  if (!adminId || (await credentialCount(db, adminId)) === 0) throw redirect(303, '/setup');
  return { locale: locals.locale };
};
