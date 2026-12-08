<script lang="ts">
  let { data } = $props();
</script>

<svelte:head>
  <title>{data.name || 'DomainHome'}</title>
  {#if !data.index}<meta name="robots" content="noindex, nofollow" />{/if}
  <meta property="og:title" content={data.name || 'DomainHome'} />
  <meta property="og:image" content="/icon.svg" />
</svelte:head>
<main class="main">
  <header class="row">
    <a class="brand" href="/p"><img src="/icon.svg" alt="" /> {data.name || 'DomainHome'}</a>
    <form method="get">
      <input type="search" name="q" value={data.q} aria-label="Search" />
      {#if data.view === 'list'}<input type="hidden" name="view" value="list" />{/if}
    </form>
    <a class="btn" href={data.view === 'list' ? `/p?q=${encodeURIComponent(data.q)}` : `/p?view=list&q=${encodeURIComponent(data.q)}`}>{data.view === 'list' ? 'Cards' : 'List'}</a>
  </header>
  {#if data.bio}<p>{data.bio}</p>{/if}
  {#if !data.index}<p class="muted">noindex</p>{/if}
  {#if data.domains.length === 0}<p>No public domains.</p>{/if}
  <div class={data.view === 'list' ? 'stack' : 'grid'}>
    {#each data.domains as domain}
      <article class="card">
        <h2>{domain.title || domain.unicodeName || domain.fqdn}</h2>
        {#if domain.title || domain.unicodeName}<p class="muted">{domain.fqdn}</p>{/if}
        {#if domain.description}<p>{domain.description}</p>{/if}
        {#if domain.url}<p><a href={domain.url} rel="noopener noreferrer">{domain.url}</a></p>{:else}<p class="muted">No link</p>{/if}
        {#if domain.forSale}<p><span class="badge warn">For sale</span></p>{/if}
      </article>
    {/each}
  </div>
</main>
