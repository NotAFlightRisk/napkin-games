<script lang="ts">
  import { page } from '$app/state';
  import Game from '#lib/games/battleships/views/Game.svelte';
  import Notice from '#lib/ui/Notice.svelte';

  let id: string | null | undefined = $state();

  $effect(() => {
    id = page.url.searchParams.get('game');
  });
</script>

<svelte:head>
  <title>Battleships</title>
  <meta name="robots" content="noindex" />
</svelte:head>

{#if id}
  {#key id}<Game {id} />{/key}
{:else if id === null}
  <Notice heading="h1" title="No game here">
    <p>This page needs a game to show.</p>
    <a class="button primary" href="/battleships">Start one</a>
  </Notice>
{/if}
