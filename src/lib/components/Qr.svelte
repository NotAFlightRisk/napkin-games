<script lang="ts">
  import { generate } from 'lean-qr';

  let { text, label }: { text: string; label: string } = $props();

  const path = $derived.by(() => {
    const code = generate(text);
    let d = '';
    for (let y = 0; y < code.size; y++) {
      for (let x = 0; x < code.size; x++) if (code.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
    }
    return { d, size: code.size };
  });
</script>

<svg viewBox="-2 -2 {path.size + 4} {path.size + 4}" role="img" aria-label={label}>
  <rect x="-2" y="-2" width={path.size + 4} height={path.size + 4} rx="1.5" />
  <path d={path.d} />
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    shape-rendering: crispEdges;

    rect {
      fill: var(--qr-paper);
    }

    path {
      fill: var(--qr-ink);
    }
  }
</style>
