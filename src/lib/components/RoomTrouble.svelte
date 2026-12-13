<script lang="ts">
  import WrongGame from './WrongGame.svelte';
  import { GAMES, isGame, type GameKey } from '#lib/games/index.ts';
  import { PROTOCOL } from '#lib/net/protocol.ts';
  import type { Status } from '#lib/net/room.ts';
  import Notice from '#lib/ui/Notice.svelte';
  import { forceUpdate } from '#lib/update.ts';

  type Props = {
    status: Extract<Status, { kind: 'ended' | 'version' }>;
    game: GameKey;
    rules: number;
    code: string;
    onleave: () => Promise<void>;
  };
  let { status, game, rules, code, onleave }: Props = $props();

  const ENDED = {
    refused: [
      "They didn't let you in",
      'Ask them for the link instead, or start a game of your own.'
    ],
    full: ['That game has everyone it needs', 'Ask whoever sent it for a new link.'],
    gone: [
      "That game isn't there",
      "Either the code's not right, or nobody's moved in a day. Check it with whoever sent it, or start a new one."
    ],
    swapped: ['The host let someone else in', 'If that was a mistake, ask them for a new link.'],
    replaced: ["This game's open somewhere else", 'Another tab or phone picked it up.']
  };
</script>

{#if status.kind === 'ended'}
  {@const [title, line] = ENDED[status.why]}
  <Notice {title}>
    <p>{line}</p>
    {#if status.why === 'replaced'}
      <button type="button" class="button primary" onclick={() => location.reload()}>
        Play it here
      </button>
    {:else}
      <a class="button primary" href={GAMES[game].path}>Start a new game</a>
    {/if}
  </Notice>
{:else if status.game !== game && isGame(status.game)}
  <WrongGame game={status.game} {code} {onleave} />
{:else}
  <Notice title="One of you needs to update">
    {#if status.protocol > PROTOCOL || status.rules > rules}
      <p>This phone has an older version of Napkin Games than the game needs.</p>
      <button type="button" class="button primary" onclick={forceUpdate}>Update this phone</button>
    {:else}
      <p>
        Another phone has an older version. Ask them to reload Napkin Games, then start a new game.
      </p>
    {/if}
  </Notice>
{/if}
