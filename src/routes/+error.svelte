<script lang="ts">
  import { page } from '$app/state';
  import Notice from '#lib/ui/Notice.svelte';

  const lost = $derived(page.status === 404);
</script>

<svelte:head>
  <title>{lost ? 'Not found' : 'Something broke'} - Napkin Games</title>
</svelte:head>

<Notice page heading="h1" title={lost ? "There's nothing here" : 'Something broke'}>
  <p>
    {lost
      ? "That page doesn't exist. Probably a typo, or a link that's had a rough day."
      : "That's on us. Try again, and if it keeps happening, let us know on GitHub."}
  </p>
  <a class="button primary" href="/">Back to the games</a>
</Notice>
