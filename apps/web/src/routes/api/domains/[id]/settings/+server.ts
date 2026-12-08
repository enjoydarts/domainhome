import { decimalToMinor, insertPrice, latestRenewal, shouldInsertPrice } from '@domainhome/core';
import { json } from '@sveltejs/kit';
import { parseDomainSettings } from '#lib/server/domain-input';
import { database } from '#lib/server/env';
import { mutationError, requireAdmin } from '#lib/server/guard';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals, params }) => {
  const denied = mutationError(request) ?? requireAdmin(locals.adminId);
  if (denied) return denied;
  const parsed = parseDomainSettings(await request.json().catch(() => null));
  if (!parsed.ok) return json({ error: parsed.error }, { status: 400 });
  const db = database();
  const current = await db.get<{ revision: number; is_public: number; active_connection_id: string | null }>(
    'SELECT revision, is_public, active_connection_id FROM domains WHERE id=?',
    [params.id]
  );
  if (!current) return json({ error: 'not_found' }, { status: 404 });
  if (current.revision !== parsed.value.revision) return json({ error: 'stale' }, { status: 409 });
  if (parsed.value.isPublic && current.is_public !== 1 && !parsed.value.confirmPublic) return json({ error: 'confirm_public' }, { status: 400 });
  const now = new Date().toISOString();
  const value = parsed.value;
  const updated = await db.run(
    `UPDATE domains SET lifecycle=?, notes=?, is_public=?, public_title=?, public_description=?, public_url=?, public_order=?, revision=revision+1, updated_at=?
     WHERE id=? AND revision=?`,
    [
      value.lifecycle,
      value.notes,
      value.isPublic ? 1 : 0,
      value.publicTitle || null,
      value.publicDescription || null,
      value.publicUrl,
      value.publicOrder,
      now,
      params.id,
      value.revision
    ]
  );
  if (updated.changes !== 1) return json({ error: 'stale' }, { status: 409 });
  await db.run('DELETE FROM domain_tags WHERE domain_id=?', [params.id]);
  for (const name of value.tags) {
    const existing = await db.get<{ id: string }>('SELECT id FROM tags WHERE name=?', [name]);
    const tagId = existing?.id ?? crypto.randomUUID();
    if (!existing) await db.run('INSERT INTO tags (id, name) VALUES (?, ?)', [tagId, name]);
    await db.run('INSERT OR IGNORE INTO domain_tags (domain_id, tag_id) VALUES (?, ?)', [params.id, tagId]);
  }
  if (value.renewal && value.renewal.amount.trim()) {
    const currency = value.renewal.currency.trim().toUpperCase();
    const minor = decimalToMinor(value.renewal.amount.trim(), currency);
    if (minor == null) return json({ error: 'invalid_price', saved: true }, { status: 400 });
    const price = {
      domainId: params.id,
      connectionId: current.active_connection_id,
      operation: 'renew' as const,
      kind: 'manual' as const,
      amountMinor: minor,
      currency,
      periodYears: value.renewal.years,
      observedAt: now,
      source: 'manual'
    };
    const latest = await latestRenewal(db, params.id, current.active_connection_id);
    if (shouldInsertPrice(latest, price)) {
      const statement = insertPrice(crypto.randomUUID(), price);
      await db.run(statement.sql, statement.params);
    }
  }
  return json({ ok: true });
};
