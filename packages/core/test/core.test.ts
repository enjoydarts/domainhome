import { readFileSync } from 'node:fs';
import iconv from 'iconv-lite';
import { describe, expect, it } from 'vitest';
import {
  assertMutation,
  AuthError,
  convertMinor,
  credentialAad,
  daysUntil,
  decimalToMinor,
  decodeCsvBytes,
  decodeKey,
  decryptJson,
  diffDays,
  encryptJson,
  escapeCsvCell,
  formatMinor,
  newRecoveryCodes,
  nextDelayMs,
  normalizeDomain,
  parseCsv,
  parseDomainText,
  parseIsoDateOnly,
  planNotifications,
  PUBLIC_DOMAIN_SQL,
  sanitizePublicUrl,
  sha256Hex,
  sumAnnual,
  toPublicDomain,
  tokenMatches,
  validYmd
} from '../src/index.js';

const onamae = readFileSync(new URL('../../../examples/onamae.csv', import.meta.url));
const generic = readFileSync(new URL('../../../examples/generic.csv', import.meta.url), 'utf8');

describe('domains', () => {
  it('normalizes case, trailing dots, and co.jp', () => {
    expect(normalizeDomain('Example.COM.')).toMatchObject({ fqdn: 'example.com', unicode: null, suffix: 'com' });
    expect(normalizeDomain('Example.CO.JP').suffix).toBe('co.jp');
  });

  it('keeps unicode from the name itself and rejects urls, wildcards, and addresses', () => {
    const idn = normalizeDomain('例え.jp');
    expect(idn.fqdn.startsWith('xn--')).toBe(true);
    expect(idn.unicode).toBe('例え.jp');
    expect(idn.suffix).toBe('jp');
    for (const value of ['https://example.com', '*.example.com', 'example.com/a', '203.0.113.10', '', 'localhost']) {
      expect(() => normalizeDomain(value)).toThrow();
    }
  });

  it('does not invent a suffix', () => {
    expect(normalizeDomain('example.domainhome-invalid').suffix).toBeNull();
  });

  it('rejects impossible dates and accepts leap day', () => {
    expect(validYmd('2027-02-29')).toBeNull();
    expect(validYmd('2028-02-29')).toBe('2028-02-29');
    expect(parseIsoDateOnly('2027-02-23T00:00:00.000Z')).toBeNull();
  });
});

describe('money', () => {
  it('converts decimal strings to minor units and annualizes only exact periods', () => {
    expect(decimalToMinor('10.98', 'USD')).toBe(1098);
    expect(decimalToMinor('968', 'JPY')).toBe(968);
    expect(decimalToMinor('968.5', 'JPY')).toBeNull();
    expect(sumAnnual([
      { amountMinor: 2000, currency: 'USD', years: 2 },
      { amountMinor: 968, currency: 'JPY', years: null },
      { amountMinor: 100, currency: 'EUR', years: 3 }
    ])).toEqual({ totals: [{ currency: 'USD', minor: 1000 }], excluded: 2 });
    expect(formatMinor(968, 'JPY', 'ja-JP')).toContain('968');
    expect(formatMinor(1098, 'USD', 'en-US')).toContain('10.98');
    expect(convertMinor(1098, 'USD', 'JPY', 150, 1)).toBe(1647);
  });
});

describe('csv', () => {
  it('reads the observed Onamae layout, including a CP932 copy', () => {
    const parsed = parseCsv(new TextDecoder().decode(onamae));
    expect(parsed.format).toBe('onamae');
    expect(parsed.ignoredHeaders).toContain('WHOIS情報公開代行有無');
    expect(parsed.rows[0]).toMatchObject({
      fqdn: 'example.jp',
      status: '稼動中',
      expiryDateOnly: '2027-02-23',
      registeredDate: '2026-02-23',
      autoRenew: true,
      locked: false,
      nameservers: ['ns1.example.net', 'ns2.example.net']
    });
    expect(parsed.rows[1]).toMatchObject({ fqdn: 'example.co.jp', suffix: 'co.jp', autoRenew: false, locked: true, group: 'サンプル' });
    const decoded = decodeCsvBytes(onamae, 'auto');
    expect(decoded.encoding).toBe('utf-8');
    const cp932 = decodeCsvBytes(iconv.encode(new TextDecoder().decode(onamae), 'cp932'), 'auto');
    expect(cp932.encoding).toBe('cp932');
    expect(parseCsv(cp932.text).rows[0].fqdn).toBe('example.jp');
  });

  it('reads generic csv, quoted newlines, duplicates, and formula escaping', () => {
    const parsed = parseCsv(generic);
    expect(parsed.rows.map((row) => row.fqdn)).toEqual(['example.com', 'example.net', 'example.org']);
    expect(parsed.rows[0].renewalMinor).toBe(968);
    expect(parsed.rows[2].renewalMinor).toBeUndefined();
    const quoted = 'domain,notes\r\nexample.com,"line1\nline2"\r\nexample.com,again\n';
    const rows = parseCsv(quoted).rows;
    expect(rows[0].notes).toBe('line1\nline2');
    expect(rows[1].error).toBe('duplicate');
    expect(parseCsv('domain,expiration_date\nbad.example,2027-02-29\n').rows[0].error).toBe('invalid_date');
    expect(escapeCsvCell('=cmd')).toBe(`"'=cmd"`);
    expect(parseDomainText('Example.COM\n\nnot a domain\n').rows.map((row) => row.fqdn ?? row.error)).toEqual(['example.com', 'rejected']);
  });
});

describe('secrets and auth', () => {
  it('round-trips AES-GCM with connection AAD and rejects the wrong context', async () => {
    const key = decodeKey(Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64'));
    const aad = credentialAad('connection', 'spaceship');
    const encrypted = await encryptJson(key, aad, { apiKey: 'secret-value' });
    await expect(decryptJson(key, aad, encrypted.ciphertext, encrypted.nonce)).resolves.toEqual({ apiKey: 'secret-value' });
    await expect(decryptJson(key, credentialAad('other', 'spaceship'), encrypted.ciphertext, encrypted.nonce)).rejects.toThrow();
  });

  it('hashes setup tokens, recovery codes, and rejects cross-site mutations', async () => {
    expect(await tokenMatches('correct', 'correct')).toBe(true);
    expect(await tokenMatches('correct', 'wrong')).toBe(false);
    const [first] = newRecoveryCodes(2);
    expect(first.length).toBeGreaterThan(16);
    expect(await sha256Hex(first)).toHaveLength(64);
    expect(() => assertMutation({ origin: 'https://evil.example', requestHeader: '1' }, 'https://domainhome.example')).toThrow(AuthError);
    expect(() => assertMutation({ origin: 'https://domainhome.example', requestHeader: null }, 'https://domainhome.example')).toThrow(AuthError);
    expect(() => assertMutation({ origin: 'https://domainhome.example', requestHeader: '1' }, 'https://domainhome.example')).not.toThrow();
  });
});

describe('notifications and public projection', () => {
  it('keeps auto-renew visible and does not invent a time for date-only expiry', () => {
    expect(diffDays('2028-02-28', '2028-03-01')).toBe(2);
    const rows = planNotifications({
      now: new Date('2026-12-08T00:00:00.000Z'),
      timeZone: 'Asia/Tokyo',
      thresholds: [30, 14, 7, 1],
      rows: [
        { domainId: 'a', expiresAt: null, expiryDateOnly: '2027-01-07', autoRenew: 1 },
        { domainId: 'b', expiresAt: null, expiryDateOnly: null, autoRenew: 0 }
      ]
    });
    expect(rows.map((row) => row.domainId)).toEqual(['a']);
    expect(daysUntil({ expiresAt: null, expiryDateOnly: '2026-12-08' }, new Date('2026-12-08T02:00:00.000Z'), 'Asia/Tokyo')).toBe(0);
  });

  it('returns only public fields', () => {
    expect(PUBLIC_DOMAIN_SQL).not.toMatch(/notes|amount|ciphertext|nameserver|provider/i);
    const projected = toPublicDomain(
      {
        fqdn: 'example.com',
        unicode_name: null,
        public_title: 'Example',
        public_description: null,
        public_url: 'javascript:alert(1)',
        lifecycle: 'for_sale',
        notes: 'secret',
        renewal: 100
      } as never,
      false
    );
    expect(Object.keys(projected).sort()).toEqual(['description', 'forSale', 'fqdn', 'title', 'unicodeName', 'url']);
    expect(JSON.stringify(projected)).not.toContain('secret');
    expect(projected.url).toBeNull();
    expect(projected.forSale).toBe(false);
    expect(sanitizePublicUrl('https://example.com/docs')).toBe('https://example.com/docs');
  });
});

describe('retry', () => {
  it('honors Retry-After and keeps jitter inside the base delay', () => {
    expect(nextDelayMs(1, 2500, () => 0)).toBe(2500);
    const delay = nextDelayMs(2, undefined, () => 0.5);
    expect(delay).toBeGreaterThanOrEqual(4000);
    expect(delay).toBeLessThanOrEqual(5000);
  });
});
