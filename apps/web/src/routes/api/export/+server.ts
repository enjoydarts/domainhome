import { toCsv } from '@domainhome/core';
import { error } from '@sveltejs/kit';
import { backupDocument } from '#lib/server/backup';
import { database } from '#lib/server/env';
import type { RequestHandler } from './$types';

const TABLES = ['settings', 'connections', 'domains', 'observations', 'prices', 'tags', 'domain_tags', 'events', 'notifications', 'jobs', 'fx_rates'] as const;

export const GET: RequestHandler = async ({ locals, url }) => {
  if (!locals.adminId) throw error(401, 'session');
  const db = database();
  if (url.searchParams.get('format') === 'csv') {
    const rows = await db.all<{ fqdn: string; lifecycle: string; notes: string; is_public: number; public_title: string | null; public_url: string | null }>(
      'SELECT fqdn, lifecycle, notes, is_public, public_title, public_url FROM domains ORDER BY fqdn'
    );
    const csv = toCsv(
      ['fqdn', 'lifecycle', 'notes', 'is_public', 'public_title', 'public_url'],
      rows.map((row) => [row.fqdn, row.lifecycle, row.notes, String(row.is_public), row.public_title ?? '', row.public_url ?? ''])
    );
    return new Response(csv, {
      headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="domainhome.csv"', 'cache-control': 'no-store' }
    });
  }
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const name of TABLES) tables[name] = await db.all<Record<string, unknown>>(`SELECT * FROM ${name}`);
  const document = backupDocument({ exportedAt: new Date().toISOString(), tables });
  return new Response(JSON.stringify(document, null, 2), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': 'attachment; filename="domainhome-backup.json"', 'cache-control': 'no-store' }
  });
};
