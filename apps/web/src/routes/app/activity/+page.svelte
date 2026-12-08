<script lang="ts">
  import { t } from '#lib/i18n';
  import { api } from '#lib/client/http';
  let { data } = $props();
  async function markRead() {
    await api('/api/notifications/read');
    location.reload();
  }
</script>

<svelte:head><title>{t(data.locale, 'activity')} · DomainHome</title></svelte:head>
<h1>{t(data.locale, 'activity')}</h1>
<section class="card">
  <div class="row"><h2>{t(data.locale, 'notifications')}</h2><button class="btn" onclick={markRead}>{t(data.locale, 'markRead')}</button></div>
  {#if data.notifications.length === 0}<p class="muted">{t(data.locale, 'noNotifications')}</p>{/if}
  <ul>
    {#each data.notifications as item}
      <li>{item.createdLabel} · {item.fqdn || '—'} · {item.kind} · {item.read_at ? t(data.locale, 'read') : t(data.locale, 'unread')}</li>
    {/each}
  </ul>
</section>
<section class="card" style="margin-top: 12px">
  <h2>{t(data.locale, 'history')}</h2>
  <ul>
    {#each data.events as event}<li>{event.createdLabel} · {event.fqdn || '—'} · {event.kind}</li>{:else}<li class="muted">{t(data.locale, 'none')}</li>{/each}
  </ul>
</section>
<section class="card" style="margin-top: 12px">
  <h2>{t(data.locale, 'recentSync')}</h2>
  <ul>
    {#each data.jobs as job}<li>{job.createdLabel} · {job.label || t(data.locale, 'job')} · {job.status}{job.error_code ? ` · ${job.error_code}` : ''}</li>{/each}
  </ul>
</section>
