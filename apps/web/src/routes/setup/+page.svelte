<script lang="ts">
  import { startRegistration } from '@simplewebauthn/browser';
  import { explain, t } from '#lib/i18n';
  import { api } from '#lib/client/http';
  let { data } = $props();
  let token = $state('');
  let message = $state('');
  let codes = $state<string[]>([]);
  let busy = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    message = '';
    try {
      const issued = await api<{ options: Parameters<typeof startRegistration>[0]['optionsJSON'] }>('/api/auth/setup/options', { token });
      const response = await startRegistration({ optionsJSON: issued.options });
      const verified = await api<{ recoveryCodes: string[] }>('/api/auth/setup/verify', {
        token,
        challenge: issued.options.challenge,
        response
      });
      codes = verified.recoveryCodes;
    } catch (error) {
      message = explain(data.locale, error instanceof Error ? error.message : 'auth_failed');
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>{t(data.locale, 'setup')} · DomainHome</title></svelte:head>
<main class="auth card stack">
  <a class="brand" href="/"><img src="/icon.svg" alt="" /> DomainHome</a>
  <h1>{t(data.locale, 'setup')}</h1>
  <p class="muted">{t(data.locale, 'setupLead')}</p>
  {#if codes.length}
    <p>{t(data.locale, 'recoveryOnce')}</p>
    <ul class="codes">
      {#each codes as code}<li>{code}</li>{/each}
    </ul>
    <a class="btn primary" href="/app">{t(data.locale, 'overview')}</a>
  {:else}
    <form class="stack" onsubmit={submit}>
      <label>{t(data.locale, 'setupToken')}<input name="token" autocomplete="off" bind:value={token} required /></label>
      {#if message}<p class="error" role="alert">{message}</p>{/if}
      <button class="btn primary" disabled={busy}>{busy ? t(data.locale, 'working') : t(data.locale, 'passkey')}</button>
    </form>
  {/if}
</main>
