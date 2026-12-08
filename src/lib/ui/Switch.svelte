<script lang="ts">
  type Props = { label: string; hint?: string; checked: boolean; onchange?: () => void };
  let { label, hint, checked = $bindable(), onchange }: Props = $props();
</script>

<label>
  <span class="text">
    <span>{label}</span>
    {#if hint}<span class="hint">{hint}</span>{/if}
  </span>
  <input type="checkbox" role="switch" bind:checked {onchange} />
</label>

<style>
  label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    min-height: var(--tap);
    cursor: pointer;
  }

  .text {
    display: grid;
    gap: 2px;
  }

  .hint {
    font-size: var(--step--1);
    color: var(--text-muted);
  }

  input {
    appearance: none;
    flex: none;
    position: relative;
    width: 3rem;
    height: 1.75rem;
    margin: 0;
    border-radius: 1rem;
    background: var(--line-strong);
    cursor: pointer;
    transition: background-color var(--quick);

    &::after {
      content: '';
      position: absolute;
      top: 3px;
      left: 3px;
      width: calc(1.75rem - 6px);
      aspect-ratio: 1;
      border-radius: 50%;
      background: var(--surface-raised);
      box-shadow: 0 1px 2px var(--shadow);
      transition: transform var(--quick) var(--ease-out);
    }

    &:checked {
      background: var(--action);

      &::after {
        transform: translateX(1.25rem);
      }
    }
  }
</style>
