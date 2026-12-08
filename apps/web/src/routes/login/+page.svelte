<script lang="ts">
  import { startAuthentication } from '@simplewebauthn/browser';
  import { explain, t } from '#lib/i18n';
  import { api } from '#lib/client/http';
  let { data } = $props();
  let code = $state('');
  let message = $state('');
  let busy = $state(false);
  let recovery = $state(false);

  async function passkey() {
    busy = true;
    message = '';
    try {
      const issued = await api<{ options: Parameters<typeof startAuthentication>[0]['optionsJSON'] }>('/api/auth/login/options');
      const response = await startAuthentication({ optionsJSON: issued.options });
      await api('/api/auth/login/verify', { challenge: issued.options.challenge, response });
      location.href = '/app';
    } catch (error) {
      message = explain(data.locale, error instanceof Error ? error.message : 'auth_failed');
    } finally {
      busy = false;
    }
  }

  async function recover(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    message = '';
    try {
      await api('/api/auth/recovery', { code });
      location.href = '/app';
    } catch (error) {
      message = explain(data.locale, error instanceof Error ? error.message : 'auth_failed');
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>{t(data.locale, 'login')} · DomainHome</title></svelte:head>
<main class="auth card stack">
  <a class="brand" href="/"><img src="/icon.svg" alt="" /> DomainHome</a>
  <h1>{t(data.locale, 'login')}</h1>
  <p class="muted">{recovery ? t(data.locale, 'recoveryLead') : t(data.locale, 'loginLead')}</p>
  {#if message}<p class="error" role="alert">{message}</p>{/if}
  {#if recovery}
    <form class="stack" onsubmit={recover}>
      <label>{t(data.locale, 'recoveryCode')}<input bind:value={code} autocomplete="off" required /></label>
      <button class="btn primary" disabled={busy}>{t(data.locale, 'submit')}</button>
    </form>
  {:else}
    <button class="btn primary" onclick={passkey} disabled={busy}>{t(data.locale, 'passkey')}</button>
  {/if}
  <button class="btn" type="button" onclick={() => (recovery = !recovery)}>{t(data.locale, 'recovery')}</button>
</main>
