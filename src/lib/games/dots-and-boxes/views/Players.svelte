<script lang="ts">
  import type { State } from '../game.ts';

  type Props = {
    state: State;
    names: string[];
    tints: string[];
    joining?: boolean;
    final?: boolean;
  };
  let { state, names, tints, joining = false, final = false }: Props = $props();

  const order = $derived.by(() => {
    const seats = names.map((_, seat) => seat);
    return final ? seats.sort((a, b) => state.scores[b] - state.scores[a]) : seats;
  });

  const note = (seat: number) => {
    if (state.gone[seat]) return 'left';
    if (joining) return state.in[seat] ? 'in' : 'on the way';
    return `${state.scores[seat] ?? 0}`;
  };

  const boxes = (seat: number) => (state.scores[seat] === 1 ? ' box' : ' boxes');
</script>

<ol class="players" class:joining>
  {#each order as seat (seat)}
    <li
      style:--tint={tints[seat]}
      class:turn={!joining && !final && state.phase === 'playing' && state.turn === seat}
      class:won={final && state.winners.includes(seat)}
      class:gone={state.gone[seat] || (joining && !state.in[seat])}
      aria-current={!joining && !final && state.turn === seat ? 'step' : undefined}
    >
      <span class="swatch" aria-hidden="true"></span>
      <span class="name">{names[seat]}</span>
      <span class="note" class:count={!joining && !state.gone[seat]}>
        {note(seat)}{#if !joining && !state.gone[seat]}<span class="visually-hidden">
            {boxes(seat)}
          </span>{/if}
      </span>
    </li>
  {/each}
</ol>

<style>
  .players {
    display: grid;
    grid-template-columns: repeat(var(--player-columns, 2), minmax(0, 1fr));
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border: 2px solid transparent;
    border-radius: var(--radius-m);
    background: var(--surface-raised);
    transition: border-color var(--quick);

    &.turn,
    &.won {
      border-color: var(--tint);
    }

    &.gone {
      opacity: 0.55;
    }

    @media (max-width: 21.25rem) {
      padding-inline: var(--space-2);
    }
  }

  .swatch {
    width: 0.75rem;
    height: 0.75rem;
    border-radius: 50%;
    background: var(--tint);
  }

  .name {
    overflow: hidden;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;

    @media (max-width: 21.25rem) {
      white-space: normal;
    }
  }

  .note {
    font-size: var(--step--1);
    color: var(--text-muted);

    &.count {
      font-size: var(--step-1);
      font-weight: 800;
      color: var(--text);
    }
  }
</style>
