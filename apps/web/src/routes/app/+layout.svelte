<script lang="ts">
  import { page } from '$app/state';
  import { api } from '#lib/client/http';
  import { t, type MessageKey } from '#lib/i18n';
  let { data, children } = $props();
  let open = $state(false);
  const links = [
    ['/app', 'overview'],
    ['/app/domains', 'domains'],
    ['/app/connections', 'registrars'],
    ['/app/import', 'import'],
    ['/app/costs', 'costs'],
    ['/app/activity', 'activity'],
    ['/app/showcase', 'showcase'],
    ['/app/settings', 'settings']
  ] as const;

  function current(href: string): boolean {
    if (href === '/app') return page.url.pathname === '/app';
    return page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
  }

  async function logout() {
    await api('/api/auth/logout');
    location.href = '/login';
  }

  async function preference(body: { locale?: string; theme?: string }) {
    await api('/api/preferences', body);
    if (body.theme === 'system') delete document.documentElement.dataset.theme;
    else if (body.theme) document.documentElement.dataset.theme = body.theme;
    location.reload();
  }
</script>

<a class="skip" href="#content">{t(data.locale, 'skip')}</a>
<div class="shell">
  <aside class:open class="sidebar">
    <a class="brand" href="/app"><img src="/icon.svg" alt="" /> DomainHome</a>
    <nav class="nav" aria-label="DomainHome">
      {#each links as [href, key]}
        <a {href} aria-current={current(href) ? 'page' : undefined} onclick={() => (open = false)}>{t(data.locale, key as MessageKey)}</a>
      {/each}
    </nav>
    <button class="btn" style="margin-top: auto" onclick={logout}>{t(data.locale, 'logout')}</button>
  </aside>
  <div class="main">
    <header class="topbar">
      <button class="btn menu-btn" type="button" aria-expanded={open} onclick={() => (open = !open)}>{t(data.locale, 'menu')}</button>
      <form method="get" action="/app/domains">
        <input type="search" name="q" placeholder={t(data.locale, 'searchPlaceholder')} aria-label={t(data.locale, 'search')} />
      </form>
      <a class="btn" href="/app/activity">{t(data.locale, 'notifications')}{data.unread ? ` (${data.unread})` : ''}</a>
      <button class="btn" type="button" onclick={() => preference({ locale: data.locale === 'ja' ? 'en' : 'ja' })}>{data.locale === 'ja' ? 'EN' : 'JA'}</button>
      <button class="btn" type="button" onclick={() => preference({ theme: data.theme === 'dark' ? 'light' : 'dark' })}>{t(data.locale, 'theme')}</button>
    </header>
    <div id="content">
      {@render children()}
    </div>
  </div>
</div>
