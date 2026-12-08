import { credentialAad, encryptJson } from '@domainhome/core';
import { json } from '@sveltejs/kit';
import { bindings, credentialKey, database } from '#lib/server/env';
import { mutationError, requireAdmin } from '#lib/server/guard';
import type { RequestHandler } from './$types';

const PROVIDERS = ['spaceship', 'dynadot', 'cloudflare', 'namecheap', 'onamae', 'csv'] as const;
const SECRET_KEYS: Record<(typeof PROVIDERS)[number], string[]> = {
  spaceship: ['apiKey', 'apiSecret'],
  dynadot: ['apiKey'],
  cloudflare: ['apiToken'],
  namecheap: ['apiUser', 'apiKey', 'userName'],
  onamae: [],
  csv: []
};

export const POST: RequestHandler = async ({ request, locals }) => {
  const denied = mutationError(request) ?? requireAdmin(locals.adminId);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as {
    provider?: string;
    label?: string;
    accountId?: string;
    sandbox?: boolean;
    secrets?: Record<string, string>;
  } | null;
  if (!body?.provider || !PROVIDERS.includes(body.provider as (typeof PROVIDERS)[number])) return json({ error: 'invalid_body' }, { status: 400 });
  const provider = body.provider as (typeof PROVIDERS)[number];
  const label = (body.label ?? '').trim();
  if (!label || label.length > 80) return json({ error: 'invalid_body' }, { status: 400 });
  const config: Record<string, unknown> = {};
  if (provider === 'cloudflare') {
    const accountId = (body.accountId ?? '').trim().toLowerCase();
    if (!/^[a-f0-9]{32}$/.test(accountId)) return json({ error: 'invalid_body' }, { status: 400 });
    config.accountId = accountId;
  }
  if (provider === 'dynadot') config.sandbox = body.sandbox === true;
  const secrets: Record<string, string> = {};
  for (const key of SECRET_KEYS[provider]) {
    const value = body.secrets?.[key];
    if (typeof value !== 'string' || !value.trim()) return json({ error: 'missing_secret' }, { status: 400 });
    secrets[key] = value.trim();
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const schedule = provider === 'namecheap' ? Boolean(bindings().NAMECHEAP_EGRESS_IP) : provider === 'spaceship' || provider === 'dynadot' || provider === 'cloudflare';
  let ciphertext: Uint8Array | null = null;
  let nonce: Uint8Array | null = null;
  if (Object.keys(secrets).length) {
    const encrypted = await encryptJson(credentialKey(), credentialAad(id, provider), secrets);
    ciphertext = encrypted.ciphertext;
    nonce = encrypted.nonce;
  }
  await database().run(
    `INSERT INTO connections (id, provider, label, config_json, ciphertext, nonce, key_version, enabled, next_sync_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    [id, provider, label, JSON.stringify(config), ciphertext, nonce, ciphertext ? 1 : null, schedule ? now : null, now]
  );
  const warnings =
    provider === 'cloudflare'
      ? ['cloudflare_writes']
      : provider === 'namecheap'
        ? ['namecheap_egress']
        : provider === 'dynadot'
          ? ['dynadot_api3']
          : provider === 'spaceship'
            ? ['spaceship_unverified']
            : ['import_only'];
  return json({ id, provider, label, warnings });
};
