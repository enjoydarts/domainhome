import {
  decryptConnectionSecrets,
  enqueueSync,
  openAdapter,
  runSyncJob,
  type Executor,
  type JobRow
} from '@domainhome/core';
import { bindings, credentialKey } from './env.js';

const API_PROVIDERS = new Set(['spaceship', 'dynadot', 'cloudflare', 'namecheap']);

export function canSync(provider: string): boolean {
  return API_PROVIDERS.has(provider);
}

export async function advanceSync(db: Executor, connectionId: string): Promise<JobRow> {
  const connection = await db.get<{ provider: string; enabled: number }>('SELECT provider, enabled FROM connections WHERE id=?', [connectionId]);
  if (!connection || connection.enabled !== 1) throw new Error('missing_connection');
  if (!canSync(connection.provider)) throw new Error('import_only');
  const now = new Date();
  const jobId = await enqueueSync(db, connectionId, now.toISOString(), () => crypto.randomUUID());
  const key = credentialKey();
  const egress = bindings().NAMECHEAP_EGRESS_IP;
  return runSyncJob(db, jobId, {
    now,
    owner: crypto.randomUUID(),
    leaseMs: 20_000,
    maxPages: 1,
    newId: () => crypto.randomUUID(),
    decrypt: (row) => decryptConnectionSecrets(key, row),
    adapterFor: (provider, config, secrets) => openAdapter(provider, config, secrets, { namecheapEgressIp: egress })
  });
}
