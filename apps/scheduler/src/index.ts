import {
  d1Executor,
  decodeKey,
  decryptConnectionSecrets,
  enqueueDueSyncs,
  openAdapter,
  planNotifications,
  runSyncJob,
  type D1Like,
  type Executor
} from '@domainhome/core';

type Env = {
  DB: D1Database;
  CREDENTIALS_KEY: string;
  NAMECHEAP_EGRESS_IP?: string;
};

export default {
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(tick(env));
  },
  async fetch(): Promise<Response> {
    return new Response('domainhome-scheduler');
  }
};

async function tick(env: Env): Promise<void> {
  const db = d1Executor(env.DB as D1Like);
  const now = new Date();
  const nowIso = now.toISOString();
  const newId = () => crypto.randomUUID();
  await enqueueDueSyncs(db, nowIso, newId);
  const jobs = await db.all<{ id: string }>(
    `SELECT id FROM jobs WHERE type='sync' AND status IN ('queued','running') AND next_run_at<=? ORDER BY next_run_at LIMIT 2`,
    [nowIso]
  );
  const key = decodeKey(env.CREDENTIALS_KEY);
  for (const job of jobs) {
    await runSyncJob(db, job.id, {
      now,
      owner: `cron-${crypto.randomUUID()}`,
      leaseMs: 60_000,
      maxPages: 1,
      newId,
      decrypt: (row) => decryptConnectionSecrets(key, row),
      adapterFor: (provider, config, secrets) => openAdapter(provider, config, secrets, { namecheapEgressIp: env.NAMECHEAP_EGRESS_IP })
    });
  }
  await writeNotifications(db, now, newId);
}

async function writeNotifications(db: Executor, now: Date, newId: () => string): Promise<void> {
  const settings = await db.all<{ key: string; value: string }>('SELECT key, value FROM settings');
  const map = new Map(settings.map((row) => [row.key, row.value]));
  const timeZone = map.get('time_zone') || 'Asia/Tokyo';
  const thresholds = (map.get('thresholds') || '30,14,7,1')
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isInteger(value) && value > 0);
  const rows = await db.all<{ domain_id: string; expires_at: string | null; expiry_date_only: string | null; auto_renew: number | null }>(
    `SELECT d.id AS domain_id, o.expires_at, o.expiry_date_only, o.auto_renew
     FROM domains d
     JOIN observations o ON o.domain_id = d.id AND o.connection_id = d.active_connection_id
     WHERE o.missing_since IS NULL`
  );
  const planned = planNotifications({
    now,
    timeZone,
    thresholds: thresholds.length ? thresholds : [30, 14, 7, 1],
    rows: rows.map((row) => ({
      domainId: row.domain_id,
      expiresAt: row.expires_at,
      expiryDateOnly: row.expiry_date_only,
      autoRenew: row.auto_renew
    }))
  });
  if (!planned.length) return;
  await db.batch(
    planned.map((item) => ({
      sql: `INSERT OR IGNORE INTO notifications (id, dedupe_key, domain_id, kind, created_at) VALUES (?, ?, ?, ?, ?)`,
      params: [newId(), item.dedupeKey, item.domainId, item.kind, now.toISOString()]
    }))
  );
}
