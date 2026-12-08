import { parseUsDate, unixMsToIso } from './normalize.js';
import { decimalToMinor } from './money.js';
import { redactSecrets } from './crypto.js';

export type Quote = {
  minor: number;
  currency: string;
  years: number;
  kind: 'domain_quote' | 'tld_list';
  observedAt: string;
};

export type Page = { items: SnapshotLike[]; nextCursor?: string };

export type SnapshotLike = {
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

export interface RegistrarAdapter {
  validate(): Promise<void>;
  listPage(cursor?: string): Promise<Page>;
  quoteRenewals?(fqdns: string[]): Promise<{ fqdn: string; quote: Quote | null }[]>;
}

export class RegistrarError extends Error {
  constructor(
    public code: string,
    message: string,
    public retryAfterMs?: number
  ) {
    super(message);
    this.name = 'RegistrarError';
  }
}

const ALLOWED_HOSTS = new Set([
  'spaceship.dev',
  'api.dynadot.com',
  'api-sandbox.dynadot.com',
  'api.cloudflare.com',
  'api.namecheap.com',
  'cloudflare-dns.com'
]);

export function retryAfterMs(header: string | null, now = Date.now()): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0 && /^\d+(\.\d+)?$/.test(header.trim())) return seconds * 1000;
  const when = Date.parse(header);
  if (Number.isFinite(when)) return Math.max(0, when - now);
  return undefined;
}

export function nextDelayMs(attempt: number, retryAfter?: number, rand: () => number = Math.random): number {
  if (retryAfter != null) return Math.min(Math.max(0, retryAfter), 60 * 60 * 1000);
  const base = Math.min(60_000, 1000 * 2 ** Math.min(attempt, 6));
  return base + Math.floor(rand() * base * 0.25);
}

export function isRetryable(code: string): boolean {
  return code === 'rate_limited' || code === 'timeout' || code === 'network' || code === 'unavailable';
}

export async function guardedFetch(
  url: string,
  init: RequestInit & { fetchImpl?: typeof fetch; secrets?: string[] } = {}
): Promise<{ status: number; text: string; retryAfterMs?: number }> {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new RegistrarError('blocked_url', 'Only HTTPS allowlisted hosts are called');
  }
  const fetchImpl = init.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(parsed, {
      method: init.method ?? 'GET',
      headers: init.headers,
      body: init.body,
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000)
    });
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new RegistrarError('timeout', 'Request timed out');
    }
    throw new RegistrarError('network', 'Request failed');
  }
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel();
    throw new RegistrarError('redirect_blocked', 'Redirects are not followed');
  }
  const declared = Number(response.headers.get('content-length') ?? '0');
  if (declared > 2_000_000) {
    await response.body?.cancel();
    throw new RegistrarError('response_too_large', 'Response is too large');
  }
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > 2_000_000) throw new RegistrarError('response_too_large', 'Response is too large');
  const text = redactSecrets(new TextDecoder().decode(buffer), init.secrets ?? []);
  if (response.status === 429) {
    throw new RegistrarError('rate_limited', 'Rate limited', retryAfterMs(response.headers.get('retry-after')));
  }
  if (response.status === 401 || response.status === 403) throw new RegistrarError('unauthorized', 'Registrar rejected the credentials');
  if (response.status >= 500) throw new RegistrarError('unavailable', 'Registrar returned a server error');
  if (response.status >= 400) throw new RegistrarError('bad_response', `Registrar returned HTTP ${response.status}`);
  return { status: response.status, text, retryAfterMs: retryAfterMs(response.headers.get('retry-after')) };
}

type FetchOptions = { fetchImpl?: typeof fetch };

export function createSpaceshipAdapter(secrets: { apiKey?: string; apiSecret?: string }, options: FetchOptions = {}): RegistrarAdapter {
  const apiKey = secrets.apiKey ?? '';
  const apiSecret = secrets.apiSecret ?? '';
  const headers = { 'X-API-Key': apiKey, 'X-API-Secret': apiSecret, accept: 'application/json' };
  return {
    async validate() {
      if (!apiKey || !apiSecret) throw new RegistrarError('missing_secret', 'Spaceship requires an API key and secret with domains:read');
    },
    async listPage(cursor?: string) {
      const skip = cursor ? Number(cursor) : 0;
      const url = `https://spaceship.dev/api/v1/domains?take=100&skip=${skip}`;
      const { text } = await guardedFetch(url, { headers, fetchImpl: options.fetchImpl, secrets: [apiKey, apiSecret] });
      return parseSpaceshipList(text, skip);
    },
    async quoteRenewals(fqdns: string[]) {
      const observedAt = new Date().toISOString();
      const quotes: { fqdn: string; quote: Quote | null }[] = [];
      for (let index = 0; index < fqdns.length; index += 20) {
        const chunk = fqdns.slice(index, index + 20);
        const { text } = await guardedFetch('https://spaceship.dev/api/v1/domains/pricing/query', {
          method: 'POST',
          headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify({ domains: chunk }),
          fetchImpl: options.fetchImpl,
          secrets: [apiKey, apiSecret]
        });
        quotes.push(...parseSpaceshipPrices(text, observedAt));
      }
      return quotes;
    }
  };
}

export function parseSpaceshipList(text: string, skip: number): Page {
  const body = parseJson(text);
  if (!Array.isArray(body.items) || typeof body.total !== 'number') throw new RegistrarError('bad_response', 'Unexpected Spaceship list');
  const items = body.items.map((item) => spaceshipItem(item));
  const next = skip + items.length < body.total ? String(skip + items.length) : undefined;
  return { items, nextCursor: next };
}

function spaceshipItem(item: Record<string, unknown>): SnapshotLike {
  const epp = Array.isArray(item.eppStatuses) ? item.eppStatuses.filter((value): value is string => typeof value === 'string') : undefined;
  const hosts = (item.nameservers as { hosts?: unknown } | undefined)?.hosts;
  return {
    fqdn: String(item.name ?? ''),
    unicode: typeof item.unicodeName === 'string' ? item.unicodeName : undefined,
    expiresAt: typeof item.expirationDate === 'string' ? item.expirationDate : undefined,
    registeredAt: typeof item.registrationDate === 'string' ? item.registrationDate : undefined,
    autoRenew: typeof item.autoRenew === 'boolean' ? item.autoRenew : undefined,
    locked: epp ? epp.includes('clientTransferProhibited') : undefined,
    nameservers: Array.isArray(hosts) ? hosts.filter((host): host is string => typeof host === 'string') : undefined,
    status: typeof item.lifecycleStatus === 'string' ? item.lifecycleStatus : undefined
  };
}

export function parseSpaceshipPrices(text: string, observedAt: string): { fqdn: string; quote: Quote | null }[] {
  const body = parseJson(text);
  if (!Array.isArray(body.domains)) throw new RegistrarError('bad_response', 'Unexpected Spaceship prices');
  return body.domains.map((entry) => {
    const domain = String(entry.domain ?? '');
    const renew = entry.prices?.renew;
    if (!Array.isArray(renew)) return { fqdn: domain, quote: null };
    const yearly = renew.find((row) => row?.period?.unit === 'y' && row.period.value === 1) ?? renew.find((row) => row?.period?.unit === 'y');
    const price = yearly?.priceInDefaultCurrency?.finalPrice;
    if (!price || typeof price.amount !== 'string' || typeof price.currency !== 'string') return { fqdn: domain, quote: null };
    const minor = decimalToMinor(price.amount, price.currency);
    const years = Number(yearly.period.value);
    if (minor == null || !Number.isInteger(years) || years < 1) return { fqdn: domain, quote: null };
    return { fqdn: domain, quote: { minor, currency: price.currency.toUpperCase(), years, kind: 'domain_quote', observedAt } };
  });
}

export function createCloudflareAdapter(
  secrets: { apiToken?: string },
  config: { accountId?: string },
  options: FetchOptions = {}
): RegistrarAdapter {
  const token = secrets.apiToken ?? '';
  const accountId = (config.accountId ?? '').toLowerCase();
  return {
    async validate() {
      if (!token) throw new RegistrarError('missing_secret', 'Cloudflare Registrar requires an API token');
      if (!/^[a-f0-9]{32}$/.test(accountId)) throw new RegistrarError('invalid_config', 'Cloudflare account id must be 32 hex characters');
    },
    async listPage(cursor?: string) {
      const params = new URLSearchParams({ per_page: '50' });
      if (cursor) params.set('cursor', cursor);
      const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/registrar/registrations?${params}`;
      const { text } = await guardedFetch(url, {
        headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
        fetchImpl: options.fetchImpl,
        secrets: [token]
      });
      return parseCloudflareRegistrations(text);
    }
  };
}

export function parseCloudflareRegistrations(text: string): Page {
  const body = parseJson(text);
  if (body.success !== true || !Array.isArray(body.result) || typeof body.result_info?.cursor !== 'string') {
    throw new RegistrarError('bad_response', 'Unexpected Cloudflare Registrar list');
  }
  const items = body.result.map((item) => ({
    fqdn: String(item.domain_name ?? ''),
    expiresAt: typeof item.expires_at === 'string' ? item.expires_at : undefined,
    registeredAt: typeof item.created_at === 'string' ? item.created_at : undefined,
    autoRenew: typeof item.auto_renew === 'boolean' ? item.auto_renew : undefined,
    locked: typeof item.locked === 'boolean' ? item.locked : undefined,
    status: typeof item.status === 'string' ? item.status : undefined
  }));
  const cursor = body.result_info.cursor;
  return { items, nextCursor: cursor ? cursor : undefined };
}

export function createDynadotAdapter(
  secrets: { apiKey?: string },
  config: { sandbox?: boolean },
  options: FetchOptions = {}
): RegistrarAdapter {
  const apiKey = secrets.apiKey ?? '';
  const host = config.sandbox ? 'api-sandbox.dynadot.com' : 'api.dynadot.com';
  let tldCache: { currency: string; rows: { tld: string; renew: string }[] } | null = null;
  return {
    async validate() {
      if (!apiKey) throw new RegistrarError('missing_secret', 'Dynadot requires an API key');
    },
    async listPage(cursor?: string) {
      const state = cursor ? (JSON.parse(cursor) as { page: number; prev?: string }) : { page: 1 };
      const params = new URLSearchParams({
        key: apiKey,
        command: 'list_domain',
        count_per_page: '100',
        page_index: String(state.page)
      });
      const url = `https://${host}/api3.json?${params}`;
      const { text } = await guardedFetch(url, { fetchImpl: options.fetchImpl, secrets: [apiKey] });
      const page = parseDynadotList(text);
      const first = page.items[0]?.fqdn;
      if (state.prev && first && state.prev === first) throw new RegistrarError('dynadot_pagination_stuck', 'Dynadot repeated a page');
      if (page.items.length === 100) {
        page.nextCursor = JSON.stringify({ page: state.page + 1, prev: first });
      }
      return page;
    },
    async quoteRenewals(fqdns: string[]) {
      if (!tldCache) {
        const params = new URLSearchParams({ key: apiKey, command: 'tld_price', currency: 'USD' });
        const { text } = await guardedFetch(`https://${host}/api3.json?${params}`, {
          fetchImpl: options.fetchImpl,
          secrets: [apiKey]
        });
        tldCache = parseDynadotTldPrices(text);
      }
      const observedAt = new Date().toISOString();
      return fqdns.map((fqdn) => {
        const labels = fqdn.toLowerCase().split('.');
        let row: { tld: string; renew: string } | undefined;
        for (let index = 1; index < labels.length && !row; index += 1) {
          const candidate = labels.slice(index).join('.');
          row = tldCache?.rows.find((item) => item.tld.toLowerCase() === candidate);
        }
        if (!row || !tldCache) return { fqdn, quote: null };
        const minor = decimalToMinor(row.renew, tldCache.currency);
        if (minor == null) return { fqdn, quote: null };
        const quote: Quote = { minor, currency: tldCache.currency, years: 1, kind: 'tld_list', observedAt };
        return { fqdn, quote };
      });
    }
  };
}

export function parseDynadotList(text: string): Page {
  const body = parseJson(text);
  const response = body.ListDomainInfoResponse;
  if (!response || response.ResponseCode !== 0 || !Array.isArray(response.MainDomains)) {
    throw new RegistrarError('bad_response', 'Unexpected Dynadot list');
  }
  const items = response.MainDomains.map((item: Record<string, unknown>) => {
    const locked = yesNo(item.Locked);
    return {
      fqdn: String(item.Name ?? ''),
      expiresAt: typeof item.Expiration === 'string' ? unixMsToIso(item.Expiration) ?? undefined : undefined,
      registeredAt: typeof item.Registration === 'string' ? unixMsToIso(item.Registration) ?? undefined : undefined,
      locked,
      status: typeof item.Status === 'string' ? item.Status : undefined
    };
  });
  return { items };
}

export function parseDynadotTldPrices(text: string): { currency: string; rows: { tld: string; renew: string }[] } {
  const body = parseJson(text);
  const response = body.TldPriceResponse;
  if (!response || response.ResponseCode !== 0 || !Array.isArray(response.TldPrice) || typeof response.Currency !== 'string') {
    throw new RegistrarError('bad_response', 'Unexpected Dynadot TLD prices');
  }
  const rows = response.TldPrice.flatMap((item: { Tld?: unknown; Price?: { Unit?: unknown; Renew?: unknown } }) => {
    if (item?.Price?.Unit !== '(Price/1 year)' || typeof item.Price.Renew !== 'string' || typeof item.Tld !== 'string') return [];
    return [{ tld: item.Tld, renew: item.Price.Renew }];
  });
  return { currency: response.Currency, rows };
}

export function createNamecheapAdapter(
  secrets: { apiUser?: string; apiKey?: string; userName?: string },
  config: { fixedEgressIp?: string },
  options: FetchOptions = {}
): RegistrarAdapter {
  const apiUser = secrets.apiUser ?? '';
  const apiKey = secrets.apiKey ?? '';
  const userName = secrets.userName ?? '';
  const clientIp = config.fixedEgressIp ?? '';
  return {
    async validate() {
      if (!clientIp) {
        throw new RegistrarError(
          'namecheap_fixed_ip_required',
          'Namecheap requires a whitelisted IPv4. Workers egress is not a fixed address; use CSV unless NAMECHEAP_EGRESS_IP is set. A live connection from this app is still unverified.'
        );
      }
      if (!apiUser || !apiKey || !userName) throw new RegistrarError('missing_secret', 'Namecheap credentials are incomplete');
    },
    async listPage(cursor?: string) {
      await this.validate();
      const page = cursor ? Number(cursor) : 1;
      const params = new URLSearchParams({
        ApiUser: apiUser,
        ApiKey: apiKey,
        UserName: userName,
        ClientIp: clientIp,
        Command: 'namecheap.domains.getList',
        Page: String(page),
        PageSize: '100',
        ListType: 'ALL'
      });
      const url = `https://api.namecheap.com/xml.response?${params}`;
      const { text } = await guardedFetch(url, { fetchImpl: options.fetchImpl, secrets: [apiKey, apiUser, userName] });
      return parseNamecheapList(text, page);
    }
  };
}

export function parseNamecheapList(xml: string, page: number): Page {
  const status = /<ApiResponse\b[^>]*\bStatus="([^"]+)"/.exec(xml)?.[1];
  if (status !== 'OK') {
    const number = /<Error\b[^>]*\bNumber="([^"]+)"/.exec(xml)?.[1] ?? 'unknown';
    throw new RegistrarError('namecheap_error', `Namecheap returned status ${status ?? 'missing'} (${number})`);
  }
  const items: SnapshotLike[] = [];
  for (const match of xml.matchAll(/<Domain\b([^>]*)\/>/g)) {
    const attrs = attributes(match[1]);
    const expired = boolAttr(attrs.IsExpired);
    items.push({
      fqdn: attrs.Name ?? '',
      providerId: attrs.ID,
      registeredAt: attrs.Created ? parseUsDate(attrs.Created) ?? undefined : undefined,
      expiryDateOnly: attrs.Expires ? parseUsDate(attrs.Expires) ?? undefined : undefined,
      autoRenew: boolAttr(attrs.AutoRenew),
      locked: boolAttr(attrs.IsLocked),
      status: expired === undefined ? undefined : expired ? 'expired' : 'active'
    });
  }
  const total = Number(/<TotalItems>(\d+)<\/TotalItems>/.exec(xml)?.[1] ?? '0');
  const pageSize = Number(/<PageSize>(\d+)<\/PageSize>/.exec(xml)?.[1] ?? '100');
  const next = items.length === pageSize || total > page * pageSize ? String(page + 1) : undefined;
  return { items, nextCursor: next };
}

export function createAdapter(
  provider: string,
  config: Record<string, unknown>,
  secrets: Record<string, string>,
  options: FetchOptions = {}
): RegistrarAdapter {
  if (provider === 'spaceship') return createSpaceshipAdapter(secrets, options);
  if (provider === 'cloudflare') return createCloudflareAdapter(secrets, { accountId: stringConfig(config.accountId) }, options);
  if (provider === 'dynadot') return createDynadotAdapter(secrets, { sandbox: config.sandbox === true }, options);
  if (provider === 'namecheap') return createNamecheapAdapter(secrets, { fixedEgressIp: stringConfig(config.fixedEgressIp) }, options);
  throw new RegistrarError('import_only', `${provider} is imported from a file and has no read API in this app`);
}

/** Namecheap's ClientIp comes only from the operator env, never from stored connection config. */
export function openAdapter(
  provider: string,
  config: Record<string, unknown>,
  secrets: Record<string, string>,
  options: FetchOptions & { namecheapEgressIp?: string } = {}
): RegistrarAdapter {
  const next: Record<string, unknown> = { ...config };
  delete next.fixedEgressIp;
  if (provider === 'namecheap' && options.namecheapEgressIp) next.fixedEgressIp = options.namecheapEgressIp;
  return createAdapter(provider, next, secrets, options);
}

function stringConfig(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function yesNo(value: unknown): boolean | undefined {
  if (value === 'yes') return true;
  if (value === 'no') return false;
  return undefined;
}

function boolAttr(value: string | undefined): boolean | undefined {
  if (!value) return undefined;
  if (value.toLowerCase() === 'true') return true;
  if (value.toLowerCase() === 'false') return false;
  return undefined;
}

function attributes(source: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of source.matchAll(/([A-Za-z0-9_]+)="([^"]*)"/g)) result[match[1]] = match[2];
  return result;
}

function parseJson(text: string): JsonRecord {
  try {
    const value = JSON.parse(text) as unknown;
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('shape');
    return value as JsonRecord;
  } catch {
    throw new RegistrarError('bad_response', 'Registrar returned invalid JSON');
  }
}

type JsonRecord = { [key: string]: any };
