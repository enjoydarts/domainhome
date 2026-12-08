import { PUBLIC_DOMAIN_SQL, showcaseVisible, toPublicDomain, type Executor, type PublicDomain } from '@domainhome/core';

export async function publicDomains(db: Executor, showForSale: boolean): Promise<PublicDomain[]> {
  const rows = await db.all<{
    fqdn: string;
    unicode_name: string | null;
    public_title: string | null;
    public_description: string | null;
    public_url: string | null;
    lifecycle: string | null;
  }>(PUBLIC_DOMAIN_SQL);
  return rows.map((row) => toPublicDomain(row, showForSale));
}

export function showcaseOpen(enabled: string): boolean {
  return showcaseVisible({ enabled: enabled === '1' });
}
