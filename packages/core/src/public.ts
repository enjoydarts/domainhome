export const PUBLIC_DOMAIN_SQL =
  'SELECT fqdn, unicode_name, public_title, public_description, public_url, lifecycle FROM domains WHERE is_public = 1 ORDER BY public_order, fqdn';

export type PublicDomain = {
  fqdn: string;
  unicodeName: string | null;
  title: string | null;
  description: string | null;
  url: string | null;
  forSale: boolean;
};

export function sanitizePublicUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  return url.toString();
}

export function toPublicDomain(
  row: {
    fqdn: string;
    unicode_name?: string | null;
    unicodeName?: string | null;
    public_title?: string | null;
    publicTitle?: string | null;
    public_description?: string | null;
    publicDescription?: string | null;
    public_url?: string | null;
    publicUrl?: string | null;
    lifecycle?: string | null;
  },
  showForSale: boolean
): PublicDomain {
  return {
    fqdn: row.fqdn,
    unicodeName: row.unicode_name ?? row.unicodeName ?? null,
    title: row.public_title ?? row.publicTitle ?? null,
    description: row.public_description ?? row.publicDescription ?? null,
    url: sanitizePublicUrl(row.public_url ?? row.publicUrl),
    forSale: Boolean(showForSale && row.lifecycle === 'for_sale')
  };
}

export function showcaseVisible(settings: { enabled: boolean }): boolean {
  return settings.enabled;
}
