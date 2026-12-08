<script lang="ts">
  import Choice from '#lib/ui/Choice.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Switch from '#lib/ui/Switch.svelte';
  import { fleetOf, marksWater, presetOf, PRESETS, type Rules } from '../rules.ts';

  type Props = { open: boolean; rules: Rules; computer?: boolean; onchange?: () => void };
  let { open = $bindable(), rules = $bindable(), computer = false, onchange }: Props = $props();

  const preset = $derived(presetOf(rules)?.key ?? 'custom');

  const presetOptions = PRESETS.map(({ key, name, blurb }) => ({
    value: key,
    label: name,
    hint: blurb
  }));

  function pick(key: string) {
    const chosen = PRESETS.find((option) => option.key === key);
    if (chosen) rules = { ...chosen.rules };
    onchange?.();
  }

  const fleetLine = $derived.by(() => {
    const counts = new Map<string, { size: number; count: number }>();
    for (const { name, size } of fleetOf(rules)) {
      counts.set(name, { size, count: (counts.get(name)?.count ?? 0) + 1 });
    }
    return [...counts].map(([name, { size, count }]) =>
      count > 1 ? `${count} ${name}s (${size})` : `${name} (${size})`
    );
  });
</script>

<Sheet title="Rules" bind:open>
  <Choice legend="Start from" stacked options={presetOptions} bind:value={() => preset, pick} />

  <p class="fleet">
    <span class="label">Fleet</span>
    {fleetLine.join(', ')}
  </p>

  <div class="settings">
    <Choice
      legend="Ships may touch"
      options={[
        { value: 'yes', label: 'Yes' },
        { value: 'corners', label: 'Corners only' },
        { value: 'no', label: 'No' }
      ]}
      bind:value={rules.touch}
      {onchange}
    />
    {#if marksWater(rules)}
      <p class="note">Water round a sunk ship gets marked for you, since nothing can sit there.</p>
    {/if}

    <Switch
      label="Name the ship on a hit"
      hint={'"Hit, Destroyer" rather than just "Hit"'}
      bind:checked={rules.nameOnHit}
      {onchange}
    />

    <Choice
      legend="When a ship sinks"
      options={[
        { value: 'name', label: 'Name it' },
        { value: 'sunk', label: 'Just say sunk' }
      ]}
      bind:value={rules.sunkCall}
      {onchange}
    />

    <Switch
      label="Shoot again after a hit"
      hint="A miss passes the turn"
      bind:checked={rules.againOnHit}
      {onchange}
    />

    <Choice
      legend="Who starts"
      stacked
      options={[
        { value: 'loser', label: 'Whoever lost last', hint: 'A coin toss the first time' },
        { value: 'host', label: 'Always the same one', hint: 'The host, or player 1' },
        { value: 'alternate', label: 'Take turns' }
      ]}
      bind:value={rules.starts}
      {onchange}
    />
  </div>

  {#if computer && rules.touch !== 'yes'}
    <p class="note">
      The computer is tuned on Classic. With a no-touch fleet, Hard is only a few shots better than
      Medium.
    </p>
  {/if}
</Sheet>

<style>
  .fleet {
    display: grid;
    gap: var(--space-1);
    font-size: var(--step--1);

    .label {
      font-weight: 650;
      color: var(--text-muted);
    }
  }

  .settings {
    display: grid;
    gap: var(--space-5);
    padding-top: var(--space-5);
    border-top: 1px solid var(--line);
  }

  .note {
    margin-top: calc(var(--space-3) * -1);
    font-size: var(--step--1);
    color: var(--text-muted);
  }
</style>
