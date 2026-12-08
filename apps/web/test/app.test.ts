import { describe, expect, it } from 'vitest';
import { PUBLIC_DOMAIN_SQL, type Executor } from '@domainhome/core';
import { backupDocument } from '../src/lib/server/backup.ts';
import { deletionConfirmed, parseDomainSettings } from '../src/lib/server/domain-input.ts';
import { explain, t } from '../src/lib/i18n.ts';
import { publicDomains } from '../src/lib/server/public-read.ts';

describe('admin surface', () => {
  it('keeps Japanese and English catalogs aligned and explains error codes', () => {
    expect(t('ja', 'unknown')).toBe('不明');
    expect(t('en', 'unknown')).toBe('Unknown');
    expect(explain('ja', 'csrf')).toContain('拒否');
    expect(explain('en', 'not_a_code')).toBe('Error');
  });

  it('rejects a javascript link and requires a typed domain name to delete', () => {
    const parsed = parseDomainSettings({
      revision: 1,
      lifecycle: 'held',
      notes: 'memo',
      isPublic: false,
      publicTitle: '',
      publicDescription: '',
      publicUrl: 'javascript:alert(1)',
      publicOrder: 0,
      tags: ['a']
    });
    expect(parsed.ok).toBe(false);
    expect(deletionConfirmed({ confirm: true, fqdn: 'example.jp' }, 'example.jp')).toBe(true);
    expect(deletionConfirmed({ confirm: true, fqdn: 'other.jp' }, 'example.jp')).toBe(false);
  });

  it('strips secrets from a backup and uses only the public domain query', async () => {
    const document = backupDocument({
      exportedAt: '2026-12-08T00:00:00.000Z',
      tables: {
        connections: [{ id: 'c', ciphertext: new Uint8Array([1]), nonce: new Uint8Array([2]), label: 'Onamae' }],
        credentials: [{ public_key: new Uint8Array([3]) }],
        sessions: [{ token_hash: 'abc' }],
        domains: [{ fqdn: 'example.jp', notes: 'keep' }]
      }
    });
    expect(JSON.stringify(document)).not.toMatch(/ciphertext|token_hash|public_key/);
    expect(document.tables.domains[0].notes).toBe('keep');
    expect(document.tables.credentials).toBeUndefined();
    const queries: string[] = [];
    const db = {
      async all(sql: string) {
        queries.push(sql);
        return [{ fqdn: 'example.com', unicode_name: null, public_title: 'Example', public_description: null, public_url: 'javascript:alert(1)', lifecycle: 'for_sale', notes: 'secret' }];
      },
      async get() {
        return null;
      },
      async run() {
        return { changes: 0 };
      },
      async batch() {}
    } as Executor;
    const hidden = await publicDomains(db, false);
    const shown = await publicDomains(db, true);
    expect(queries.every((sql) => sql === PUBLIC_DOMAIN_SQL)).toBe(true);
    expect(JSON.stringify(hidden)).not.toMatch(/secret|notes/);
    expect(hidden[0].url).toBeNull();
    expect(hidden[0].forSale).toBe(false);
    expect(shown[0].forSale).toBe(true);
  });
});
