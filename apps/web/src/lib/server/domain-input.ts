import { sanitizePublicUrl } from '@domainhome/core';

const LIFECYCLES = ['active', 'development', 'held', 'for_sale', 'archived'] as const;
export type Lifecycle = (typeof LIFECYCLES)[number];

export type DomainSettingsInput = {
  revision: number;
  lifecycle: Lifecycle;
  notes: string;
  isPublic: boolean;
  confirmPublic: boolean;
  publicTitle: string;
  publicDescription: string;
  publicUrl: string | null;
  publicOrder: number;
  tags: string[];
  renewal: { amount: string; currency: string; years: number | null } | null;
};

export function parseDomainSettings(body: unknown): { ok: true; value: DomainSettingsInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'invalid_body' };
  const record = body as Record<string, unknown>;
  if (!Number.isInteger(record.revision) || Number(record.revision) < 0) return { ok: false, error: 'invalid_body' };
  if (typeof record.lifecycle !== 'string' || !LIFECYCLES.includes(record.lifecycle as Lifecycle)) return { ok: false, error: 'invalid_body' };
  if (typeof record.notes !== 'string' || record.notes.length > 10000) return { ok: false, error: 'invalid_body' };
  if (typeof record.publicTitle !== 'string' || record.publicTitle.length > 200) return { ok: false, error: 'invalid_body' };
  if (typeof record.publicDescription !== 'string' || record.publicDescription.length > 2000) return { ok: false, error: 'invalid_body' };
  let publicUrl: string | null = null;
  if (record.publicUrl != null && record.publicUrl !== '') {
    if (typeof record.publicUrl !== 'string') return { ok: false, error: 'invalid_url' };
    publicUrl = sanitizePublicUrl(record.publicUrl);
    if (!publicUrl) return { ok: false, error: 'invalid_url' };
  }
  if (!Number.isInteger(record.publicOrder) || Number(record.publicOrder) < 0 || Number(record.publicOrder) > 100000) {
    return { ok: false, error: 'invalid_body' };
  }
  if (!Array.isArray(record.tags) || record.tags.length > 32) return { ok: false, error: 'invalid_body' };
  const tags: string[] = [];
  for (const tag of record.tags) {
    if (typeof tag !== 'string') return { ok: false, error: 'invalid_body' };
    const name = tag.trim();
    if (!name || name.length > 40) return { ok: false, error: 'invalid_body' };
    tags.push(name);
  }
  let renewal: DomainSettingsInput['renewal'] = null;
  if (record.renewal != null) {
    if (typeof record.renewal !== 'object') return { ok: false, error: 'invalid_body' };
    const price = record.renewal as Record<string, unknown>;
    if (typeof price.amount !== 'string' || typeof price.currency !== 'string') return { ok: false, error: 'invalid_body' };
    const years = price.years == null || price.years === '' ? null : price.years;
    if (years != null && (!Number.isInteger(years) || Number(years) < 1 || Number(years) > 10)) return { ok: false, error: 'invalid_body' };
    renewal = { amount: price.amount, currency: price.currency, years: years == null ? null : Number(years) };
  }
  return {
    ok: true,
    value: {
      revision: Number(record.revision),
      lifecycle: record.lifecycle as Lifecycle,
      notes: record.notes,
      isPublic: record.isPublic === true,
      confirmPublic: record.confirmPublic === true,
      publicTitle: record.publicTitle.trim(),
      publicDescription: record.publicDescription.trim(),
      publicUrl,
      publicOrder: Number(record.publicOrder),
      tags: [...new Set(tags)],
      renewal
    }
  };
}

export function deletionConfirmed(body: unknown, fqdn: string): boolean {
  if (!body || typeof body !== 'object') return false;
  const record = body as Record<string, unknown>;
  return record.confirm === true && record.fqdn === fqdn;
}
