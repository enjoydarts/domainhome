import { describe, expect, it } from 'vitest';
import {
  createNamecheapAdapter,
  parseCloudflareRegistrations,
  parseDynadotList,
  parseDynadotTldPrices,
  parseNamecheapList,
  parseSpaceshipList,
  parseSpaceshipPrices
} from '../src/index.js';

describe('registrar fixtures', () => {
  it('parses Spaceship pages and renewal prices only', () => {
    const page = parseSpaceshipList(
      JSON.stringify({
        items: [
          {
            name: 'example.com',
            unicodeName: 'example.com',
            autoRenew: false,
            registrationDate: '2025-01-01T00:00:00.000Z',
            expirationDate: '2026-01-01T00:00:00.000Z',
            lifecycleStatus: 'registered',
            eppStatuses: ['clientTransferProhibited'],
            nameservers: { hosts: ['ns1.example.net', 'ns2.example.net'] }
          }
        ],
        total: 1
      }),
      0
    );
    expect(page.nextCursor).toBeUndefined();
    expect(page.items[0]).toMatchObject({ fqdn: 'example.com', locked: true, status: 'registered', autoRenew: false });
    const quotes = parseSpaceshipPrices(
      JSON.stringify({
        domains: [
          {
            domain: 'example.com',
            prices: {
              register: [{ period: { value: 1, unit: 'y' }, priceInDefaultCurrency: { finalPrice: { amount: '5.98', currency: 'USD' } } }],
              renew: [{ period: { value: 1, unit: 'y' }, priceInDefaultCurrency: { finalPrice: { amount: '10.98', currency: 'USD' } } }]
            }
          }
        ]
      }),
      '2026-12-08T00:00:00.000Z'
    );
    expect(quotes[0].quote).toMatchObject({ minor: 1098, currency: 'USD', years: 1, kind: 'domain_quote' });
  });

  it('parses Cloudflare cursor pages and does not treat an empty cursor as another page', () => {
    const page = parseCloudflareRegistrations(
      JSON.stringify({
        success: true,
        errors: [],
        messages: [],
        result: [{ domain_name: 'example.com', created_at: '2025-01-15T10:00:00Z', expires_at: '2026-01-15T10:00:00Z', auto_renew: true, locked: true, status: 'active' }],
        result_info: { count: 1, cursor: '', per_page: 50 }
      })
    );
    expect(page.nextCursor).toBeUndefined();
    expect(page.items[0]).toMatchObject({ fqdn: 'example.com', autoRenew: true });
    expect(page.items[0].nameservers).toBeUndefined();
  });

  it('parses the documented Dynadot JSON list and labels TLD prices as list prices', () => {
    const page = parseDynadotList(
      JSON.stringify({
        ListDomainInfoResponse: {
          ResponseCode: 0,
          Status: 'success',
          MainDomains: [{ Name: 'example.com', Expiration: '1361430589062', Registration: '1234567890123', Locked: 'yes', Status: 'active', RenewOption: 'no renew option' }]
        }
      })
    );
    expect(page.items[0]).toMatchObject({ fqdn: 'example.com', locked: true, status: 'active' });
    expect(page.items[0].autoRenew).toBeUndefined();
    expect(page.items[0].expiresAt).toBe(new Date(1361430589062).toISOString());
    const prices = parseDynadotTldPrices(
      JSON.stringify({
        TldPriceResponse: {
          ResponseCode: 0,
          Currency: 'USD',
          TldPrice: [{ Tld: 'com', Price: { Unit: '(Price/1 year)', Renew: '15.00' } }]
        }
      })
    );
    expect(prices.rows[0]).toEqual({ tld: 'com', renew: '15.00' });
  });

  it('refuses Namecheap network access without a fixed egress address', async () => {
    let called = false;
    const adapter = createNamecheapAdapter({}, {}, { fetchImpl: async () => { called = true; return new Response(''); } });
    await expect(adapter.validate()).rejects.toThrow(/fixed/i);
    await expect(adapter.listPage()).rejects.toThrow(/fixed/i);
    expect(called).toBe(false);
    const parsed = parseNamecheapList(
      `<?xml version="1.0" encoding="UTF-8"?><ApiResponse Status="OK"><CommandResponse><DomainGetListResult><Domain ID="127" Name="domain1.com" User="owner" Created="02/15/2016" Expires="02/15/2022" IsExpired="false" IsLocked="false" AutoRenew="false" WhoisGuard="ENABLED"/></DomainGetListResult><Paging><TotalItems>1</TotalItems><CurrentPage>1</CurrentPage><PageSize>20</PageSize></Paging></CommandResponse></ApiResponse>`,
      1
    );
    expect(parsed.items[0]).toMatchObject({
      fqdn: 'domain1.com',
      providerId: '127',
      registeredAt: '2016-02-15',
      expiryDateOnly: '2022-02-15',
      autoRenew: false,
      locked: false,
      status: 'active'
    });
    expect(parsed.nextCursor).toBeUndefined();
  });
});
