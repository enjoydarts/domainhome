import { parse } from 'csv-parse/sync';
import iconv from 'iconv-lite';
import { DomainNameError, normalizeDomain, parseIsoDateOnly, parseSlashDate } from './normalize.js';

export const CSV_MAX_BYTES = 5 * 1024 * 1024;
export const CSV_MAX_ROWS = 5000;

const ONAME_NS = Array.from({ length: 13 }, (_, index) => `ネームサーバー${index + 1}`);
const ONAME_IGNORED = [
  'No',
  'WHOIS情報公開代行有無',
  'WHOIS情報不正利用制限有無',
  'WHOIS情報不正利用制限(手動)有無'
];

export type ParsedRow = {
  line: number;
  fqdn?: string;
  unicode?: string;
  suffix?: string | null;
  status?: string;
  expiryDateOnly?: string;
  registeredDate?: string;
  autoRenew?: boolean;
  locked?: boolean;
  nameservers?: string[];
  group?: string;
  notes?: string;
  renewalMinor?: number;
  currency?: string;
  renewalYears?: number;
  error?: string;
};

export type ParsedTable = {
  format: 'onamae' | 'generic' | 'text';
  rows: ParsedRow[];
  ignoredHeaders: string[];
};

type CsvRecord = { record: Record<string, string>; info: { lines: number } };

function decodeUtf8Strict(bytes: Uint8Array): string {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });
  return decoder.decode(bytes);
}

export function decodeCsvBytes(bytes: Uint8Array, encoding: 'auto' | 'utf-8' | 'cp932'): { text: string; encoding: 'utf-8' | 'cp932' } {
  if (bytes.byteLength > CSV_MAX_BYTES) throw new Error('file_too_large');
  if (encoding === 'utf-8') return { text: stripBom(decodeUtf8Strict(bytes)), encoding: 'utf-8' };
  if (encoding === 'cp932') return { text: iconv.decode(Buffer.from(bytes), 'cp932'), encoding: 'cp932' };
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: decodeUtf8Strict(bytes.subarray(3)), encoding: 'utf-8' };
  }
  try {
    return { text: decodeUtf8Strict(bytes), encoding: 'utf-8' };
  } catch {
    return { text: iconv.decode(Buffer.from(bytes), 'cp932'), encoding: 'cp932' };
  }
}

function stripBom(value: string): string {
  return value.charCodeAt(0) === 0xfeff ? value.slice(1) : value;
}

function readTable(text: string): { headers: string[]; records: CsvRecord[] } {
  const records = parse(text, {
    bom: true,
    columns: true,
    info: true,
    skip_empty_lines: true,
    relax_column_count: true
  }) as CsvRecord[];
  const headers = records.length > 0 ? Object.keys(records[0].record) : headerOnly(text);
  if (records.length > CSV_MAX_ROWS) throw new Error('too_many_rows');
  return { headers, records };
}

function headerOnly(text: string): string[] {
  const parsed = parse(text, { bom: true, skip_empty_lines: true, to_line: 1 }) as string[][];
  return parsed[0] ?? [];
}

function yn(value: string): boolean | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed === '有') return true;
  if (trimmed === '無') return false;
  throw new Error('invalid_boolean');
}

function boolWord(value: string): boolean | undefined {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return undefined;
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  throw new Error('invalid_boolean');
}

function cellDate(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return parseSlashDate(trimmed) ?? parseIsoDateOnly(trimmed) ?? undefined;
}

function pushName(row: ParsedRow, value: string, unicodeHint?: string): void {
  try {
    const name = normalizeDomain(value);
    row.fqdn = name.fqdn;
    row.suffix = name.suffix;
    if (unicodeHint) {
      const hinted = normalizeDomain(unicodeHint);
      if (hinted.fqdn !== name.fqdn) row.error = 'unicode_mismatch';
      else row.unicode = hinted.unicode ?? undefined;
    } else {
      row.unicode = name.unicode ?? undefined;
    }
  } catch (error) {
    row.error = error instanceof DomainNameError ? error.message : 'invalid_domain';
  }
}

export function parseCsv(text: string): ParsedTable {
  const { headers, records } = readTable(text);
  if (headers.includes('ドメイン名')) return parseOnamae(headers, records);
  const lower = new Map(headers.map((header) => [header.trim().toLowerCase(), header]));
  if (lower.has('domain')) return parseGeneric(lower, records);
  throw new Error('unknown_csv_format');
}

function parseOnamae(headers: string[], records: CsvRecord[]): ParsedTable {
  const ignoredHeaders = headers.filter((header) => ONAME_IGNORED.includes(header));
  const rows = records.map(({ record, info }) => {
    const row: ParsedRow = { line: info.lines };
    try {
      const domain = record['ドメイン名'] ?? '';
      const unicode = (record['ドメイン名(日本語)'] ?? '').trim();
      pushName(row, domain, unicode && unicode !== domain ? unicode : undefined);
      const expiry = (record['更新期限日'] ?? '').trim();
      if (expiry) {
        const parsed = cellDate(expiry);
        if (!parsed) row.error = row.error ?? 'invalid_date';
        else row.expiryDateOnly = parsed;
      }
      const registered = (record['登録日'] ?? '').trim();
      if (registered) {
        const parsed = cellDate(registered);
        if (!parsed) row.error = row.error ?? 'invalid_date';
        else row.registeredDate = parsed;
      }
      const status = (record['ステータス'] ?? '').trim();
      if (status) row.status = status;
      if (record['自動更新有無'] !== undefined) row.autoRenew = yn(record['自動更新有無']);
      if (record['移管ロック有無'] !== undefined) row.locked = yn(record['移管ロック有無']);
      const nameservers = ONAME_NS.map((header) => (record[header] ?? '').trim()).filter(Boolean);
      if (nameservers.length) {
        row.nameservers = nameservers.map((host) => normalizeDomain(host).fqdn);
      }
      const group = (record['グループ名'] ?? '').trim();
      if (group) row.group = group;
    } catch (error) {
      row.error = row.error ?? (error instanceof Error && error.message === 'invalid_boolean' ? 'invalid_boolean' : 'invalid_row');
    }
    return row;
  });
  markDuplicates(rows);
  return { format: 'onamae', rows, ignoredHeaders };
}

function parseGeneric(columns: Map<string, string>, records: CsvRecord[]): ParsedTable {
  const key = (name: string) => columns.get(name) ?? name;
  const rows = records.map(({ record, info }) => {
    const row: ParsedRow = { line: info.lines };
    try {
      pushName(row, record[key('domain')] ?? '');
      const expiry = (record[key('expiration_date')] ?? '').trim();
      if (expiry) {
        const parsed = parseIsoDateOnly(expiry);
        if (!parsed) row.error = row.error ?? 'invalid_date';
        else row.expiryDateOnly = parsed;
      }
      const registered = (record[key('registration_date')] ?? '').trim();
      if (registered) {
        const parsed = parseIsoDateOnly(registered);
        if (!parsed) row.error = row.error ?? 'invalid_date';
        else row.registeredDate = parsed;
      }
      if ((record[key('auto_renew')] ?? '') !== '') row.autoRenew = boolWord(record[key('auto_renew')] ?? '');
      const notes = record[key('notes')];
      if (notes !== undefined && notes !== '') row.notes = notes;
      const minorRaw = (record[key('renewal_minor')] ?? '').trim();
      const currency = (record[key('currency')] ?? '').trim().toUpperCase();
      const yearsRaw = (record[key('renewal_years')] ?? '').trim();
      if (minorRaw || currency || yearsRaw) {
        if (!/^\d+$/.test(minorRaw) || !/^[A-Z]{3}$/.test(currency)) row.error = row.error ?? 'invalid_price';
        else {
          row.renewalMinor = Number(minorRaw);
          row.currency = currency;
          if (yearsRaw) {
            if (!/^[1-9]\d*$/.test(yearsRaw)) row.error = row.error ?? 'invalid_price';
            else row.renewalYears = Number(yearsRaw);
          }
        }
      }
    } catch (error) {
      row.error = row.error ?? (error instanceof Error && error.message === 'invalid_boolean' ? 'invalid_boolean' : 'invalid_row');
    }
    return row;
  });
  markDuplicates(rows);
  return { format: 'generic', rows, ignoredHeaders: [] };
}

export function parseDomainText(text: string): ParsedTable {
  const rows: ParsedRow[] = [];
  const lines = text.split(/\r?\n/);
  if (lines.length > CSV_MAX_ROWS) throw new Error('too_many_rows');
  lines.forEach((line, index) => {
    const value = line.trim();
    if (!value) return;
    const row: ParsedRow = { line: index + 1 };
    pushName(row, value);
    rows.push(row);
  });
  markDuplicates(rows);
  return { format: 'text', rows, ignoredHeaders: [] };
}

function markDuplicates(rows: ParsedRow[]): void {
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row.fqdn || row.error) continue;
    if (seen.has(row.fqdn)) row.error = 'duplicate';
    else seen.add(row.fqdn);
  }
}

export function escapeCsvCell(value: string): string {
  const formula = /^[=+\-@\t\r]/.test(value);
  const safe = formula ? `'${value}` : value;
  if (/[",\n\r]/.test(safe) || formula) return `"${safe.replaceAll('"', '""')}"`;
  return safe;
}

export function toCsv(headers: string[], rows: string[][]): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) lines.push(row.map(escapeCsvCell).join(','));
  return `${lines.join('\n')}\n`;
}
