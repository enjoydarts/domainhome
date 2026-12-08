import { CSV_MAX_BYTES, decodeCsvBytes, parseCsv, parseDomainText, storeImportPreview } from '@domainhome/core';
import { json } from '@sveltejs/kit';
import { database } from '#lib/server/env';
import { mutationError, requireAdmin } from '#lib/server/guard';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
  const denied = mutationError(request) ?? requireAdmin(locals.adminId);
  if (denied) return denied;
  const length = Number(request.headers.get('content-length') ?? '0');
  if (length > CSV_MAX_BYTES + 1024 * 1024) return json({ error: 'file_too_large' }, { status: 413 });
  const form = await request.formData();
  const connectionId = String(form.get('connectionId') ?? '');
  const mode = form.get('mode') === 'text' ? 'text' : 'csv';
  const complete = form.get('complete') === '1';
  const requested = form.get('encoding');
  const encoding: 'auto' | 'utf-8' | 'cp932' = requested === 'utf-8' || requested === 'cp932' ? requested : 'auto';
  const file = form.get('file');
  const pasted = String(form.get('text') ?? '');
  let table;
  let detected = 'utf-8';
  try {
    if (mode === 'text') {
      table = parseDomainText(pasted);
    } else if (file instanceof File) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const decoded = decodeCsvBytes(bytes, encoding);
      detected = decoded.encoding;
      table = parseCsv(decoded.text);
    } else if (pasted) {
      table = parseCsv(pasted);
    } else {
      return json({ error: 'invalid_body' }, { status: 400 });
    }
  } catch (error) {
    const code = error instanceof Error ? error.message : 'unknown_csv_format';
    return json({ error: code }, { status: 400 });
  }
  const now = new Date().toISOString();
  try {
    const preview = await storeImportPreview(database(), {
      id: crypto.randomUUID(),
      connectionId,
      payload: { format: table.format, complete, rows: table.rows },
      now,
      ttlMs: 30 * 60 * 1000,
      newId: () => crypto.randomUUID()
    });
    return json({ ...preview, encoding: detected, ignoredHeaders: table.ignoredHeaders });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'error';
    return json({ error: code }, { status: code === 'missing_connection' ? 400 : 500 });
  }
};
