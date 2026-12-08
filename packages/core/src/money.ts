const ZERO_DECIMAL = new Set([
  'BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF'
]);
const THREE_DECIMAL = new Set(['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']);

export function currencyExponent(currency: string): number | null {
  const code = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return null;
  if (ZERO_DECIMAL.has(code)) return 0;
  if (THREE_DECIMAL.has(code)) return 3;
  return 2;
}

export function decimalToMinor(amount: string, currency: string): number | null {
  const exponent = currencyExponent(currency);
  if (exponent === null) return null;
  const match = /^(\d+)(?:\.(\d+))?$/.exec(amount.trim());
  if (!match) return null;
  const fraction = match[2] ?? '';
  if (fraction.length > exponent) return null;
  const minor = Number(match[1] + fraction.padEnd(exponent, '0'));
  if (!Number.isSafeInteger(minor)) return null;
  return minor;
}

export function annualMinor(amountMinor: number, years: number | null | undefined): number | null {
  if (years == null || years < 1) return null;
  if (!Number.isInteger(amountMinor) || amountMinor < 0) return null;
  if (amountMinor % years !== 0) return null;
  return amountMinor / years;
}

export function formatMinor(amountMinor: number, currency: string, locale: string): string {
  const exponent = currencyExponent(currency);
  const code = currency.toUpperCase();
  if (exponent === null) return `${amountMinor} ${code}`;
  try {
    const major = amountMinor / 10 ** exponent;
    return new Intl.NumberFormat(locale, { style: 'currency', currency: code }).format(major);
  } catch {
    return `${amountMinor} ${code}`;
  }
}

export type MoneyTotal = { currency: string; minor: number };

export function sumAnnual(
  rows: { amountMinor: number; currency: string; years: number | null }[]
): { totals: MoneyTotal[]; excluded: number } {
  const buckets = new Map<string, number>();
  let excluded = 0;
  for (const row of rows) {
    const annual = annualMinor(row.amountMinor, row.years);
    if (annual == null || currencyExponent(row.currency) === null) {
      excluded += 1;
      continue;
    }
    const code = row.currency.toUpperCase();
    buckets.set(code, (buckets.get(code) ?? 0) + annual);
  }
  return {
    totals: [...buckets.entries()].map(([currency, minor]) => ({ currency, minor })).sort((a, b) => a.currency.localeCompare(b.currency)),
    excluded
  };
}

/** Reference conversion. 1 base-currency major unit = numerator/denominator quote-currency major units. */
export function convertMinor(
  amountMinor: number,
  fromCurrency: string,
  toCurrency: string,
  numerator: number,
  denominator: number
): number | null {
  const fromExp = currencyExponent(fromCurrency);
  const toExp = currencyExponent(toCurrency);
  if (fromExp === null || toExp === null) return null;
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator) || denominator === 0) return null;
  const value = (amountMinor * numerator * 10 ** toExp) / (10 ** fromExp * denominator);
  if (!Number.isFinite(value)) return null;
  return Math.round(value);
}
