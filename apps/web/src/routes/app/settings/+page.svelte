<script lang="ts">
  import { startRegistration } from '@simplewebauthn/browser';
  import { explain, t } from '#lib/i18n';
  import { api } from '#lib/client/http';
  let { data } = $props();
  let message = $state('');
  let codes = $state<string[]>([]);

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    message = '';
    try {
      await api('/api/settings', {
        locale: form.get('locale'),
        theme: form.get('theme'),
        time_zone: form.get('timeZone'),
        base_currency: form.get('currency'),
        thresholds: form.get('thresholds')
      });
      location.reload();
    } catch (error) {
      message = explain(data.locale, error instanceof Error ? error.message : 'error');
    }
  }

  async function passkey() {
    message = '';
    try {
      const issued = await api<{ options: Parameters<typeof startRegistration>[0]['optionsJSON'] }>('/api/auth/passkey/options');
      const response = await startRegistration({ optionsJSON: issued.options });
      await api('/api/auth/passkey/verify', { challenge: issued.options.challenge, response });
      message = t(data.locale, 'saved');
    } catch (error) {
      message = explain(data.locale, error instanceof Error ? error.message : 'error');
    }
  }

  async function recovery() {
    const result = await api<{ recoveryCodes: string[] }>('/api/recovery');
    codes = result.recoveryCodes;
  }
</script>

<svelte:head><title>{t(data.locale, 'settings')} · DomainHome</title></svelte:head>
<h1>{t(data.locale, 'settings')}</h1>
<p class="notice">{t(data.locale, 'freeTier')}</p>
{#if message}<p role="status">{message}</p>{/if}
<form class="card stack" onsubmit={save}>
  <label>{t(data.locale, 'language')}
    <select name="locale"><option value="ja" selected={data.settings.locale === 'ja'}>日本語</option><option value="en" selected={data.settings.locale === 'en'}>English</option></select>
  </label>
  <label>{t(data.locale, 'theme')}
    <select name="theme">
      <option value="system" selected={data.settings.theme === 'system'}>{t(data.locale, 'system')}</option>
      <option value="light" selected={data.settings.theme === 'light'}>{t(data.locale, 'light')}</option>
      <option value="dark" selected={data.settings.theme === 'dark'}>{t(data.locale, 'dark')}</option>
    </select>
  </label>
  <label>{t(data.locale, 'timeZone')}<input name="timeZone" value={data.settings.time_zone} /></label>
  <label>{t(data.locale, 'baseCurrency')}<input name="currency" maxlength="3" value={data.settings.base_currency} /></label>
  <label>{t(data.locale, 'thresholds')}<input name="thresholds" value={data.settings.thresholds} /></label>
  <button class="btn primary">{t(data.locale, 'save')}</button>
</form>
<section class="card stack" style="margin-top: 12px">
  <h2>{t(data.locale, 'passkey')}</h2>
  <button class="btn" onclick={passkey}>{t(data.locale, 'addPasskey')}</button>
  <button class="btn" onclick={recovery}>{t(data.locale, 'regenerateRecovery')}</button>
  {#if codes.length}
    <p>{t(data.locale, 'recoveryOnce')}</p>
    <ul class="codes">{#each codes as code}<li>{code}</li>{/each}</ul>
  {/if}
</section>
<section class="card stack" style="margin-top: 12px">
  <h2>{t(data.locale, 'exportJson')}</h2>
  <p class="muted">{t(data.locale, 'backupNote')}</p>
  <div class="row">
    <a class="btn" href="/api/export">{t(data.locale, 'exportJson')}</a>
    <a class="btn" href="/api/export?format=csv">{t(data.locale, 'exportCsv')}</a>
  </div>
</section>
