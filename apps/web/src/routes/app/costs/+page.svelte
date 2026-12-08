<script lang="ts">
  import { explain, t } from '#lib/i18n';
  import { api } from '#lib/client/http';
  let { data } = $props();
  let message = $state('');

  async function saveRate(event: SubmitEvent) {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    message = '';
    try {
      await api('/api/fx', {
        base: form.get('base'),
        quote: form.get('quote'),
        numerator: Number(form.get('numerator')),
        denominator: Number(form.get('denominator'))
      });
      location.reload();
    } catch (error) {
      message = explain(data.locale, error instanceof Error ? error.message : 'error');
    }
  }
</script>

<svelte:head><title>{t(data.locale, 'costs')} · DomainHome</title></svelte:head>
<h1>{t(data.locale, 'costs')}</h1>
<p class="muted">{t(data.locale, 'notInvoice')}</p>
{#if message}<p class="error" role="alert">{message}</p>{/if}
<div class="card table-wrap">
  <table>
    <thead><tr><th>{t(data.locale, 'domains')}</th><th>{t(data.locale, 'annual')}</th><th>{t(data.locale, 'kind')}</th></tr></thead>
    <tbody>
      {#each data.rows as domain}
        <tr>
          <td><a href="/app/domains/{domain.id}">{domain.fqdn}</a></td>
          <td>{domain.annualLabel || t(data.locale, 'noPrices')}{#if domain.reference}<div class="muted">{t(data.locale, 'referenceOnly')}: {domain.reference}</div>{/if}</td>
          <td>{domain.priceKind || t(data.locale, 'unknown')}</td>
        </tr>
      {:else}
        <tr><td colspan="3">{t(data.locale, 'noPrices')}</td></tr>
      {/each}
    </tbody>
  </table>
</div>
<form class="card stack" style="margin-top: 12px" onsubmit={saveRate}>
  <h2>{t(data.locale, 'fxRate')}</h2>
  <p class="muted">{t(data.locale, 'fxHelp')}</p>
  <div class="row">
    <label>{t(data.locale, 'currency')}<input name="quote" maxlength="3" required value="USD" /></label>
    <label>{t(data.locale, 'baseCurrency')}<input name="base" maxlength="3" required value={data.base} /></label>
    <label>{t(data.locale, 'numerator')}<input name="numerator" type="number" required value="150" /></label>
    <label>{t(data.locale, 'denominator')}<input name="denominator" type="number" required value="1" /></label>
  </div>
  {#if data.converted}<p class="muted">{t(data.locale, 'referenceOnly')}: 1 {data.converted.from} → {data.converted.numerator}/{data.converted.denominator} {data.converted.to}</p>{/if}
  <button class="btn">{t(data.locale, 'save')}</button>
</form>
