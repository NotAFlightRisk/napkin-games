<script lang="ts">
  import Notice from '#lib/ui/Notice.svelte';
  import { GAMES, joinPath, type GameKey } from '#lib/games/index.ts';

  let { game, code, onleave }: { game: GameKey; code: string; onleave: () => Promise<void> } =
    $props();

  async function go() {
    await onleave();
    location.assign(joinPath(game, code));
  }
</script>

<Notice title="That code's for {GAMES[game].title}">
  <p>It's a different game to this one, so it lives on its own page.</p>
  <button type="button" class="button primary" onclick={go}>Join {GAMES[game].title}</button>
</Notice>
