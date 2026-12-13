<script lang="ts">
  import type { Snippet } from 'svelte';
  import Board from './Board.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import { wide } from '#lib/ui/wide.ts';
  import type { Colour } from '#lib/store/settings.svelte.ts';
  import { cellName, layoutCells, type Layout } from '../board.ts';
  import { other, type Seat, type State } from '../game.ts';
  import {
    answerLine,
    cellWords,
    fleetMarks,
    fleetTally,
    hitShips,
    lastAnswered,
    sunkBy,
    targetMarks
  } from '../marks.ts';
  import { fleetOf, type Rules } from '../rules.ts';
  import { possessive } from '#lib/ui/words.ts';

  type Props = {
    rules: Rules;
    state: State;
    seat: Seat;
    names: [string, string];
    colours: [Colour, Colour];
    layout: Layout | null;
    turnLine: string;
    canFire: boolean;
    queued?: number;
    onfire: (cell: number) => void;
    children?: Snippet;
  };
  let {
    rules,
    state: game,
    seat,
    names,
    colours,
    layout,
    turnLine,
    canFire,
    queued,
    onfire,
    children
  }: Props = $props();

  let swapped = $state(false);

  const them = $derived(other(seat));
  const fleet = $derived(fleetOf(rules));
  const marks = $derived(targetMarks(game, seat, rules, queued));
  const byCell = $derived(new Map(marks.map(({ cell, kind }) => [cell, kind])));
  const found = $derived(hitShips(game, seat));
  const mine = $derived(layout ? (layoutCells(fleet, layout, rules.touch) ?? []) : []);
  const shipAt = $derived(
    new Map(mine.flatMap((cells, index) => cells.map((cell) => [cell, fleet[index].name])))
  );
  const incoming = $derived(fleetMarks(game, seat));
  const incomingAt = $derived(new Map(incoming.map(({ cell, kind }) => [cell, kind])));
  const lost = $derived(sunkBy(game, them));
  const lostAt = $derived(new Set(lost.flat()));
  const tally = $derived(fleetTally(rules, game, seat));

  const targetName = $derived(`${possessive(names[them])} waters`);
  const ownName = $derived(`${possessive(names[seat])} fleet`);
  const fleetLabel = $derived.by(() => {
    const hits = incoming.filter(({ kind }) => kind === 'hit').length;
    return `${ownName}: ${hits} hits taken, ${lost.length} of ${mine.length} ships sunk`;
  });

  const calls = $derived(
    [seat, them].flatMap((by) => {
      const shot = lastAnswered(game, by);
      return shot ? [{ by, at: shot.at, answer: answerLine(shot.res) }] : [];
    })
  );

  const targetLabel = (cell: number) => {
    const ship = found.get(cell);
    return cellWords(cell, byCell.get(cell), ship?.name, ship?.sunk);
  };

  const ownLabel = (cell: number) =>
    cellWords(cell, incomingAt.get(cell), shipAt.get(cell), lostAt.has(cell));

  // your go means their waters, whatever you were looking at
  $effect(() => {
    if (canFire) swapped = false;
  });
</script>

{#snippet target(size: 'big' | 'small')}
  <Board
    {size}
    label={targetName}
    {marks}
    sunk={sunkBy(game, seat)}
    recent={game.last?.by === seat ? game.last.at : undefined}
    cellLabel={size === 'big' ? targetLabel : undefined}
    onfire={size === 'big' ? onfire : undefined}
    canFire={(cell) => canFire && !byCell.has(cell)}
  />
{/snippet}

{#snippet own(size: 'big' | 'small')}
  <Board
    {size}
    label={fleetLabel}
    tint="var(--player-{colours[seat]})"
    ships={mine.map((cells) => ({ cells }))}
    marks={incoming}
    sunk={lost}
    recent={game.last?.by === them ? game.last.at : undefined}
    cellLabel={size === 'big' ? ownLabel : undefined}
  />
{/snippet}

<section class="battle" aria-labelledby="turn">
  <div class="head">
    <div class="status">
      <h2 id="turn" class="turn">{turnLine}</h2>
      <ul class="calls" aria-live="polite">
        {#each calls as { by, at, answer } (`${by}:${at}`)}
          <li>
            <span class="who">{names[by]}</span>
            <span class="call">
              <span class="at">{cellName(at)}</span> <strong>{answer}</strong>
            </span>
          </li>
        {:else}
          <li class="who">No shots yet</li>
        {/each}
      </ul>
    </div>

    {#if !wide.current}
      <button
        type="button"
        class="mini"
        aria-label="Show {swapped ? targetName : ownName} big"
        onclick={() => (swapped = !swapped)}
      >
        <span class="caption">{swapped ? targetName : ownName} <Icon name="swap" /></span>
        {@render (swapped ? target : own)('small')}
      </button>
    {/if}
  </div>

  {#if wide.current || !swapped}
    <div class="slot target">
      {#if wide.current}<h3>{targetName}</h3>{/if}
      {@render target('big')}
    </div>
  {/if}
  {#if wide.current || swapped}
    <div class="slot own">
      {#if wide.current}<h3>{ownName}</h3>{/if}
      {@render own('big')}
    </div>
  {/if}

  <div class="tally" style:--ship="var(--player-{colours[them]})">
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

  {@render children?.()}
</section>

<style>
  .battle {
    display: grid;
    gap: var(--space-4);

    @media (min-width: 52rem) {
      --board-width: clamp(20rem, 100dvh - 19rem, 44rem);
      grid-template-columns: repeat(2, minmax(0, var(--board-width)));
      justify-content: center;
      column-gap: var(--space-6);

      .head {
        grid-column: 1 / -1;
        grid-template-columns: 1fr;
      }

      .status {
        grid-template-columns: 1fr auto;
      }

      .calls {
        grid-auto-flow: column;
        gap: var(--space-6);
      }
    }

    @media (min-width: 80rem) {
      --board-width: clamp(20rem, 100dvh - 10rem, 44rem);
      grid-template: auto auto 1fr / var(--side) repeat(2, minmax(0, var(--board-width)));

      .head {
        grid-column: 1;
      }

      .target {
        grid-area: 1 / 2 / -1;
      }

      .own {
        grid-area: 1 / 3 / -1;
      }

      .status {
        grid-template-columns: 1fr;
      }

      .calls {
        grid-auto-flow: row;
        gap: var(--space-2);
      }
    }
  }

  .head {
    display: grid;
    grid-template-columns: 1fr minmax(min-content, 11rem);
    align-items: start;
    gap: var(--space-3);
  }

  .status {
    display: grid;
    gap: var(--space-2);
  }

  .turn {
    font-size: var(--step-2);
    font-weight: 800;
    min-height: 1.2em;
  }

  .calls {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--step--1);
    line-height: 1.35;

    li {
      display: grid;
    }

    .call {
      font-size: var(--step-0);
    }

    .at {
      font-family: var(--font-mono);
    }

    strong {
      font-weight: 700;
    }
  }

  .who,
  .at {
    color: var(--text-muted);
  }

  .mini {
    display: grid;
    justify-items: end;
    gap: var(--space-1);
    padding: 0;
    border: 0;
    background: none;
    border-radius: var(--radius-s);

    .caption {
      display: flex;
      align-items: center;
      gap: var(--space-1);
      font-size: var(--step--1);
      font-weight: 650;
      color: var(--text-muted);
    }

    &:hover .caption {
      color: var(--text);
    }
  }

  .slot {
    display: grid;
    align-content: start;
  }

  h3 {
    margin-bottom: var(--space-2);
    font-size: var(--step--1);
    font-weight: 650;
    color: var(--text-muted);
  }

  .tally ul {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 2px var(--space-5);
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
