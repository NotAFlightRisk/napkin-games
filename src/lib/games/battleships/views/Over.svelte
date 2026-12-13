<script lang="ts">
  import Board from './Board.svelte';
  import { cellName, layoutCells, type Layout } from '../board.ts';
  import { other, type Seat, type State } from '../game.ts';
  import { fleetMarks, sunkBy } from '../marks.ts';
  import { possessive } from '../describe.ts';
  import { fleetOf, type Rules } from '../rules.ts';
  import type { Check } from '../seal.ts';
  import type { Colour } from '#lib/store/settings.svelte.ts';
  import { wide } from '#lib/ui/wide.ts';

  type Props = {
    rules: Rules;
    state: State;
    names: [string, string];
    colours: [Colour, Colour];
    layouts: [Layout | null, Layout | null];
    headline: string;
    score: [number, number];
    checked?: Check;
    checking?: boolean;
    rematchLine?: string;
    rematchLabel: string;
    rematchBusy?: boolean;
    onrematch: () => void;
  };
  let {
    rules,
    state,
    names,
    colours,
    layouts,
    headline,
    score,
    checked,
    checking = false,
    rematchLine,
    rematchLabel,
    rematchBusy = false,
    onrematch
  }: Props = $props();

  const winner = $derived(state.winner);
  const shotsTaken = $derived(winner === undefined ? 0 : state.shots[winner].length);

  const ships = (seat: Seat) => {
    const layout = layouts[seat];
    return layout ? (layoutCells(fleetOf(rules), layout, rules.touch) ?? []) : [];
  };

  const checkLine = $derived.by(() => {
    if (checking) return 'Checking their answers against their board';
    if (!checked) return undefined;
    if (checked.ok) return 'Checked: their board matches every answer they gave.';
    const where = checked.at === undefined ? '' : ` at ${cellName(checked.at)}`;
    return `Their board doesn't match what they said${where}, so this one doesn't count.`;
  });
</script>

<section class="over split" aria-labelledby="over">
  <header>
    <h2 id="over">{headline}</h2>
    {#if shotsTaken}<p>In {shotsTaken} shots.</p>{/if}
    {#if checkLine}
      <p class="check" class:bad={checked?.ok === false} role="status">{checkLine}</p>
    {/if}
  </header>

  <p class="score" aria-label="Score: {names[0]} {score[0]}, {names[1]} {score[1]}">
    <span class="name">{names[0]}</span>
    <span class="tally">{score[0]}<span class="dash">-</span>{score[1]}</span>
    <span class="name">{names[1]}</span>
  </p>

  <div class="boards stage">
    {#each [0, 1] as const as seat (seat)}
      <figure>
        <Board
          size={wide.current ? 'big' : 'small'}
          label="{possessive(names[seat])} fleet at the end"
          tint="var(--player-{colours[seat]})"
          ships={ships(seat).map((cells) => ({ cells }))}
          marks={fleetMarks(state, seat)}
          sunk={sunkBy(state, other(seat))}
        />
        <figcaption>{possessive(names[seat])} fleet</figcaption>
      </figure>
    {/each}
  </div>

  <div class="actions">
    {#if rematchLine}<p class="hint" role="status">{rematchLine}</p>{/if}
    <button type="button" class="button primary" disabled={rematchBusy} onclick={onrematch}>
      {rematchLabel}
    </button>
    <a class="button" href="/">Home</a>
  </div>
</section>

<style>
  .over {
    display: grid;
    row-gap: var(--space-5);

    @media (min-width: 52rem) {
      --side: 22rem;
      --stage-width: calc(var(--board-width) * 2);
    }
  }

  header {
    display: grid;
    gap: var(--space-1);

    h2 {
      font-size: var(--step-3);
      font-weight: 850;
    }

    p {
      color: var(--text-muted);
    }

    .check {
      margin-top: var(--space-2);
      font-size: var(--step--1);

      &.bad {
        color: var(--danger);
        font-weight: 650;
      }
    }
  }

  .score {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-4);
    border-radius: var(--radius-m);
    background: var(--surface-sunken);

    .name {
      font-weight: 650;
      overflow-wrap: break-word;
      hyphens: auto;

      &:last-child {
        text-align: end;
      }
    }

    .tally {
      font: 600 var(--step-3) / 1 var(--font-mono);
    }

    .dash {
      margin: 0 0.3em;
      color: var(--text-muted);
    }
  }

  .boards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    justify-items: stretch;
    gap: var(--space-4);

    figure {
      display: grid;
      gap: var(--space-2);
      margin: 0;
    }

    figcaption {
      font-size: var(--step--1);
      color: var(--text-muted);
    }
  }

  .actions {
    display: grid;
    gap: var(--space-3);
  }

  .hint {
    font-size: var(--step--1);
    color: var(--text-muted);
    text-align: center;
  }
</style>
