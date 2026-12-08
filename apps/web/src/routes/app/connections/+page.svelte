<script lang="ts">
  import { explain, t } from '#lib/i18n';
  import { api } from '#lib/client/http';
  let { data } = $props();
  let provider = $state('spaceship');
  let label = $state('');
  let accountId = $state('');
  let sandbox = $state(false);
  let apiKey = $state('');
  let apiSecret = $state('');
  let apiToken = $state('');
  let apiUser = $state('');
  let userName = $state('');
  let message = $state('');
  let warnings = $state<string[]>([]);
  let busy = $state('');

  const warningText = $derived<Record<string, string>>({
    cloudflare_writes: t(data.locale, 'warningCloudflare'),
    namecheap_egress: t(data.locale, 'warningNamecheap'),
    dynadot_api3: t(data.locale, 'warningDynadot'),
    spaceship_unverified: t(data.locale, 'warningSpaceship'),
    import_only: t(data.locale, 'warningOnamae')
  });

  async function create(event: SubmitEvent) {
    event.preventDefault();
    message = '';
    try {
      const result = await api<{ warnings: string[] }>('/api/connections', {
        provider,
        label,
        accountId,
        sandbox,
        secrets: { apiKey, apiSecret, apiToken, apiUser, userName }
      });
      warnings = result.warnings;
      location.reload();
    } catch (error) {
      message = explain(data.locale, error instanceof Error ? error.message : 'error');
    }
  }

  async function sync(id: string) {
    busy = id;
    message = '';
    try {
      for (let step = 0; step < 8; step += 1) {
        const job = await api<{ status: string; error: string | null }>(`/api/connections/${id}/sync`);
        if (job.status === 'succeeded' || job.status === 'failed' || job.status === 'partial') break;
      }
      location.reload();
    } catch (error) {
      message = explain(data.locale, error instanceof Error ? error.message : 'error');
    } finally {
      busy = '';
    }
  }

  async function disconnect(id: string) {
    if (!confirm(t(data.locale, 'disconnectConfirm'))) return;
    await api(`/api/connections/${id}/disconnect`, { confirm: true });
    location.reload();
  }
</script>

<svelte:head><title>{t(data.locale, 'registrars')} · DomainHome</title></svelte:head>
<h1>{t(data.locale, 'registrars')}</h1>
<p class="notice">{t(data.locale, 'liveUnverified')}</p>
{#if message}<p class="error" role="alert">{message}</p>{/if}
<div class="stack">
  {#each data.connections as connection}
    <article class="card">
      <div class="row">
        <h2>{connection.label}</h2>
        <span class="badge">{connection.provider}</span>
        <span class="badge {connection.enabled ? 'ok' : 'warn'}">{connection.enabled ? t(data.locale, 'enabled') : t(data.locale, 'disabled')}</span>
        {#if connection.job}<span class="badge">{connection.job.status}</span>{/if}
      </div>
      <p class="muted">{t(data.locale, 'count')}: {connection.domains} · {t(data.locale, 'lastSuccess')}: {connection.lastSuccessLabel || t(data.locale, 'never')}</p>
      <p class="muted">{warningText[connection.provider === 'onamae' || connection.provider === 'csv' ? 'import_only' : connection.provider === 'cloudflare' ? 'cloudflare_writes' : connection.provider === 'namecheap' ? 'namecheap_egress' : connection.provider === 'dynadot' ? 'dynadot_api3' : 'spaceship_unverified']}</p>
      <div class="row">
        {#if connection.provider !== 'onamae' && connection.provider !== 'csv' && connection.enabled}
          <button class="btn primary" disabled={busy === connection.id} onclick={() => sync(connection.id)}>{busy === connection.id ? t(data.locale, 'working') : t(data.locale, 'syncNow')}</button>
        {/if}
        <button class="btn danger" onclick={() => disconnect(connection.id)}>{t(data.locale, 'disconnect')}</button>
      </div>
    </article>
  {:else}
    <p class="muted">{t(data.locale, 'none')}</p>
  {/each}
</div>
<form class="card stack" style="margin-top: 16px" onsubmit={create}>
  <h2>{t(data.locale, 'createConnection')}</h2>
  <p class="muted">{t(data.locale, 'secretsHidden')}</p>
  <label>{t(data.locale, 'provider')}
    <select bind:value={provider}>
      {#each ['spaceship', 'dynadot', 'cloudflare', 'namecheap', 'onamae', 'csv'] as item}<option>{item}</option>{/each}
    </select>
  </label>
  <label>{t(data.locale, 'label')}<input bind:value={label} required maxlength="80" /></label>
  {#if provider === 'cloudflare'}<label>{t(data.locale, 'accountId')}<input bind:value={accountId} required pattern={'[A-Fa-f0-9]{32}'} /></label>{/if}
  {#if provider === 'dynadot'}<label class="row"><input type="checkbox" bind:checked={sandbox} /> {t(data.locale, 'sandbox')}</label>{/if}
  {#if provider === 'spaceship' || provider === 'dynadot' || provider === 'namecheap'}
    <label>{t(data.locale, 'apiKey')}<input type="password" bind:value={apiKey} autocomplete="off" required /></label>
  {/if}
  {#if provider === 'spaceship'}<label>{t(data.locale, 'apiSecret')}<input type="password" bind:value={apiSecret} autocomplete="off" required /></label>{/if}
  {#if provider === 'cloudflare'}<label>{t(data.locale, 'apiToken')}<input type="password" bind:value={apiToken} autocomplete="off" required /></label>{/if}
  {#if provider === 'namecheap'}
    <label>{t(data.locale, 'apiUser')}<input bind:value={apiUser} required /></label>
    <label>{t(data.locale, 'userName')}<input bind:value={userName} required /></label>
    <p class="notice">{t(data.locale, 'warningNamecheap')}</p>
  {/if}
  {#each warnings as warning}<p class="notice">{warningText[warning] || warning}</p>{/each}
  <button class="btn primary">{t(data.locale, 'save')}</button>
</form>
