<script lang="ts">
  import { page } from '$app/state';
  import Claim from '#lib/components/Claim.svelte';
  import Table from '#lib/games/dots-and-boxes/views/Table.svelte';
  import { loadMatch, Match } from '#lib/games/dots-and-boxes/match.svelte.ts';
  import Notice from '#lib/ui/Notice.svelte';

  let id: string | null | undefined = $state();

  $effect(() => {
    id = page.url.searchParams.get('game');
  });

  const open = async (id: string) => {
    const record = await loadMatch(id);
    return record && new Match(record);
  };
</script>

<svelte:head>
  <title>Dots and Boxes</title>
  <meta name="robots" content="noindex" />
</svelte:head>

{#if id}
  {#key id}
    <Claim {id} {open} home="/dots-and-boxes">
      {#snippet children(match)}<Table {match} />{/snippet}
    </Claim>
  {/key}
{:else if id === null}
  <Notice page heading="h1" title="No game here">
    <p>This page needs a game to show.</p>
    <a class="button primary" href="/dots-and-boxes">Start one</a>
  </Notice>
{/if}
