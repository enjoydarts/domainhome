<script lang="ts">
  import { explain, t } from '#lib/i18n';
  import { api } from '#lib/client/http';
  let { data } = $props();
  let message = $state('');

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    message = '';
    try {
      await api('/api/settings', {
        showcase_enabled: form.get('enabled') === 'on' ? '1' : '0',
        showcase_index: form.get('index') === 'on' ? '1' : '0',
        showcase_for_sale: form.get('forSale') === 'on' ? '1' : '0',
        showcase_name: form.get('name'),
        showcase_bio: form.get('bio')
      });
      message = t(data.locale, 'saved');
    } catch (error) {
      message = explain(data.locale, error instanceof Error ? error.message : 'error');
    }
  }
</script>

<svelte:head><title>{t(data.locale, 'showcase')} · DomainHome</title></svelte:head>
<h1>{t(data.locale, 'showcase')}</h1>
<p class="muted">{t(data.locale, 'published')}: {data.publicCount}</p>
{#if message}<p role="status">{message}</p>{/if}
<form class="card stack" onsubmit={save}>
  <label class="row"><input name="enabled" type="checkbox" checked={data.settings.showcase_enabled === '1'} /> {t(data.locale, 'showcaseEnabled')}</label>
  <label class="row"><input name="index" type="checkbox" checked={data.settings.showcase_index === '1'} /> {t(data.locale, 'allowIndex')}</label>
  <label class="row"><input name="forSale" type="checkbox" checked={data.settings.showcase_for_sale === '1'} /> {t(data.locale, 'showForSale')}</label>
  <label>{t(data.locale, 'profileName')}<input name="name" value={data.settings.showcase_name} maxlength="80" /></label>
  <label>{t(data.locale, 'bio')}<textarea name="bio">{data.settings.showcase_bio}</textarea></label>
  <div class="row">
    <button class="btn primary">{t(data.locale, 'save')}</button>
    <a class="btn" href="/p">{t(data.locale, 'openPublic')}</a>
  </div>
</form>
