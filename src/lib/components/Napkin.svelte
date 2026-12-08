<script lang="ts">
  const EDGE = 'M70 12H202V118L176 144H70Z';
  const HASH = [
    'M97 25C97.5 37 96.6 50 97.3 64',
    'M110 24C110.4 37 109.6 51 110.2 63',
    'M83 38.4C96 37.6 110 38.6 124 37.8',
    'M84 51.2C97 50.6 111 51.8 123 51'
  ];
  const cross = (x: number, y: number, r: number) => [
    `M${x - r} ${y - r}l${2 * r} ${2 * r}`,
    `M${x + r} ${y - r}l${-2 * r} ${2 * r}`
  ];
  const nought = (x: number, y: number, r: number) =>
    `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  const CROSSES = [...cross(103.5, 44.5, 3.2), ...cross(90.5, 57.5, 3.2)];
  const SUNK = cross(110.5, 106.5, 2.7);
  const DOTS = [150, 163, 176, 189].flatMap((x) => [28, 41, 54].map((y) => [x, y]));
  const EDGES = ['M150 28H163V41H150Z', 'M163 41H176', 'M176 28H189V41', 'M176 54H189'];
  const SEA = [83, 94, 105, 116, 127].map((x) => `M${x} 90V123`);
  const SEA_ROWS = [90, 101, 112, 123].map((y) => `M83 ${y}H127`);
  const TALLY = [148, 153, 158, 163, 172, 177].map(
    (x, i) => `M${x} ${92 + (i % 2)}C${x + 0.5} 98 ${x - 0.4} 103 ${x + 0.2} 108`
  );
</script>

<svg class="napkin" viewBox="48 0 224 160" aria-hidden="true">
  <defs>
    <clipPath id="napkin-edge"><path d={EDGE} /></clipPath>
  </defs>
  <g transform="rotate(-7 136 78)">
    <path class="sheet" d={EDGE} />
    <path class="crease" d="M136 14V142M72 78H200" />
    <path class="emboss" d="M77 19H195V115.1L173.1 137H77Z" />
    <circle class="coffee" cx="200" cy="16" r="17" clip-path="url(#napkin-edge)" />

    <g class="ink tic">
      {#each HASH as line (line)}<path d={line} pathLength="1" />{/each}
      {#each [90.5, 116.5] as x (x)}<path d={nought(x, 31.5, 3.8)} pathLength="1" />{/each}
      {#each CROSSES as line (line)}<path class="hit" d={line} pathLength="1" />{/each}
    </g>
    <g class="ink boxes">
      {#each DOTS as [x, y] (`${x}-${y}`)}<circle class="spot" cx={x} cy={y} r="1.7" />{/each}
      {#each EDGES as line (line)}<path d={line} pathLength="1" />{/each}
    </g>
    <g class="ink sea">
      {#each [...SEA, ...SEA_ROWS] as line (line)}<path class="grid" d={line} />{/each}
      <path d="M99.5 102.5H121.5A4 4 0 0 1 121.5 110.5H99.5A4 4 0 0 1 99.5 102.5Z" pathLength="1" />
      {#each SUNK as line (line)}<path class="hit" d={line} pathLength="1" />{/each}
      <circle class="spot" cx="88.5" cy="117.5" r="1.6" />
      <circle class="spot" cx="121.5" cy="95.5" r="1.6" />
    </g>
    <g class="ink tally">
      {#each TALLY as line (line)}<path d={line} pathLength="1" />{/each}
      <path d="M145 105C152 101 160 97 167 94" pathLength="1" />
    </g>

    <path class="fold" d="M202 118L176 118L176 144Z" />
  </g>
  <g class="pen" transform="translate(196 146) rotate(-34)">
    <path class="tip" d="M0 -3L-9 0L0 3Z" />
    <rect class="body" y="-4" width="66" height="8" rx="3.5" />
    <rect class="cap" x="46" y="-4.5" width="24" height="9" rx="4.5" />
    <rect class="cap" x="49" y="-7" width="15" height="2.6" rx="1.3" />
  </g>
</svg>

<style>
  .napkin {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
    filter: drop-shadow(0 0.5rem 0.75rem var(--napkin-shadow));
  }

  .sheet {
    fill: var(--napkin);
  }

  .crease {
    fill: none;
    stroke: var(--napkin-crease);
    stroke-width: 0.8;
  }

  .emboss {
    fill: none;
    stroke: var(--napkin-crease);
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-dasharray: 0 3.6;
  }

  .coffee {
    fill: none;
    stroke: var(--coffee);
    stroke-width: 3;
  }

  .fold {
    fill: var(--napkin-fold);
  }

  .ink {
    fill: none;
    stroke: var(--napkin-ink);
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;

    [pathLength] {
      stroke-dasharray: 1 2;
      animation: draw calc(var(--steady) * 2) var(--ease-out) both;
      animation-delay: calc(var(--steady) * var(--at, 0));
    }

    .hit {
      stroke: var(--napkin-hit);
      stroke-width: 2;
      animation-delay: calc(var(--steady) * (var(--at, 0) + 0.8));
    }

    .grid {
      stroke-width: 0.8;
      opacity: 0.5;
    }

    .spot {
      fill: var(--napkin-ink);
      stroke: none;
    }

    .grid,
    .spot {
      animation: appear var(--steady) var(--ease-out) both;
      animation-delay: calc(var(--steady) * var(--at, 0));
    }
  }

  .boxes {
    --at: 0.6;
  }

  .sea {
    --at: 1.2;
  }

  .tally {
    --at: 1.8;
  }

  .pen {
    .body {
      fill: var(--pen);
      stroke: var(--pen-edge);
      stroke-width: 0.8;
    }

    .cap {
      fill: var(--napkin-ink);
    }

    .tip {
      fill: var(--pen-edge);
    }
  }

  @keyframes draw {
    from {
      stroke-dashoffset: 1.01;
    }
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }
</style>
