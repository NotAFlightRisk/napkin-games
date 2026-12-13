<script lang="ts">
  import Choice from '#lib/ui/Choice.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Switch from '#lib/ui/Switch.svelte';
  import { LIMITS } from '#lib/net/protocol.ts';
  import {
    canVibrate,
    COLOURS,
    reducesMotion,
    saveSettings,
    settings,
    type Theme
  } from '#lib/store/settings.svelte.ts';

  let { open = $bindable() }: { open: boolean } = $props();

  const themes: { value: Theme; label: string }[] = [
    { value: 'system', label: 'Phone' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' }
  ];
</script>

<Sheet title="Settings" bind:open onclose={saveSettings}>
  <label class="field">
    <span>Your name</span>
    <input
      type="text"
      bind:value={settings.name}
      maxlength={LIMITS.nameLength}
      autocomplete="nickname"
      placeholder="Player 1"
      onchange={saveSettings}
    />
  </label>

  <fieldset class="swatches">
    <legend>Your colour</legend>
    {#each COLOURS as colour (colour)}
      <label style:--swatch="var(--player-{colour})">
        <input
          type="radio"
          name="colour"
          value={colour}
          bind:group={settings.colour}
          onchange={saveSettings}
        />
        <span class="visually-hidden">{colour}</span>
      </label>
    {/each}
  </fieldset>

  <Choice legend="Look" options={themes} bind:value={settings.theme} onchange={saveSettings} />

  <div class="switches">
    <Switch label="Sound" bind:checked={settings.sound} onchange={saveSettings} />
    {#if canVibrate()}
      <Switch label="Vibrate on a hit" bind:checked={settings.vibrate} onchange={saveSettings} />
    {/if}
    <Switch
      label="Reduce motion"
      hint="Marks appear without drawing themselves"
      bind:checked={reducesMotion, (on) => (settings.motion = on ? 'reduced' : 'full')}
      onchange={saveSettings}
    />
    <Switch
      label="Keep the screen on"
      hint="During games, so it doesn't lock mid-turn"
      bind:checked={settings.awake}
      onchange={saveSettings}
    />
  </div>
</Sheet>

<style>
  .field {
    display: grid;
    gap: var(--space-2);
    font-size: var(--step--1);
    font-weight: 650;
    color: var(--text-muted);

    input {
      min-height: var(--tap);
      padding: 0 var(--space-4);
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-m);
      background: var(--surface);
      color: var(--text);
      font-size: var(--step-0);
      font-weight: 400;
    }
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    border: 0;

    legend {
      margin-bottom: var(--space-3);
      font-size: var(--step--1);
      font-weight: 650;
      color: var(--text-muted);
    }

    label {
      width: 2.5rem;
      height: 2.5rem;
      border-radius: 50%;
      background: var(--swatch);
      cursor: pointer;

      &:has(:checked) {
        outline: 3px solid var(--swatch);
        outline-offset: 3px;
      }

      &:has(:focus-visible) {
        outline: 3px solid var(--action);
        outline-offset: 3px;
      }
    }

    input {
      position: absolute;
      opacity: 0;
    }
  }

  .switches {
    display: grid;
    gap: var(--space-2);
  }
</style>
