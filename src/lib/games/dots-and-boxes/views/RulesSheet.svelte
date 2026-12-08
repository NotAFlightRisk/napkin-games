<script lang="ts">
  import Choice from '#lib/ui/Choice.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { SIZES, STARTS, type Rules, type Start } from '../rules.ts';

  type Props = { open: boolean; rules: Rules; onchange?: () => void };
  let { open = $bindable(), rules = $bindable(), onchange }: Props = $props();

  const sizes = SIZES.map((size) => ({ value: size, label: `${size}×${size}` }));
  const starts = Object.entries(STARTS).map(([value, { label, hint }]) => ({
    value: value as Start,
    label,
    hint
  }));
</script>

<Sheet title="Rules" bind:open>
  <Choice legend="Boxes" options={sizes} bind:value={rules.size} {onchange} />
  <p class="note">2×2 is quick to learn on. 5×5 and up is where it gets properly sneaky.</p>
  <Choice
    legend="Lines already drawn"
    stacked
    options={starts}
    bind:value={rules.start}
    {onchange}
  />
</Sheet>

<style>
  .note {
    margin-top: calc(var(--space-2) * -1);
    font-size: var(--step--1);
    color: var(--text-muted);
  }
</style>
