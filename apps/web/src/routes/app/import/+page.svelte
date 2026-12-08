<script lang="ts">
  import { explain, t } from '#lib/i18n';
  import { api } from '#lib/client/http';
  let { data } = $props();
  let message = $state('');
  let preview = $state<{
    id: string;
    complete: boolean;
    encoding: string;
    ignoredHeaders: string[];
    lines: { line: number | null; fqdn: string; action: string; message?: string }[];
    counts: { added: number; updated: number; unchanged: number; missing: number; errors: number };
  } | null>(null);

  async function previewFile(event: SubmitEvent) {
    event.preventDefault();
    message = '';
    preview = null;
    const form = event.currentTarget as HTMLFormElement;
    const body = new FormData(form);
    const response = await fetch('/api/import/preview', {
      method: 'POST',
      headers: { 'x-domainhome-request': '1' },
      body
    });
    const payload = (await response.json()) as {
      error?: string;
      id: string;
      complete: boolean;
      encoding: string;
      ignoredHeaders: string[];
      lines: { line: number | null; fqdn: string; action: string; message?: string }[];
      counts: { added: number; updated: number; unchanged: number; missing: number; errors: number };
    };
    if (!response.ok) {
      message = explain(data.locale, payload.error || 'error');
      return;
    }
    preview = payload;
  }

  async function applyPreview() {
    if (!preview) return;
    message = '';
    try {
      const result = await api<{ status: string }>('/api/import/apply', { previewId: preview.id });
      message = result.status;
      if (result.status === 'applied' || result.status === 'already_applied') location.href = '/app/domains';
    } catch (error) {
      message = explain(data.locale, error instanceof Error ? error.message : 'error');
    }
  }
</script>

<svelte:head><title>{t(data.locale, 'import')} · DomainHome</title></svelte:head>
<h1>{t(data.locale, 'import')}</h1>
<p class="muted">{t(data.locale, 'warningOnamae')}</p>
{#if data.connections.length === 0}
  <p><a class="btn primary" href="/app/connections">{t(data.locale, 'createConnection')}</a></p>
{:else}
  <form class="card stack" onsubmit={previewFile}>
    <label>{t(data.locale, 'connection')}
      <select name="connectionId" required>
        {#each data.connections as connection}<option value={connection.id}>{connection.label} ({connection.provider})</option>{/each}
      </select>
    </label>
    <label>{t(data.locale, 'modeCsv')} / {t(data.locale, 'modeText')}
      <select name="mode"><option value="csv">CSV</option><option value="text">{t(data.locale, 'textImport')}</option></select>
    </label>
    <label>{t(data.locale, 'encoding')}
      <select name="encoding"><option value="auto">{t(data.locale, 'detected')}</option><option value="utf-8">UTF-8</option><option value="cp932">CP932</option></select>
    </label>
    <label>{t(data.locale, 'file')}<input name="file" type="file" accept=".csv,text/csv,text/plain" /></label>
    <label>{t(data.locale, 'textImport')}<textarea name="text"></textarea></label>
    <label class="row"><input name="complete" type="checkbox" value="1" /> {t(data.locale, 'completeList')}</label>
    <p class="notice">{t(data.locale, 'completeWarning')}</p>
    <button class="btn primary">{t(data.locale, 'preview')}</button>
  </form>
{/if}
{#if message}<p role="status">{message}</p>{/if}
{#if preview}
  <section class="card" style="margin-top: 12px">
    <h2>{t(data.locale, 'preview')}</h2>
    <p>{t(data.locale, 'encoding')}: {preview.encoding} · {preview.complete ? t(data.locale, 'completeList') : t(data.locale, 'partial')}</p>
    {#if preview.ignoredHeaders.length}<p class="muted">{t(data.locale, 'ignoredColumns')}: {preview.ignoredHeaders.join(', ')}</p>{/if}
    <p>{t(data.locale, 'add')} {preview.counts.added} · {t(data.locale, 'update')} {preview.counts.updated} · {t(data.locale, 'unchanged')} {preview.counts.unchanged} · {t(data.locale, 'missing')} {preview.counts.missing} · {t(data.locale, 'error')} {preview.counts.errors}</p>
    <table>
      <thead><tr><th>{t(data.locale, 'row')}</th><th>{t(data.locale, 'domains')}</th><th>{t(data.locale, 'result')}</th></tr></thead>
      <tbody>
        {#each preview.lines as line}
          <tr><td>{line.line ?? '—'}</td><td>{line.fqdn}</td><td>{line.action}{line.message ? ` · ${line.message}` : ''}</td></tr>
        {/each}
      </tbody>
    </table>
    <button class="btn primary" style="margin-top: 12px" onclick={applyPreview}>{t(data.locale, 'apply')}</button>
  </section>
{/if}
