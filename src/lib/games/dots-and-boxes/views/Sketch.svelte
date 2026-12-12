<svg viewBox="0 0 164 120" aria-hidden="true">
  <rect class="box mine" x="30" y="16" width="32" height="32" />
  <rect class="box theirs" x="62" y="48" width="32" height="32" />
  <path class="mine" d="M30 16H62V48H30ZM62 48V80" />
  <path class="theirs" d="M62 48H94V80H62M94 48V16H126M126 48V80H158" />
  {#each [16, 48, 80, 112] as y (y)}
    {#each [30, 62, 94, 126, 158] as x (x)}
      <circle cx={x} cy={y} r="3.5" />
    {/each}
  {/each}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
  }

  circle {
    fill: var(--on-paper);
  }

  path {
    fill: none;
    stroke-width: 3.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .mine {
    stroke: var(--player-blue);
  }

  .theirs {
    stroke: var(--player-plum);
  }

  .box {
    stroke: none;
    opacity: 0.22;

    &.mine {
      fill: var(--player-blue);
    }

    &.theirs {
      fill: var(--player-plum);
    }
  }
</style>
