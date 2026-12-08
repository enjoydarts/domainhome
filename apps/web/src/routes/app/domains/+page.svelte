<script lang="ts">
  import { t, type MessageKey } from '#lib/i18n';
  let { data } = $props();
  function href(page: number): string {
    const params = new URLSearchParams();
    if (data.q) params.set('q', data.q);
    if (data.provider) params.set('provider', data.provider);
    if (data.lifecycle) params.set('lifecycle', data.lifecycle);
    if (data.visibility) params.set('public', data.visibility);
    if (data.expiry) params.set('expiry', data.expiry);
    if (data.sort !== 'fqdn') params.set('sort', data.sort);
    if (page > 1) params.set('page', String(page));
    const query = params.toString();
    return query ? `/app/domains?${query}` : '/app/domains';
  }
</script>

<svelte:head><title>{t(data.locale, 'domains')} · DomainHome</title></svelte:head>
<h1>{t(data.locale, 'domains')}</h1>
<form class="filters" method="get">
  <select name="provider" aria-label={t(data.locale, 'registrar')}>
    <option value="">{t(data.locale, 'all')}</option>
    {#each data.providers as provider}<option selected={data.provider === provider}>{provider}</option>{/each}
  </select>
  <select name="lifecycle" aria-label={t(data.locale, 'lifecycle')}>
    <option value="">{t(data.locale, 'all')}</option>
    {#each ['active', 'development', 'held', 'for_sale', 'archived'] as life}
      <option value={life} selected={data.lifecycle === life}>{t(data.locale, life as MessageKey)}</option>
    {/each}
  </select>
  <select name="public" aria-label={t(data.locale, 'published')}>
    <option value="">{t(data.locale, 'all')}</option>
    <option value="1" selected={data.visibility === '1'}>{t(data.locale, 'on')}</option>
    <option value="0" selected={data.visibility === '0'}>{t(data.locale, 'off')}</option>
  </select>
  <select name="expiry" aria-label={t(data.locale, 'expiry')}>
    <option value="">{t(data.locale, 'all')}</option>
    <option value="30" selected={data.expiry === '30'}>{t(data.locale, 'expiring')}</option>
    <option value="expired" selected={data.expiry === 'expired'}>{t(data.locale, 'expired')}</option>
    <option value="unknown" selected={data.expiry === 'unknown'}>{t(data.locale, 'unknown')}</option>
  </select>
  <select name="sort" aria-label={t(data.locale, 'filter')}>
    <option value="fqdn" selected={data.sort === 'fqdn'}>{t(data.locale, 'domains')}</option>
    <option value="expiry" selected={data.sort === 'expiry'}>{t(data.locale, 'expiry')}</option>
  </select>
  {#if data.q}<input type="hidden" name="q" value={data.q} />{/if}
  <button class="btn">{t(data.locale, 'filter')}</button>
</form>
<p class="muted">{data.total} · {t(data.locale, 'bulkHint')}</p>
{#if data.rows.length === 0}
  <section class="card"><h2>{t(data.locale, 'emptyTitle')}</h2><p>{t(data.locale, 'emptyBody')}</p></section>
{:else}
  <div class="table-wrap card">
    <table>
      <thead>
        <tr>
          <th>{t(data.locale, 'domains')}</th>
          <th>{t(data.locale, 'registrar')}</th>
          <th>{t(data.locale, 'expiry')}</th>
          <th>{t(data.locale, 'autoRenew')}</th>
          <th>{t(data.locale, 'annual')}</th>
          <th>{t(data.locale, 'lifecycle')}</th>
          <th>{t(data.locale, 'published')}</th>
        </tr>
      </thead>
      <tbody>
        {#each data.rows as domain}
          <tr>
            <td><a href="/app/domains/{domain.id}">{domain.unicode_name || domain.fqdn}</a>{#if domain.unicode_name}<div class="muted">{domain.fqdn}</div>{/if}</td>
            <td>{domain.label || '—'}</td>
            <td>{domain.expiryLabel || t(data.locale, 'unknown')}{#if domain.days != null}<div class="muted">{domain.days} {t(data.locale, 'days')}</div>{/if}</td>
            <td>{domain.auto_renew == null ? t(data.locale, 'unknown') : domain.auto_renew ? t(data.locale, 'yes') : t(data.locale, 'no')}</td>
            <td>{domain.annualLabel || t(data.locale, 'noPrices')}</td>
            <td>{t(data.locale, domain.lifecycle as MessageKey)}</td>
            <td>{domain.is_public ? t(data.locale, 'on') : t(data.locale, 'off')}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <div class="cards">
    {#each data.rows as domain}
      <a class="card" href="/app/domains/{domain.id}">
        <strong>{domain.unicode_name || domain.fqdn}</strong>
        <div class="muted">{domain.expiryLabel || t(data.locale, 'unknown')} · {domain.label || t(data.locale, 'none')}</div>
      </a>
    {/each}
  </div>
  <div class="row" style="margin-top: 12px">
    {#if data.page > 1}<a class="btn" href={href(data.page - 1)}>{t(data.locale, 'prev')}</a>{/if}
    <span>{t(data.locale, 'page')} {data.page} / {data.pages}</span>
    {#if data.page < data.pages}<a class="btn" href={href(data.page + 1)}>{t(data.locale, 'next')}</a>{/if}
  </div>
{/if}
