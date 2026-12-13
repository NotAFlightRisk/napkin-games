<script lang="ts" generics="M extends { start(): void; stop(): void }">
  import type { Snippet } from 'svelte';
  import { page } from '$app/state';
  import Claim from './Claim.svelte';
  import { GAMES, type GameKey } from '#lib/games/index.ts';
  import Notice from '#lib/ui/Notice.svelte';

  type Props = {
    game: GameKey;
    open: (id: string) => Promise<M | undefined>;
    children: Snippet<[M]>;
  };
  let { game, open, children }: Props = $props();

  const { title, path } = $derived(GAMES[game]);
  let id: string | null | undefined = $state();

  $effect(() => {
    id = page.url.searchParams.get('game');
  });
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="robots" content="noindex" />
</svelte:head>

{#if id}
  {#key id}
    <Claim {id} {open} home={path} {children} />
  {/key}
{:else if id === null}
  <Notice page heading="h1" title="No game here">
    <p>This page needs a game to show.</p>
    <a class="button primary" href={path}>Start one</a>
  </Notice>
{/if}
