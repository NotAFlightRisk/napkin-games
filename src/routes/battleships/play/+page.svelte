<script lang="ts">
  import PlayPage from '#lib/components/PlayPage.svelte';
  import Table from '#lib/games/battleships/views/Table.svelte';
  import { openMatch } from '#lib/games/battleships/match.svelte.ts';
</script>

<PlayPage game="battleships" open={openMatch}>
  {#snippet children(match)}<Table {match} />{/snippet}
</PlayPage>
