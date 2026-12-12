<script lang="ts" generics="T extends string | number | boolean">
  type Option = { value: T; label: string; hint?: string };
  type Props = {
    legend: string;
    options: Option[];
    value: T;
    stacked?: boolean;
    note?: string;
    onchange?: () => void;
  };
  let { legend, options, value = $bindable(), stacked = false, note, onchange }: Props = $props();

  const id = $props.id();
</script>

<fieldset class:stacked>
  <legend>{legend}</legend>
  <div class="options">
    {#each options as option, index (index)}
      <label class:picked={value === option.value}>
        <input
          type="radio"
          name={id}
          checked={value === option.value}
          onchange={() => {
            value = option.value;
            onchange?.();
          }}
        />
        <span class="label">{option.label}</span>
        {#if option.hint}<span class="hint">{option.hint}</span>{/if}
      </label>
    {/each}
  </div>
  {#if note}<p class="hint">{note}</p>{/if}
</fieldset>

<style>
  fieldset {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
  }

  legend {
    padding: 0;
    margin-bottom: var(--space-2);
    font-size: var(--step--1);
    font-weight: 650;
    color: var(--text-muted);
  }

  .options {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    gap: 2px;
    padding: 2px;
    border-radius: var(--radius-m);
    background: var(--surface-sunken);

    .stacked & {
      grid-auto-flow: row;
      gap: var(--space-2);
      padding: 0;
      background: none;

      @container (min-width: 32rem) {
        grid-auto-flow: column;
      }
    }
  }

  label {
    position: relative;
    display: grid;
    align-content: center;
    gap: 2px;
    min-height: var(--tap);
    padding: var(--space-2) var(--space-3);
    border-radius: calc(var(--radius-m) - 2px);
    text-align: center;
    cursor: pointer;
    transition:
      background-color var(--quick),
      color var(--quick);

    &.picked {
      background: var(--surface-raised);
      box-shadow: 0 1px 3px var(--shadow);
      font-weight: 650;
    }

    &:has(:focus-visible) {
      outline: 2px solid var(--action);
      outline-offset: 1px;
    }

    .stacked & {
      text-align: start;
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--line);
      border-radius: var(--radius-m);
      background: var(--surface-raised);

      &.picked {
        border-color: var(--action);
        box-shadow: inset 0 0 0 1px var(--action);
      }

      @container (min-width: 32rem) {
        align-content: start;
      }
    }
  }

  input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .label {
    line-height: 1.25;
  }

  .hint {
    font-size: var(--step--1);
    font-weight: 400;
    color: var(--text-muted);
  }
</style>
