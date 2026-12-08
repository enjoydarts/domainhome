import type { ParsedRow } from './csv.js';
import { planSync, shouldInsertPrice, type DomainRecord, type ObservationRecord, type PriceInput, type Snapshot } from './sync.js';

export type ImportPayload = {
  format: string;
  complete: boolean;
  rows: ParsedRow[];
};

export type ImportLine = {
  line: number | null;
  fqdn: string;
  action: 'add' | 'update' | 'unchanged' | 'error' | 'duplicate' | 'missing';
  message?: string;
};

export function buildImportPlan(input: {
  payload: ImportPayload;
  connectionId: string;
  now: string;
  domains: DomainRecord[];
  observations: ObservationRecord[];
  eventKeys: string[];
  latestPrices: Map<string, { amountMinor: number; currency: string; periodYears: number | null; kind: string; operation: string }>;
  newId: () => string;
}): {
  plan: ReturnType<typeof planSync>;
  prices: PriceInput[];
  lines: ImportLine[];
} {
  const errored = input.payload.rows.filter((row) => row.error || !row.fqdn);
  const good = input.payload.rows.filter((row) => row.fqdn && !row.error);
  const notes = new Map<string, string>();
  const tags = new Map<string, string>();
  const snapshots: Snapshot[] = good.map((row) => {
    if (row.notes) notes.set(row.fqdn!, row.notes);
    if (row.group) tags.set(row.fqdn!, row.group);
    return {
      fqdn: row.fqdn!,
      unicode: row.unicode,
      expiryDateOnly: row.expiryDateOnly,
      registeredAt: row.registeredDate,
      autoRenew: row.autoRenew,
      locked: row.locked,
      nameservers: row.nameservers,
      status: row.status
    };
  });
  const plan = planSync({
    connectionId: input.connectionId,
    now: input.now,
    complete: input.payload.complete && errored.length === 0,
    snapshots,
    domains: input.domains,
    observations: input.observations,
    eventKeys: input.eventKeys,
    newId: input.newId,
    notesForNew: notes,
    tagsForNew: tags
  });
  const idByFqdn = new Map(input.domains.map((domain) => [domain.fqdn, domain.id]));
  for (const domain of plan.inserts) idByFqdn.set(domain.fqdn, domain.id);
  const existingFqdn = new Set(input.domains.map((domain) => domain.fqdn));
  const changed = new Set<string>();
  for (const observation of plan.observations) {
    const domain = [...idByFqdn.entries()].find(([, id]) => id === observation.domainId);
    if (!domain) continue;
    const previous = input.observations.find((row) => row.domainId === observation.domainId && row.connectionId === input.connectionId);
    if (!previous || previous.expiresAt !== observation.expiresAt || previous.expiryDateOnly !== observation.expiryDateOnly || previous.autoRenew !== observation.autoRenew || previous.locked !== observation.locked || previous.providerStatus !== observation.providerStatus || previous.nameserversJson !== observation.nameserversJson) {
      changed.add(domain[0]);
    }
  }
  const lines: ImportLine[] = [];
  for (const row of input.payload.rows) {
    if (row.error === 'duplicate') lines.push({ line: row.line, fqdn: row.fqdn ?? '', action: 'duplicate', message: 'duplicate' });
    else if (row.error || !row.fqdn) lines.push({ line: row.line, fqdn: row.fqdn ?? '', action: 'error', message: row.error ?? 'invalid' });
    else if (!existingFqdn.has(row.fqdn)) lines.push({ line: row.line, fqdn: row.fqdn, action: 'add' });
    else if (changed.has(row.fqdn)) lines.push({ line: row.line, fqdn: row.fqdn, action: 'update' });
    else lines.push({ line: row.line, fqdn: row.fqdn, action: 'unchanged' });
  }
  for (const missing of plan.missing) {
    const domain = input.domains.find((item) => item.id === missing.domainId);
    if (domain) lines.push({ line: null, fqdn: domain.fqdn, action: 'missing' });
  }
  const prices: PriceInput[] = [];
  for (const row of good) {
    if (row.renewalMinor == null || !row.currency) continue;
    const domainId = idByFqdn.get(row.fqdn!);
    if (!domainId) continue;
    const price: PriceInput = {
      domainId,
      connectionId: input.connectionId,
      operation: 'renew',
      kind: 'manual',
      amountMinor: row.renewalMinor,
      currency: row.currency,
      periodYears: row.renewalYears ?? null,
      observedAt: input.now,
      source: 'csv'
    };
    const latest = input.latestPrices.get(domainId) ?? null;
    if (shouldInsertPrice(latest, price)) prices.push(price);
  }
  return { plan, prices, lines };
}
