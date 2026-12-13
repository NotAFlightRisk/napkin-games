<script lang="ts">
  import { boxLabel, gridOf, lineLabel } from '../board.ts';
  import { NOBODY, openFrom, type State } from '../game.ts';

  type Props = {
    game: State;
    size: number;
    names: string[];
    tints: string[];
    canDraw: boolean;
    queued?: number;
    ondraw: (line: number) => void;
  };
  let { game, size, names, tints, canDraw, queued, ondraw }: Props = $props();

  const STEP = 100;
  const EDGE = STEP / 2;

  const grid = $derived(gridOf(size));
  const span = $derived(size * STEP + EDGE * 2);
  const at = (index: number) => EDGE + index * STEP;
  const turnTint = $derived(tints[game.turn]);

  /** Initials, numbered when two players share one */
  const marks = $derived.by(() => {
    const initials = names.map((name) => name.slice(0, 1).toUpperCase());
    const seen = new Map<string, number>();
    return initials.map((initial) => {
      if (initials.filter((other) => other === initial).length === 1) return initial;
      seen.set(initial, (seen.get(initial) ?? 0) + 1);
      return `${initial}${seen.get(initial)}`;
    });
  });

  let picked = $state(0);
  const cursor = $derived(openFrom(game, picked));

  const middles = $derived(
    grid.ends.map(([row, col, row2, col2]) => ({ x: (col + col2) / 2, y: (row + row2) / 2 }))
  );

  /** A diamond from dot to dot through the two box middles, so the board tiles with targets */
  const diamond = (line: number) => {
    const [row, col, row2, col2] = grid.ends[line];
    const [x1, y1, x2, y2] = [at(col), at(row), at(col2), at(row2)];
    const across = row === row2;
    const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
    const [dx, dy] = across ? [0, EDGE] : [EDGE, 0];
    return `M${x1} ${y1}L${mx - dx} ${my - dy}L${x2} ${y2}L${mx + dx} ${my + dy}Z`;
  };

  const ownerOf = (line: number) => game.lines[line];

  const label = (line: number) => {
    const owner = ownerOf(line);
    if (owner === null) return lineLabel(grid, line);
    const by = owner === NOBODY ? 'there from the start' : `drawn by ${names[owner]}`;
    return `${lineLabel(grid, line)}, ${by}`;
  };

  const KEYS: Record<string, [number, number]> = {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0]
  };

  /** Hops to the nearest line that way, favouring the straightest one */
  function steer(event: KeyboardEvent) {
    const way = KEYS[event.key];
    if (!way) return;
    event.preventDefault();
    const from = middles[picked];
    let best = picked;
    let bestScore = Infinity;
    middles.forEach(({ x, y }, line) => {
      const ahead = (x - from.x) * way[0] + (y - from.y) * way[1];
      if (ahead <= 0) return;
      const aside = Math.abs((x - from.x) * way[1] + (y - from.y) * way[0]);
      const score = ahead + aside * 2;
      if (score < bestScore) [best, bestScore] = [line, score];
    });
    picked = best;
    (event.currentTarget as HTMLElement)
      .querySelector<SVGElement>(`[data-line="${best}"]`)
      ?.focus();
  }

  function pick(line: number) {
    picked = line;
    if (canDraw && ownerOf(line) === null) ondraw(line);
  }

  function press(event: KeyboardEvent, line: number) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    pick(line);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="board" class:live={canDraw} style:--turn={turnTint} onkeydown={steer}>
  <svg viewBox="0 0 {span} {span}" role="group" aria-label="The board">
    {#each game.boxes as owner, box (box)}
      {#if owner !== null}
        {@const x = at(box % size)}
        {@const y = at(Math.floor(box / size))}
        <g
          class="box"
          class:fresh={game.last?.took.includes(box)}
          style:--tint={tints[owner]}
          role="img"
          aria-label="{boxLabel(grid, box)}, taken by {names[owner]}"
        >
          <rect x={x + 6} y={y + 6} width={STEP - 12} height={STEP - 12} rx="8" />
          <text x={x + EDGE} y={y + EDGE}>{marks[owner]}</text>
        </g>
      {/if}
    {/each}

    {#each grid.ends as [row, col, row2, col2], line (line)}
      {@const owner = ownerOf(line)}
      {#if owner !== null}
        <line
          class="drawn"
          class:rules={owner === NOBODY}
          class:fresh={game.last?.at === line}
          x1={at(col)}
          y1={at(row)}
          x2={at(col2)}
          y2={at(row2)}
          pathLength="1"
          style:--tint={owner === NOBODY ? undefined : tints[owner]}
        />
      {:else}
        <line
          class="gap"
          class:queued={queued === line}
          x1={at(col)}
          y1={at(row)}
          x2={at(col2)}
          y2={at(row2)}
        />
      {/if}
    {/each}

    {#each grid.ends as _, line (line)}
      {@const open = ownerOf(line) === null}
      <path
        class="hit"
        d={diamond(line)}
        data-line={line}
        role="button"
        tabindex={line === cursor ? 0 : -1}
        aria-label={label(line)}
        aria-disabled={!open || !canDraw}
        onclick={() => pick(line)}
        onfocus={() => (picked = line)}
        onkeydown={(event) => press(event, line)}
      />
      {#if open}
        {@const [row, col, row2, col2] = grid.ends[line]}
        <line class="ghost" x1={at(col)} y1={at(row)} x2={at(col2)} y2={at(row2)} />
      {/if}
    {/each}

    {#each { length: size + 1 }, row (row)}
      {#each { length: size + 1 }, col (col)}
        <circle class="dot" cx={at(col)} cy={at(row)} r="7" />
      {/each}
    {/each}
  </svg>
</div>

<style>
  .board {
    width: min(100%, var(--board-width, min(34rem, 62dvh)));
    margin: 0 auto;
  }

  svg {
    display: block;
    width: 100%;
    height: auto;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
  }

  .dot {
    fill: var(--text);
    pointer-events: none;
  }

  .gap {
    stroke: var(--grid-line);
    stroke-width: 2;
    stroke-dasharray: 2 10;
    stroke-linecap: round;
    opacity: 0.7;

    &.queued {
      stroke: var(--turn);
      stroke-width: 9;
      stroke-dasharray: none;
      opacity: 0.5;
    }
  }

  .drawn {
    stroke: var(--tint, var(--text-muted));
    stroke-width: 9;
    stroke-linecap: round;

    &.rules {
      stroke-width: 6;
    }

    &.fresh {
      stroke-dasharray: 1 2;
      stroke-dashoffset: 1.01;
      animation: draw var(--steady) var(--ease-out) forwards;
    }
  }

  .box {
    pointer-events: none;

    rect {
      fill: var(--tint);
      opacity: 0.22;
    }

    text {
      fill: var(--tint);
      font: 800 44px / 1 var(--font-sans);
      text-anchor: middle;
      dominant-baseline: central;
    }

    &.fresh {
      animation: land var(--steady) var(--ease-out) backwards;
      animation-delay: calc(var(--steady) * 0.6);
      transform-box: fill-box;
      transform-origin: center;
    }
  }

  .ghost {
    stroke: var(--turn);
    stroke-width: 9;
    stroke-linecap: round;
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--quick);
  }

  .hit {
    fill: transparent;
    outline: none;

    &[aria-disabled='true'] {
      cursor: default;
    }

    &:focus-visible {
      fill: var(--target);
    }
  }

  .live {
    .hit[aria-disabled='false']:focus-visible + .ghost,
    .hit[aria-disabled='false']:active + .ghost {
      opacity: 0.5;
    }

    @media (hover: hover) {
      .hit[aria-disabled='false']:hover + .ghost {
        opacity: 0.5;
      }
    }
  }

  @keyframes draw {
    to {
      stroke-dashoffset: 0;
    }
  }

  @keyframes land {
    from {
      opacity: 0;
      transform: scale(0.6);
    }
  }
</style>
