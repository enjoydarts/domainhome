<script lang="ts">
  import { explain, t, type MessageKey } from '#lib/i18n';
  import { api } from '#lib/client/http';
  let { data } = $props();
  let message = $state('');
  let dns = $state<{ type: string; status: string; answers: { data: string }[] }[]>([]);
  let confirmFqdn = $state('');
  const domain = $derived(data.domain);

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    message = '';
    try {
      await api(`/api/domains/${domain.id}/settings`, {
        revision: domain.revision,
        lifecycle: form.get('lifecycle'),
        notes: form.get('notes'),
        isPublic: form.get('isPublic') === 'on',
        confirmPublic: form.get('confirmPublic') === 'on',
        publicTitle: form.get('publicTitle'),
        publicDescription: form.get('publicDescription'),
        publicUrl: form.get('publicUrl'),
        publicOrder: Number(form.get('publicOrder') || 0),
        tags: String(form.get('tags') || '').split(',').map((tag) => tag.trim()).filter(Boolean),
        renewal: {
          amount: form.get('amount'),
          currency: form.get('currency'),
          years: form.get('years') ? Number(form.get('years')) : null
        }
      });
      location.reload();
    } catch (error) {
      message = explain(data.locale, error instanceof Error ? error.message : 'error');
    }
  }

  async function check() {
    message = '';
    try {
      const result = await api<{ results: typeof dns }>(`/api/domains/${domain.id}/dns`);
      dns = result.results;
    } catch (error) {
      message = explain(data.locale, error instanceof Error ? error.message : 'error');
    }
  }

  async function removeDomain(event: SubmitEvent) {
    event.preventDefault();
    message = '';
    try {
      await api(`/api/domains/${domain.id}/delete`, { confirm: true, fqdn: confirmFqdn });
      location.href = '/app/domains';
    } catch (error) {
      message = explain(data.locale, error instanceof Error ? error.message : 'error');
    }
  }
</script>

<svelte:head><title>{domain.fqdn} · DomainHome</title></svelte:head>
<p><a href="/app/domains">{t(data.locale, 'back')}</a></p>
<h1>{domain.unicode_name || domain.fqdn}</h1>
{#if domain.unicode_name}<p class="muted">{domain.fqdn}</p>{/if}
{#if message}<p class="error" role="alert">{message}</p>{/if}
<div class="grid">
  <section class="card stack">
    <h2>{t(data.locale, 'status')}</h2>
    <p>{t(data.locale, 'expiry')}: {domain.expiryLabel || t(data.locale, 'unknown')}</p>
    <p>{domain.auto_renew == null ? t(data.locale, 'autoRenewUnknown') : domain.auto_renew ? t(data.locale, 'autoRenewOn') : t(data.locale, 'autoRenewOff')}</p>
    <p>{t(data.locale, 'locked')}: {domain.locked == null ? t(data.locale, 'unknown') : domain.locked ? t(data.locale, 'yes') : t(data.locale, 'no')}</p>
    <p>{t(data.locale, 'providerStatus')}: {domain.provider_status || t(data.locale, 'unknown')}</p>
    <p>{t(data.locale, 'registrar')}: {domain.label || t(data.locale, 'none')}</p>
  </section>
  <section class="card">
    <h2>{t(data.locale, 'nameservers')}</h2>
    {#each data.observations as observation}
      <p class="muted">{observation.label} · {observation.lastSeenLabel}</p>
      {#if observation.nameservers.length === 0}<p>{t(data.locale, 'unknown')}</p>{/if}
      <ul>{#each observation.nameservers as host}<li>{host}</li>{/each}</ul>
      {#if observation.missing_since}<p class="badge warn">{t(data.locale, 'missingCandidate')} {observation.missingLabel}</p>{/if}
    {/each}
    <button class="btn" type="button" onclick={check}>{t(data.locale, 'dnsCheck')}</button>
    {#if dns.length}
      <h3>{t(data.locale, 'dnsResults')}</h3>
      <ul>{#each dns as row}<li>{row.type}: {row.status} {row.answers.map((answer) => answer.data).join(', ')}</li>{/each}</ul>
    {/if}
  </section>
</div>
<section class="card" style="margin-top: 12px">
  <h2>{t(data.locale, 'prices')}</h2>
  <p class="muted">{t(data.locale, 'notInvoice')}</p>
  <table>
    <thead><tr><th>{t(data.locale, 'kind')}</th><th>{t(data.locale, 'amount')}</th><th>{t(data.locale, 'years')}</th><th>{t(data.locale, 'observed')}</th></tr></thead>
    <tbody>
      {#each data.prices as price}
        <tr>
          <td>{price.kind}</td>
          <td>{price.amountLabel}</td>
          <td>{price.period_years ?? t(data.locale, 'unknown')}</td>
          <td>{price.observedLabel}</td>
        </tr>
      {:else}
        <tr><td colspan="4">{t(data.locale, 'noPrices')}</td></tr>
      {/each}
    </tbody>
  </table>
</section>
<form class="card stack" style="margin-top: 12px" onsubmit={save}>
  <h2>{t(data.locale, 'settings')}</h2>
  <label>{t(data.locale, 'lifecycle')}
    <select name="lifecycle">
      {#each ['active', 'development', 'held', 'for_sale', 'archived'] as life}
        <option value={life} selected={domain.lifecycle === life}>{t(data.locale, life as MessageKey)}</option>
      {/each}
    </select>
  </label>
  <label>{t(data.locale, 'notes')}<textarea name="notes">{domain.notes}</textarea></label>
  <label>{t(data.locale, 'tags')}<input name="tags" value={domain.tags.join(', ')} /></label>
  <label>{t(data.locale, 'publicTitle')}<input name="publicTitle" value={domain.public_title ?? ''} /></label>
  <label>{t(data.locale, 'publicDescription')}<textarea name="publicDescription">{domain.public_description ?? ''}</textarea></label>
  <label>{t(data.locale, 'publicUrl')}<input name="publicUrl" value={domain.public_url ?? ''} /></label>
  <label>{t(data.locale, 'publicOrder')}<input name="publicOrder" type="number" min="0" value={domain.public_order} /></label>
  <label class="row"><input name="isPublic" type="checkbox" checked={domain.is_public === 1} /> {t(data.locale, 'isPublic')}</label>
  <label class="row"><input name="confirmPublic" type="checkbox" /> {t(data.locale, 'confirmPublic')}</label>
  <div class="row">
    <label>{t(data.locale, 'amount')}<input name="amount" inputmode="decimal" /></label>
    <label>{t(data.locale, 'currency')}<input name="currency" maxlength="3" /></label>
    <label>{t(data.locale, 'years')}<input name="years" type="number" min="1" max="10" /></label>
  </div>
  <button class="btn primary">{t(data.locale, 'save')}</button>
</form>
<section class="card" style="margin-top: 12px">
  <h2>{t(data.locale, 'history')}</h2>
  <ul>{#each data.events as event}<li>{event.createdLabel} · {event.kind}</li>{:else}<li class="muted">{t(data.locale, 'none')}</li>{/each}</ul>
</section>
<form class="card stack" style="margin-top: 12px" onsubmit={removeDomain}>
  <h2>{t(data.locale, 'deleteDomain')}</h2>
  <label>{t(data.locale, 'typeFqdn')}<input bind:value={confirmFqdn} autocomplete="off" /></label>
  <button class="btn danger">{t(data.locale, 'deleteDomain')}</button>
</form>
