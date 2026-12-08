<script lang="ts">
  import Board from './Board.svelte';
  import { cellName, layoutCells, type Layout } from '../board.ts';
  import { other, type Seat, type State } from '../game.ts';
  import { fleetMarks, fleetTally, lastShot, shotLine, sunkBy, targetMarks } from '../marks.ts';
  import { fleetOf, type Rules } from '../rules.ts';
  import { possessive } from '../describe.ts';

  type Props = {
    rules: Rules;
    state: State;
    seat: Seat;
    names: [string, string];
    layout: Layout | null;
    turnLine: string;
    canFire: boolean;
    queued?: number;
    onfire: (cell: number) => void;
  };
  let { rules, state, seat, names, layout, turnLine, canFire, queued, onfire }: Props = $props();

  const them = $derived(other(seat));
  const marks = $derived(targetMarks(state, seat, rules, queued));
  const byCell = $derived(new Map(marks.map(({ cell, kind }) => [cell, kind])));
  const mine = $derived(layout ? (layoutCells(fleetOf(rules), layout, rules.touch) ?? []) : []);
  const incoming = $derived(fleetMarks(state, seat));
  const tally = $derived(fleetTally(rules, state, seat));
  const last = $derived(lastShot(state));

  const WORDS = { hit: 'hit', miss: 'miss', water: 'water', pending: 'waiting for an answer' };
  const cellLabel = (cell: number) => {
    const kind = byCell.get(cell);
    return kind ? `${cellName(cell)}, ${WORDS[kind]}` : cellName(cell);
  };

  const fleetLabel = $derived.by(() => {
    const hits = incoming.filter(({ kind }) => kind === 'hit').length;
    const lost = sunkBy(state, them).length;
    return `${possessive(names[seat])} fleet: ${hits} hits taken, ${lost} of ${mine.length} ships sunk`;
  });
</script>

<section class="battle" aria-labelledby="turn">
  <h2 id="turn" class="turn">{turnLine}</h2>

  <div class="target">
    <Board
      label="{possessive(names[them])} waters"
      {marks}
      sunk={sunkBy(state, seat)}
      recent={last?.by === seat ? last.shot.at : undefined}
      {cellLabel}
      {onfire}
      canFire={(cell) => canFire && !byCell.has(cell)}
    />
    <p class="last" aria-live="polite">
      {last ? shotLine(last.shot, last.by === seat ? names[seat] : names[them]) : 'No shots yet'}
    </p>
  </div>

  <aside class="side" aria-label="Fleets">
    <div class="tally">
      <h3>{possessive(names[them])} fleet</h3>
      <ul>
        {#each tally as ship, index (index)}
          <li class:sunk={ship.sunk}>
            <span class="name">{ship.name}</span>
            <span class="pips" aria-hidden="true">{'■'.repeat(ship.size)}</span>
            {#if ship.sunk}<span class="visually-hidden">sunk</span>{/if}
          </li>
        {/each}
      </ul>
    </div>
    <div class="own">
      <h3>{possessive(names[seat])} fleet</h3>
      <Board
        size="small"
        label={fleetLabel}
        ships={mine.map((cells) => ({ cells }))}
        marks={incoming}
        sunk={sunkBy(state, them)}
        recent={last?.by === them ? last.shot.at : undefined}
      />
    </div>
  </aside>
</section>

<style>
  .battle {
    display: grid;
    gap: var(--space-4);

    @media (min-width: 52rem) {
      grid-template-columns: minmax(0, 27rem) minmax(0, 18rem);
      grid-template-areas: 'turn turn' 'target side';
      justify-content: center;
      column-gap: var(--space-7);

      .turn {
        grid-area: turn;
      }
    }
  }

  .turn {
    font-size: var(--step-2);
    font-weight: 800;
    min-height: 1.2em;
  }

  .target {
    display: grid;
    gap: var(--space-3);
  }

  .last {
    min-height: 1.5em;
    font: 500 var(--step--1) / 1.4 var(--font-mono);
    color: var(--text-muted);
  }

  .side {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: start;
    gap: var(--space-4);

    @media (min-width: 52rem) {
      grid-template-columns: 1fr;
      gap: var(--space-6);
    }
  }

  h3 {
    margin-bottom: var(--space-2);
    font-size: var(--step--1);
    font-weight: 650;
    color: var(--text-muted);
  }

  .tally ul {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--step--1);
  }

  .tally li {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);

    .pips {
      color: var(--ship);
      letter-spacing: 0.05em;
      font-size: 0.625rem;
      line-height: 1.9;
    }

    &.sunk {
      color: var(--text-muted);

      .name {
        text-decoration: line-through var(--hit) 2px;
      }

      .pips {
        color: var(--hit);
      }
    }
  }
</style>
