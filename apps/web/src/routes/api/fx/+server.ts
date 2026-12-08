import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { mutationError, requireAdmin } from '#lib/server/guard';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
  const denied = mutationError(request) ?? requireAdmin(locals.adminId);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as {
    base?: string;
    quote?: string;
    numerator?: number;
    denominator?: number;
  } | null;
  const base = (body?.base ?? '').trim().toUpperCase();
  const quote = (body?.quote ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(base) || !/^[A-Z]{3}$/.test(quote)) return json({ error: 'invalid_body' }, { status: 400 });
  if (!Number.isInteger(body?.numerator) || !Number.isInteger(body?.denominator) || !body?.denominator) return json({ error: 'invalid_body' }, { status: 400 });
  await database().run(
    `INSERT INTO fx_rates (id, base_currency, quote_currency, rate_numerator, rate_denominator, observed_at, source)
     VALUES (?, ?, ?, ?, ?, ?, 'manual')`,
    [crypto.randomUUID(), base, quote, body.numerator, body.denominator, new Date().toISOString()]
  );
  return json({ ok: true });
};
