import { RegistrarError, guardedFetch } from './adapters.js';
import { normalizeDomain } from './normalize.js';

export type DnsAnswer = { type: string; data: string };
export type DnsQueryResult = {
  type: 'NS' | 'A' | 'AAAA' | 'MX';
  status: 'NOERROR' | 'NXDOMAIN' | 'SERVFAIL' | 'timeout' | 'other';
  answers: DnsAnswer[];
};

const STATUS: Record<number, DnsQueryResult['status']> = {
  0: 'NOERROR',
  2: 'SERVFAIL',
  3: 'NXDOMAIN'
};

export async function checkDns(fqdn: string, fetchImpl: typeof fetch = fetch): Promise<DnsQueryResult[]> {
  const name = normalizeDomain(fqdn).fqdn;
  const types = ['NS', 'A', 'AAAA', 'MX'] as const;
  const results: DnsQueryResult[] = [];
  for (const type of types) {
    const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`;
    try {
      const { text } = await guardedFetch(url, {
        headers: { accept: 'application/dns-json' },
        fetchImpl
      });
      const body = JSON.parse(text) as { Status?: number; Answer?: { type?: number; data?: string }[] };
      const status = STATUS[body.Status ?? -1] ?? 'other';
      const answers = Array.isArray(body.Answer)
        ? body.Answer.filter((answer) => typeof answer.data === 'string').map((answer) => ({
            type,
            data: answer.data as string
          }))
        : [];
      results.push({ type, status, answers });
    } catch (error) {
      if (error instanceof RegistrarError && error.code === 'timeout') {
        results.push({ type, status: 'timeout', answers: [] });
        continue;
      }
      throw error;
    }
  }
  return results;
}
