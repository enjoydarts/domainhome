import { domainToASCII, domainToUnicode } from 'node:url';
import { parse } from 'tldts';

export type NormalizedName = {
  fqdn: string;
  unicode: string | null;
  suffix: string | null;
};

export class DomainNameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainNameError';
  }
}

const HOST =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))+$/;

export function normalizeDomain(input: string): NormalizedName {
  const raw = input.normalize('NFKC').trim().replace(/\.+$/, '').toLowerCase();
  if (!raw) throw new DomainNameError('empty');
  if (/[\s/*@:\\]/.test(raw) || raw.includes('..')) throw new DomainNameError('rejected');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(raw)) throw new DomainNameError('ip');
  const ascii = domainToASCII(raw).replace(/\.+$/, '').toLowerCase();
  if (!ascii || !HOST.test(ascii)) throw new DomainNameError('invalid');
  const unicodeValue = domainToUnicode(ascii);
  const unicode = unicodeValue && unicodeValue.toLowerCase() !== ascii ? unicodeValue : null;
  const parsed = parse(ascii, { allowPrivateDomains: false });
  const suffix = parsed.isIcann && parsed.publicSuffix ? parsed.publicSuffix : null;
  return { fqdn: ascii, unicode, suffix };
}

export function validYmd(ymd: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return ymd;
}

export function parseIsoDateOnly(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  return validYmd(`${match[1]}-${match[2]}-${match[3]}`);
}

export function parseSlashDate(value: string): string | null {
  const match = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(value.trim());
  if (!match) return null;
  return validYmd(`${match[1]}-${match[2]}-${match[3]}`);
}

export function parseUsDate(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  return validYmd(`${match[3]}-${match[1]}-${match[2]}`);
}

/** Parse a timestamp the API actually sent. Date-only strings are rejected. */
export function parseTimestamp(value: string): string | null {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(trimmed)) return null;
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function unixMsToIso(value: string): string | null {
  if (!/^\d+$/.test(value)) return null;
  const ms = Number(value);
  if (!Number.isSafeInteger(ms)) return null;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}
