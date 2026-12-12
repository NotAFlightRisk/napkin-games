<script lang="ts">
  import { LIMITS } from '#lib/net/protocol.ts';

  type Props = { label: string; value: string; placeholder: string };
  let { label, value = $bindable(), placeholder }: Props = $props();
</script>

<label>
  <span>{label}</span>
  <input bind:value maxlength={LIMITS.nameLength} {placeholder} />
</label>

<style>
  label {
    display: grid;
    gap: var(--space-2);
    font-size: var(--step--1);
    font-weight: 650;
    color: var(--text-muted);
  }

  input {
    min-height: var(--tap);
    min-width: 0;
    padding: 0 var(--space-4);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-m);
    background: var(--surface-raised);
    font-size: var(--step-0);
  }
</style>
