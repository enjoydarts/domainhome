<script lang="ts">
  import { t } from '#lib/i18n';
  let { data } = $props();
</script>

<svelte:head><title>{t(data.locale, 'overview')} · DomainHome</title></svelte:head>
<h1>{t(data.locale, 'overview')}</h1>
<p class="notice">{t(data.locale, 'freeTier')}</p>
<section class="grid metrics" aria-label={t(data.locale, 'overview')}>
  <article class="card metric"><span class="muted">{t(data.locale, 'heldCount')}</span><strong>{data.held}</strong></article>
  <article class="card metric"><span class="muted">{t(data.locale, 'expiring')}</span><strong>{data.expiring}</strong></article>
  <article class="card metric"><span class="muted">{t(data.locale, 'published')}</span><strong>{data.published}</strong></article>
  <article class="card metric">
    <span class="muted">{t(data.locale, 'annualEstimate')}</span>
    <strong>{data.totals.length ? data.totals.join(' · ') : t(data.locale, 'unknown')}</strong>
    <span class="muted">{t(data.locale, 'notInvoice')} · {t(data.locale, 'unknown')} {data.excluded}</span>
  </article>
</section>
{#if data.held === 0}
  <section class="card stack">
    <h2>{t(data.locale, 'emptyTitle')}</h2>
    <p>{t(data.locale, 'emptyBody')}</p>
    <div class="row">
      <a class="btn primary" href="/app/connections">{t(data.locale, 'connectCta')}</a>
      <a class="btn" href="/app/import">{t(data.locale, 'importCta')}</a>
    </div>
  </section>
{:else}
  <div class="grid">
    <section class="card">
      <h2>{t(data.locale, 'nextRenewals')}</h2>
      <table>
        <thead><tr><th>{t(data.locale, 'domains')}</th><th>{t(data.locale, 'expiry')}</th><th>{t(data.locale, 'days')}</th></tr></thead>
        <tbody>
          {#each data.upcoming as domain}
            <tr>
              <td><a href="/app/domains/{domain.id}">{domain.unicode_name || domain.fqdn}</a></td>
              <td>{domain.expiryLabel || t(data.locale, 'unknown')}</td>
              <td>{domain.days ?? t(data.locale, 'unknown')}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </section>
    <section class="card">
      <h2>{t(data.locale, 'byRegistrar')}</h2>
      <table>
        <thead><tr><th>{t(data.locale, 'registrar')}</th><th>{t(data.locale, 'count')}</th></tr></thead>
        <tbody>{#each data.byRegistrar as row}<tr><td>{row.name}</td><td>{row.count}</td></tr>{/each}</tbody>
      </table>
    </section>
    <section class="card">
      <h2>{t(data.locale, 'bySuffix')}</h2>
      <table>
        <thead><tr><th>{t(data.locale, 'suffix')}</th><th>{t(data.locale, 'count')}</th></tr></thead>
        <tbody>{#each data.bySuffix as row}<tr><td>{row.name}</td><td>{row.count}</td></tr>{/each}</tbody>
      </table>
    </section>
    <section class="card">
      <h2>{t(data.locale, 'byMonth')}</h2>
      <table>
        <thead><tr><th>{t(data.locale, 'expiry')}</th><th>{t(data.locale, 'count')}</th></tr></thead>
        <tbody>{#each data.byMonth as row}<tr><td>{row.name}</td><td>{row.count}</td></tr>{/each}</tbody>
      </table>
    </section>
  </div>
  <section class="card" style="margin-top: 12px">
    <h2>{t(data.locale, 'recentSync')}</h2>
    {#if data.jobs.length === 0}<p class="muted">{t(data.locale, 'none')}</p>{/if}
    <ul>
      {#each data.jobs as job}
        <li>{job.label || t(data.locale, 'job')} · {job.status}{#if job.error_code} · {job.error_code}{/if} · {job.finishedLabel}</li>
      {/each}
    </ul>
  </section>
{/if}
