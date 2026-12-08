import { normalizeDomain, parseTimestamp } from './normalize.js';

export const ACTIVE_PROVIDER_STATUSES = new Set(['active', 'registered', 'ok', '稼動中']);

export type Snapshot = {
  fqdn: string;
  unicode?: string;
  expiresAt?: string;
  expiryDateOnly?: string;
  registeredAt?: string;
  autoRenew?: boolean;
  locked?: boolean;
  nameservers?: string[];
  status?: string;
  providerId?: string;
};

export type DomainRecord = {
  id: string;
  fqdn: string;
  unicodeName: string | null;
  suffix: string | null;
  activeConnectionId: string | null;
  notes: string;
  isPublic: number;
  lifecycle: string;
  revision: number;
};

export type ObservationRecord = {
  domainId: string;
  connectionId: string;
  providerId: string | null;
  registeredAt: string | null;
  expiresAt: string | null;
  expiryDateOnly: string | null;
  autoRenew: number | null;
  locked: number | null;
  providerStatus: string | null;
  nameserversJson: string | null;
  lastSeenAt: string;
  missingSince: string | null;
};

export type SyncCounts = {
  added: number;
  updated: number;
  unchanged: number;
  missing: number;
  conflicts: number;
  errors: number;
};

export type DomainInsert = {
  id: string;
  fqdn: string;
  unicodeName: string | null;
  suffix: string | null;
  activeConnectionId: string;
  notes: string;
  tag?: string;
};

export type DomainPatch = {
  id: string;
  unicodeName?: string | null;
  suffix?: string | null;
  activeConnectionId?: string;
};

export type ObservationWrite = ObservationRecord;

export type SyncEvent = {
  kind: 'conflict' | 'missing_candidate' | 'transfer_candidate';
  domainId: string;
  connectionId: string;
  details: Record<string, unknown>;
  key: string;
};

export type SyncPlan = {
  inserts: DomainInsert[];
  patches: DomainPatch[];
  observations: ObservationWrite[];
  missing: { domainId: string; since: string }[];
  events: SyncEvent[];
  counts: SyncCounts;
  errors: { fqdn: string; message: string }[];
  blockMissing: boolean;
};

export type NormalizedSnapshot = {
  fqdn: string;
  unicode: string | null;
  suffix: string | null;
  expiresAt?: string;
  expiryDateOnly?: string;
  registeredAt?: string;
  autoRenew?: boolean;
  locked?: boolean;
  nameservers?: string[];
  status?: string;
  providerId?: string;
};

export function prepareSnapshot(input: Snapshot): { ok: true; value: NormalizedSnapshot } | { ok: false; message: string; raw: string } {
  let name;
  try {
    name = normalizeDomain(input.fqdn);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'invalid', raw: input.fqdn };
  }
  let unicode = name.unicode;
  if (input.unicode) {
    try {
      const hinted = normalizeDomain(input.unicode);
      if (hinted.fqdn !== name.fqdn) return { ok: false, message: 'unicode_mismatch', raw: input.fqdn };
      unicode = hinted.unicode;
    } catch {
      return { ok: false, message: 'unicode_mismatch', raw: input.fqdn };
    }
  }
  const expiresAt = input.expiresAt ? parseTimestamp(input.expiresAt) ?? undefined : undefined;
  const registeredAt = input.registeredAt
    ? input.registeredAt.includes('T')
      ? parseTimestamp(input.registeredAt) ?? undefined
      : input.registeredAt
    : undefined;
  return {
    ok: true,
    value: {
      fqdn: name.fqdn,
      unicode,
      suffix: name.suffix,
      expiresAt: input.expiresAt ? expiresAt : undefined,
      expiryDateOnly: input.expiryDateOnly,
      registeredAt,
      autoRenew: input.autoRenew,
      locked: input.locked,
      nameservers: input.nameservers,
      status: input.status,
      providerId: input.providerId
    }
  };
}

function bit(value: boolean | undefined, previous: number | null): number | null {
  if (value === undefined) return previous;
  return value ? 1 : 0;
}

function nameserverJson(value: string[] | undefined, previous: string | null): string | null {
  if (value === undefined) return previous;
  return JSON.stringify([...value]);
}

function observationChanged(previous: ObservationRecord | undefined, next: ObservationWrite): boolean {
  if (!previous) return true;
  return (
    previous.providerId !== next.providerId ||
    previous.registeredAt !== next.registeredAt ||
    previous.expiresAt !== next.expiresAt ||
    previous.expiryDateOnly !== next.expiryDateOnly ||
    previous.autoRenew !== next.autoRenew ||
    previous.locked !== next.locked ||
    previous.providerStatus !== next.providerStatus ||
    previous.nameserversJson !== next.nameserversJson ||
    previous.missingSince !== next.missingSince
  );
}

export function planSync(input: {
  connectionId: string;
  now: string;
  complete: boolean;
  snapshots: Snapshot[];
  domains: DomainRecord[];
  observations: ObservationRecord[];
  eventKeys: string[];
  newId: () => string;
  notesForNew?: Map<string, string>;
  tagsForNew?: Map<string, string>;
}): SyncPlan {
  const counts: SyncCounts = { added: 0, updated: 0, unchanged: 0, missing: 0, conflicts: 0, errors: 0 };
  const errors: SyncPlan['errors'] = [];
  const prepared: NormalizedSnapshot[] = [];
  const seen = new Set<string>();
  let blockMissing = !input.complete;
  for (const snapshot of input.snapshots) {
    const result = prepareSnapshot(snapshot);
    if (!result.ok) {
      counts.errors += 1;
      errors.push({ fqdn: result.raw, message: result.message });
      blockMissing = true;
      continue;
    }
    if (seen.has(result.value.fqdn)) {
      counts.errors += 1;
      errors.push({ fqdn: result.value.fqdn, message: 'duplicate' });
      continue;
    }
    seen.add(result.value.fqdn);
    if (snapshot.expiresAt && !result.value.expiresAt) {
      // A provided timestamp that did not parse is unknown, not a reason to drop the domain.
    }
    if (snapshot.expiryDateOnly && !/^\d{4}-\d{2}-\d{2}$/.test(snapshot.expiryDateOnly)) {
      result.value.expiryDateOnly = undefined;
    }
    prepared.push(result.value);
  }

  const domainsByFqdn = new Map(input.domains.map((domain) => [domain.fqdn, domain]));
  const observationsByKey = new Map(input.observations.map((row) => [`${row.domainId}:${row.connectionId}`, row]));
  const observationsByDomain = new Map<string, ObservationRecord[]>();
  for (const row of input.observations) {
    const list = observationsByDomain.get(row.domainId) ?? [];
    list.push(row);
    observationsByDomain.set(row.domainId, list);
  }
  const knownEvents = new Set(input.eventKeys);
  const inserts: DomainInsert[] = [];
  const patches: DomainPatch[] = [];
  const observations: ObservationWrite[] = [];
  const events: SyncEvent[] = [];

  const remember = (event: SyncEvent) => {
    if (knownEvents.has(event.key)) return;
    knownEvents.add(event.key);
    events.push(event);
  };

  for (const snapshot of prepared) {
    let domain = domainsByFqdn.get(snapshot.fqdn);
    if (!domain) {
      domain = {
        id: input.newId(),
        fqdn: snapshot.fqdn,
        unicodeName: snapshot.unicode,
        suffix: snapshot.suffix,
        activeConnectionId: input.connectionId,
        notes: input.notesForNew?.get(snapshot.fqdn) ?? '',
        isPublic: 0,
        lifecycle: 'held',
        revision: 0
      };
      domainsByFqdn.set(domain.fqdn, domain);
      inserts.push({
        id: domain.id,
        fqdn: domain.fqdn,
        unicodeName: domain.unicodeName,
        suffix: domain.suffix,
        activeConnectionId: input.connectionId,
        notes: domain.notes,
        tag: input.tagsForNew?.get(snapshot.fqdn)
      });
      counts.added += 1;
    }
    const patch: DomainPatch = { id: domain.id };
    let patched = false;
    if (snapshot.unicode && snapshot.unicode !== domain.unicodeName) {
      patch.unicodeName = snapshot.unicode;
      domain.unicodeName = snapshot.unicode;
      patched = true;
    }
    if (snapshot.suffix && snapshot.suffix !== domain.suffix) {
      patch.suffix = snapshot.suffix;
      domain.suffix = snapshot.suffix;
      patched = true;
    }
    if (!domain.activeConnectionId) {
      patch.activeConnectionId = input.connectionId;
      domain.activeConnectionId = input.connectionId;
      patched = true;
    }
    if (patched && !inserts.some((row) => row.id === domain!.id)) patches.push(patch);

    const others = (observationsByDomain.get(domain.id) ?? []).filter(
      (row) => row.connectionId !== input.connectionId && row.missingSince == null
    );
    if (others.length > 0) {
      counts.conflicts += 1;
      for (const other of others) {
        remember({
          kind: 'conflict',
          domainId: domain.id,
          connectionId: input.connectionId,
          key: `conflict:${domain.id}:${input.connectionId}:${other.connectionId}`,
          details: { otherConnectionId: other.connectionId, fqdn: domain.fqdn }
        });
      }
    }

    const previous = observationsByKey.get(`${domain.id}:${input.connectionId}`);
    const next: ObservationWrite = {
      domainId: domain.id,
      connectionId: input.connectionId,
      providerId: snapshot.providerId === undefined ? previous?.providerId ?? null : snapshot.providerId,
      registeredAt: snapshot.registeredAt === undefined ? previous?.registeredAt ?? null : snapshot.registeredAt,
      expiresAt: snapshot.expiresAt === undefined ? previous?.expiresAt ?? null : snapshot.expiresAt,
      expiryDateOnly: snapshot.expiryDateOnly === undefined ? previous?.expiryDateOnly ?? null : snapshot.expiryDateOnly,
      autoRenew: bit(snapshot.autoRenew, previous?.autoRenew ?? null),
      locked: bit(snapshot.locked, previous?.locked ?? null),
      providerStatus: snapshot.status === undefined ? previous?.providerStatus ?? null : snapshot.status,
      nameserversJson: nameserverJson(snapshot.nameservers, previous?.nameserversJson ?? null),
      lastSeenAt: input.now,
      missingSince: null
    };
    if (!inserts.some((row) => row.id === domain!.id)) {
      if (observationChanged(previous, next)) counts.updated += 1;
      else counts.unchanged += 1;
    }
    observations.push(next);
    observationsByKey.set(`${domain.id}:${input.connectionId}`, next);
  }

  const missing: SyncPlan['missing'] = [];
  if (!blockMissing) {
    for (const row of input.observations) {
      if (row.connectionId !== input.connectionId) continue;
      const domain = input.domains.find((item) => item.id === row.domainId);
      if (!domain || seen.has(domain.fqdn)) continue;
      if (row.missingSince) continue;
      missing.push({ domainId: row.domainId, since: input.now });
      counts.missing += 1;
      remember({
        kind: 'missing_candidate',
        domainId: row.domainId,
        connectionId: input.connectionId,
        key: `missing_candidate:${row.domainId}:${input.connectionId}`,
        details: { fqdn: domain.fqdn }
      });
      const replacement = (observationsByDomain.get(row.domainId) ?? []).find(
        (other) =>
          other.connectionId !== input.connectionId &&
          other.missingSince == null &&
          other.providerStatus != null &&
          ACTIVE_PROVIDER_STATUSES.has(other.providerStatus)
      );
      if (replacement) {
        remember({
          kind: 'transfer_candidate',
          domainId: row.domainId,
          connectionId: input.connectionId,
          key: `transfer_candidate:${row.domainId}:${input.connectionId}:${replacement.connectionId}`,
          details: { fqdn: domain.fqdn, otherConnectionId: replacement.connectionId }
        });
      }
    }
  }

  return { inserts, patches, observations, missing, events, counts, errors, blockMissing };
}

export type PriceInput = {
  domainId: string;
  connectionId: string | null;
  operation: 'renew' | 'acquire';
  kind: 'actual' | 'domain_quote' | 'tld_list' | 'manual';
  amountMinor: number;
  currency: string;
  periodYears: number | null;
  observedAt: string;
  source: string;
};

export function shouldInsertPrice(
  latest: { amountMinor: number; currency: string; periodYears: number | null; kind: string; operation: string } | null,
  incoming: PriceInput
): boolean {
  if (!latest) return true;
  return !(
    latest.operation === incoming.operation &&
    latest.kind === incoming.kind &&
    latest.amountMinor === incoming.amountMinor &&
    latest.currency.toUpperCase() === incoming.currency.toUpperCase() &&
    latest.periodYears === incoming.periodYears
  );
}
