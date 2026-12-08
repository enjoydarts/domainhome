<script lang="ts">
  import { page } from '$app/state';
  import { t } from '#lib/i18n';
</script>

<main class="auth">
  <h1>{page.status}</h1>
  <p class="muted">{page.error?.message || t('ja', 'notFound')}</p>
  <a class="btn" href="/">DomainHome</a>
</main>
