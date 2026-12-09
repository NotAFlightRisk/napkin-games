<script lang="ts" module>
  export type Drawn = { cells: number[]; tone?: 'ship' | 'picked' | 'ghost' | 'bad' };
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cellName, colOf, rowOf, SIZE } from '../board.ts';
  import type { Mark } from '../marks.ts';

  type Props = {
    label: string;
    ships?: Drawn[];
    marks?: Mark[];
    sunk?: number[][];
    recent?: number;
    size?: 'big' | 'small';
    tint?: string;
    cellLabel?: (cell: number) => string;
    onfire?: (cell: number) => void;
    canFire?: (cell: number) => boolean;
    ondown?: (cell: number, event: PointerEvent) => void;
    grab?: (cell: number) => boolean;
    onkey?: (event: KeyboardEvent) => void;
    layer?: Snippet;
  };

  let {
    label,
    ships = [],
    marks = [],
    sunk = [],
    recent,
    size = 'big',
    tint,
    cellLabel,
    onfire,
    canFire = () => true,
    ondown,
    grab = () => false,
    onkey,
    layer
  }: Props = $props();

  const cells = Array.from({ length: SIZE * SIZE }, (_, cell) => cell);
  const lines = Array.from({ length: SIZE - 1 }, (_, line) => line + 1);
  const ROWS = 'ABCDEFGHIJ';

  let cursor = $state(44);
  let field: HTMLElement | undefined = $state();

  const box = (ship: number[]) => {
    const first = ship[0];
    const last = ship[ship.length - 1];
    return {
      x: colOf(first) + 0.13,
      y: rowOf(first) + 0.13,
      width: colOf(last) - colOf(first) + 0.74,
      height: rowOf(last) - rowOf(first) + 0.74
    };
  };

  const centre = (cell: number) => ({ x: colOf(cell) + 0.5, y: rowOf(cell) + 0.5 });

  const STEPS: Record<string, number> = {
    ArrowUp: -SIZE,
    ArrowDown: SIZE,
    ArrowLeft: -1,
    ArrowRight: 1
  };

  function steer(event: KeyboardEvent) {
    onkey?.(event);
    const step = STEPS[event.key];
    if (step === undefined || event.defaultPrevented) return;
    const next = cursor + step;
    const wraps = Math.abs(step) === 1 && rowOf(next) !== rowOf(cursor);
    event.preventDefault();
    if (next < 0 || next >= SIZE * SIZE || wraps) return;
    cursor = next;
    field?.querySelector<HTMLElement>(`[data-cell="${next}"]`)?.focus();
  }
</script>

<div
  class="board {size}"
  role={onfire || cellLabel ? 'group' : 'img'}
  aria-label={label}
  style:--ship={tint}
  style:--ship-edge={tint && `color-mix(in oklch, ${tint} 70%, var(--text))`}
>
  <div class="cols" aria-hidden="true">
    {#each lines.concat(SIZE) as column (column)}<span>{column}</span>{/each}
  </div>
  <div class="rows" aria-hidden="true">
    {#each ROWS as row (row)}<span>{row}</span>{/each}
  </div>
  <div class="field" bind:this={field}>
    <svg viewBox="0 0 {SIZE} {SIZE}" aria-hidden="true">
      {#each lines as line (line)}
        <line class="rule" x1={line} y1="0" x2={line} y2={SIZE} />
        <line class="rule" x1="0" y1={line} x2={SIZE} y2={line} />
      {/each}
      {#each ships as ship, index (index)}
        <rect class="ship {ship.tone ?? 'ship'}" {...box(ship.cells)} rx="0.24" />
      {/each}
      {#each marks as { cell, kind } (cell)}
        {@const { x, y } = centre(cell)}
        <g class="mark {kind}" class:fresh={cell === recent}>
          {#if kind === 'hit'}
            {#each ['knock', 'ink'] as layer (layer)}
              <line
                class={layer}
                x1={x - 0.27}
                y1={y - 0.27}
                x2={x + 0.27}
                y2={y + 0.27}
                pathLength="1"
              />
              <line
                class={layer}
                x1={x + 0.27}
                y1={y - 0.27}
                x2={x - 0.27}
                y2={y + 0.27}
                pathLength="1"
              />
            {/each}
          {:else if kind === 'miss'}
            <circle cx={x} cy={y} r="0.15" />
          {:else if kind === 'water'}
            <circle cx={x} cy={y} r="0.06" />
          {:else}
            <circle cx={x} cy={y} r="0.26" />
          {/if}
        </g>
      {/each}
      {#each sunk as ship (ship[0])}
        {@const from = centre(ship[0])}
        {@const to = centre(ship[ship.length - 1])}
        <line
          class="strike"
          class:fresh={ship.includes(recent ?? -1)}
          x1={from.x - (from.y === to.y ? 0.38 : 0)}
          y1={from.y - (from.x === to.x ? 0.38 : 0)}
          x2={to.x + (from.y === to.y ? 0.38 : 0)}
          y2={to.y + (from.x === to.x ? 0.38 : 0)}
          pathLength="1"
        />
      {/each}
    </svg>
    {#if onfire}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="cells" onkeydown={steer}>
        {#each cells as cell (cell)}
          {@const open = canFire(cell)}
          <button
            type="button"
            data-cell={cell}
            class:grab={grab(cell)}
            tabindex={cell === cursor ? 0 : -1}
            aria-label={cellLabel?.(cell) ?? cellName(cell)}
            aria-disabled={!open}
            onfocus={() => (cursor = cell)}
            onpointerdown={(event) => ondown?.(cell, event)}
            onclick={() => open && onfire(cell)}
          ></button>
        {/each}
      </div>
    {:else if cellLabel}
      <ul class="visually-hidden">
        {#each cells as cell (cell)}<li>{cellLabel(cell)}</li>{/each}
      </ul>
    {/if}
    {@render layer?.()}
  </div>
</div>

<style>
  .board {
    --label: var(--label-width, 1.35rem);
    display: grid;
    grid-template-columns: var(--label) 1fr;
    grid-template-rows: var(--label) auto;
    width: min(100%, var(--board-width, 27rem));
    font-family: var(--font-mono);
    font-size: var(--label-size, 0.6875rem);
    color: var(--text-muted);
    user-select: none;
    -webkit-user-select: none;

    &.small {
      --label: 1.1rem;
      --board-width: 11rem;
      font-size: 0.625rem;
    }
  }

  .cols,
  .rows {
    display: grid;
    place-items: center;
    line-height: 1;
  }

  .cols {
    grid-column: 2;
    grid-template-columns: repeat(10, 1fr);
  }

  .rows {
    grid-row: 2;
    grid-template-rows: repeat(10, 1fr);
  }

  .field {
    position: relative;
    aspect-ratio: 1;
    background: var(--sea);
    border: 1px solid var(--grid-line);
    border-radius: var(--radius-s);
    overflow: hidden;
    touch-action: manipulation;

    svg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
  }

  .rule {
    stroke: var(--grid-line);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }

  .ship {
    fill: var(--ship);
    stroke: var(--ship-edge);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;

    &.picked {
      stroke: var(--action);
      stroke-width: 3;
    }

    &.ghost {
      fill: color-mix(in oklch, var(--ship) 45%, transparent);
      stroke-dasharray: 4 3;
    }

    &.bad {
      fill: color-mix(in oklch, var(--danger) 35%, transparent);
      stroke: var(--danger);
    }
  }

  .mark {
    transform-box: fill-box;
    transform-origin: center;

    &.hit line {
      stroke: var(--hit);
      stroke-width: 0.13;
      stroke-linecap: round;

      /* cuts the X out of whatever colour ship it lands on */
      &.knock {
        stroke: var(--sea);
        stroke-width: 0.23;
      }
    }

    &.miss circle {
      fill: var(--miss);
    }

    &.water circle {
      fill: var(--water);
    }

    &.pending circle {
      fill: none;
      stroke: var(--text-muted);
      stroke-width: 0.06;
      stroke-dasharray: 0.2 0.15;
    }

    &.fresh.hit line {
      stroke-dasharray: 1;
      stroke-dashoffset: 1;
      animation: draw calc(var(--quick) * 0.7) var(--ease-out) forwards;

      &:nth-child(even) {
        animation-delay: calc(var(--quick) * 0.6);
      }
    }

    &.fresh.miss {
      animation: drop var(--steady) var(--ease-out);
    }
  }

  .strike {
    stroke: var(--hit);
    stroke-width: 0.09;
    stroke-linecap: round;

    &.fresh {
      stroke-dasharray: 1;
      stroke-dashoffset: 1;
      animation: draw var(--steady) var(--ease-out) calc(var(--quick) * 1.4) forwards;
    }
  }

  .cells {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template: repeat(10, 1fr) / repeat(10, 1fr);

    button {
      border: 0;
      padding: 0;
      background: transparent;
      border-radius: 2px;
      transition: background-color var(--quick);

      &[aria-disabled='false']:hover {
        background: var(--target);
      }

      &[aria-disabled='true'] {
        cursor: default;
      }

      &.grab {
        cursor: grab;
        touch-action: none;
      }

      &:focus-visible {
        outline-offset: -2px;
        background: var(--target);
      }
    }
  }

  @keyframes draw {
    to {
      stroke-dashoffset: 0;
    }
  }

  @keyframes drop {
    from {
      opacity: 0;
      transform: translateY(-40%) scale(1.6);
    }
  }
</style>
