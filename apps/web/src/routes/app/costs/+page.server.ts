import { convertMinor, formatMinor } from '@domainhome/core';
import { localeTag } from '#lib/i18n';
import { database } from '#lib/server/env';
import { costReport } from '#lib/server/queries';
import { readSettings } from '#lib/server/settings';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const db = database();
  const settings = await readSettings(db);
  const report = await costReport(db, settings, locals.locale);
  const rate = report.rates[0];
  const tag = localeTag(locals.locale);
  const rows = report.rows.map((domain) => {
    let reference = '';
    if (rate && domain.annualMinor != null && domain.currency === rate.quote_currency) {
      const converted = convertMinor(domain.annualMinor, domain.currency, rate.base_currency, rate.rate_numerator, rate.rate_denominator);
      if (converted != null) reference = formatMinor(converted, rate.base_currency, tag);
    }
    return { id: domain.id, fqdn: domain.fqdn, annualLabel: domain.annualLabel, priceKind: domain.priceKind, reference };
  });
  return { locale: locals.locale, rows, rates: report.rates, base: report.base, tag, converted: rate ? { from: rate.quote_currency, to: rate.base_currency, numerator: rate.rate_numerator, denominator: rate.rate_denominator, sample: formatMinor(convertMinor(100, rate.quote_currency, rate.base_currency, rate.rate_numerator, rate.rate_denominator) ?? 0, rate.base_currency, tag) } : null };
};
