<script lang="ts">
  import PlayPage from '#lib/components/PlayPage.svelte';
  import Table from '#lib/games/dots-and-boxes/views/Table.svelte';
  import { openMatch } from '#lib/games/dots-and-boxes/match.svelte.ts';
</script>

<PlayPage game="dots-and-boxes" open={openMatch}>
  {#snippet children(match)}<Table {match} />{/snippet}
</PlayPage>
