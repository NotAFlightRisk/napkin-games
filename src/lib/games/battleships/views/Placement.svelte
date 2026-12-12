<script lang="ts">
  import Board, { type Drawn } from './Board.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import {
    cellName,
    colOf,
    layoutCells,
    randomLayout,
    rowOf,
    shipCells,
    SIZE,
    type Layout,
    type Placement
  } from '../board.ts';
  import { fleetOf, type Rules } from '../rules.ts';

  type Props = {
    rules: Rules;
    layout: Layout;
    heading: string;
    tint?: string;
    onchange: (layout: Layout) => void;
    onready: () => void;
  };
  let { rules, layout, heading, tint, onchange, onready }: Props = $props();

  const fleet = $derived(fleetOf(rules));
  const ships = $derived(
    layout.map((placement, index) => shipCells(placement, fleet[index].size)!)
  );

  let picked: number | undefined = $state();
  let drag: { ship: number; grip: number; over: number; rect: DOMRect } | undefined = $state();
  let dragged = false;
  let said = $state('');

  const shipAt = (cell: number) => ships.findIndex((cells) => cells.includes(cell));

  /** The spot a ship lands on with its grip cell over this one, nudged back onto the board */
  function spot(ship: number, grip: number, over: number, across = layout[ship].across): Placement {
    const room = SIZE - fleet[ship].size;
    const row = across ? rowOf(over) : Math.min(Math.max(rowOf(over) - grip, 0), room);
    const col = across ? Math.min(Math.max(colOf(over) - grip, 0), room) : colOf(over);
    return { at: row * SIZE + col, across };
  }

  const moved = (ship: number, placement: Placement) =>
    layout.map((one, index) => (index === ship ? placement : one));

  const fits = (next: Layout) => layoutCells(fleet, next, rules.touch) !== null;

  function tryMove(ship: number, placement: Placement, success: string) {
    const next = moved(ship, placement);
    if (!fits(next)) return (said = `The ${fleet[ship].name} won't fit there`);
    onchange(next);
    said = success;
  }

  function turn(ship: number) {
    const { at, across } = layout[ship];
    tryMove(ship, spot(ship, 0, at, !across), `${fleet[ship].name} turned round`);
  }

  function tap(cell: number) {
    if (dragged) return (dragged = false);
    const ship = shipAt(cell);
    if (ship >= 0 && ship === picked) return turn(ship);
    if (ship >= 0) {
      picked = ship;
      return (said = `${fleet[ship].name} picked up. Choose where it goes`);
    }
    if (picked !== undefined) {
      tryMove(picked, spot(picked, 0, cell), `${fleet[picked].name} moved to ${cellName(cell)}`);
    }
  }

  function grab(cell: number, event: PointerEvent) {
    dragged = false;
    const ship = shipAt(cell);
    if (ship < 0 || event.button !== 0) return;
    const grid = (event.currentTarget as HTMLElement).parentElement!;
    drag = {
      ship,
      grip: ships[ship].indexOf(cell),
      over: cell,
      rect: grid.getBoundingClientRect()
    };
  }

  function follow(event: PointerEvent) {
    if (!drag) return;
    const { rect } = drag;
    const col = Math.floor(((event.clientX - rect.left) / rect.width) * SIZE);
    const row = Math.floor(((event.clientY - rect.top) / rect.height) * SIZE);
    const over = Math.min(Math.max(row, 0), SIZE - 1) * SIZE + Math.min(Math.max(col, 0), SIZE - 1);
    if (over !== drag.over) drag = { ...drag, over };
  }

  function drop() {
    if (!drag) return;
    const { ship, grip, over } = drag;
    const start = ships[ship][grip];
    drag = undefined;
    if (over === start) return;
    dragged = true;
    picked = ship;
    tryMove(ship, spot(ship, grip, over), `${fleet[ship].name} moved to ${cellName(over)}`);
  }

  function keys(event: KeyboardEvent) {
    if (picked === undefined) return;
    if (event.key === 'r' || event.key === 'R') turn(picked);
    if (event.key === 'Escape') picked = undefined;
  }

  const ghost = $derived.by(() => {
    if (!drag || drag.over === ships[drag.ship][drag.grip]) return undefined;
    const placement = spot(drag.ship, drag.grip, drag.over);
    const cells = shipCells(placement, fleet[drag.ship].size)!;
    return { cells, tone: fits(moved(drag.ship, placement)) ? 'ghost' : 'bad' } as Drawn;
  });

  const drawn = $derived<Drawn[]>([
    ...ships.map((cells, index) => ({
      cells,
      tone: index === picked ? ('picked' as const) : ('ship' as const)
    })),
    ...(ghost ? [ghost] : [])
  ]);

  const label = (cell: number) => {
    const ship = shipAt(cell);
    if (ship < 0) return cellName(cell);
    return `${cellName(cell)}, ${fleet[ship].name}${ship === picked ? ', picked up' : ''}`;
  };

  function shuffle() {
    picked = undefined;
    onchange(randomLayout(fleet, rules.touch));
    said = 'Ships shuffled';
  }
</script>

<svelte:window
  onpointermove={follow}
  onpointerup={drop}
  onpointercancel={() => (drag = undefined)}
/>

<section class="placing split" aria-labelledby="placing">
  <header>
    <h2 id="placing">{heading}</h2>
    <p>Drag ships about, or tap one and then tap where it goes. Tap it twice to turn it.</p>
  </header>

  <div class="stage">
    <Board
      label="Your waters"
      {tint}
      ships={drawn}
      cellLabel={label}
      onfire={tap}
      ondown={grab}
      grab={(cell) => shipAt(cell) >= 0}
      onkey={keys}
    />
  </div>

  <p class="said" aria-live="polite">{said}</p>

  <div class="actions">
    <button type="button" class="button" onclick={shuffle}>
      <Icon name="shuffle" /> Shuffle
    </button>
    {#if picked !== undefined}
      <button type="button" class="button" onclick={() => turn(picked!)}>
        <Icon name="swap" /> Turn
      </button>
    {/if}
  </div>

  <button type="button" class="button primary" onclick={onready}>Ready</button>
</section>

<style>
  .placing {
    display: grid;
    row-gap: var(--space-4);
  }

  header {
    display: grid;
    gap: var(--space-1);

    h2 {
      font-size: var(--step-2);
      font-weight: 800;
    }

    p {
      color: var(--text-muted);
      font-size: var(--step--1);
    }
  }

  .said {
    min-height: 1.5em;
    font-size: var(--step--1);
    color: var(--text-muted);
    text-align: center;
  }

  .actions {
    display: flex;
    justify-content: center;
    gap: var(--space-3);
  }

  @media (min-width: 52rem) {
    .said {
      text-align: start;
    }

    .actions {
      justify-content: start;
    }
  }
</style>
