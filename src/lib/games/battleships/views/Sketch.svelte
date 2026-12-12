<svg viewBox="0 0 164 120" aria-hidden="true">
  {#each { length: 8 }, line (line)}
    <line x1={5 + line * 22} y1="5" x2={5 + line * 22} y2="115" />
  {/each}
  {#each { length: 6 }, line (line)}
    <line x1="5" y1={5 + line * 22} x2="159" y2={5 + line * 22} />
  {/each}
  <rect class="ship" x="30" y="8" width="60" height="16" rx="5" />
  <line class="strike" x1="27" y1="16" x2="93" y2="16" />
  <rect class="ship" x="140" y="30" width="16" height="60" rx="5" />
  <g class="hit">
    <line x1="142" y1="54" x2="154" y2="66" />
    <line x1="154" y1="54" x2="142" y2="66" />
  </g>
  <circle class="miss" cx="38" cy="82" r="3.5" />
  <circle class="miss" cx="82" cy="104" r="3.5" />
  <circle class="miss" cx="104" cy="38" r="3.5" />
</svg>

<style>
  svg {
    display: block;
    width: 100%;
  }

  line {
    stroke: oklch(100% 0 0 / 0.16);
    stroke-width: 1;
  }

  .ship {
    fill: oklch(100% 0 0 / 0.2);
  }

  .strike,
  .hit line {
    stroke: var(--hit);
    stroke-width: 3.5;
    stroke-linecap: round;
  }

  .miss {
    fill: oklch(100% 0 0 / 0.75);
  }
</style>
