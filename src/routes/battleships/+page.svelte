<script lang="ts">
  import { onMount } from 'svelte';
  import Choice from '#lib/ui/Choice.svelte';
  import NameField from '#lib/ui/NameField.svelte';
  import StartPage from '#lib/components/StartPage.svelte';
  import RulesSheet from '#lib/games/battleships/views/RulesSheet.svelte';
  import Sketch from '#lib/games/battleships/views/Sketch.svelte';
  import { LEVELS } from '#lib/games/battleships/describe.ts';
  import type { Level } from '#lib/games/battleships/ai.ts';
  import { hostMatch, newMatch, GAME, type Mode } from '#lib/games/battleships/match.svelte.ts';
  import { DEFAULT_RULES, isRules, rulesLabel, type Rules } from '#lib/games/battleships/rules.ts';
  import { cleanName, otherColour, settings } from '#lib/store/settings.svelte.ts';

  const KEY = 'napkin:battleships';

  let mode: Mode = $state('computer');
  let level: Level = $state('easy');
  let rules: Rules = $state({ ...DEFAULT_RULES });
  let second = $state('');
  let rulesOpen = $state(false);

  onMount(() => {
    try {
      const last = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      if (['computer', 'local', 'online'].includes(last.mode)) mode = last.mode;
      if (last.level in LEVELS) level = last.level;
      if (isRules(last.rules)) rules = last.rules;
      second = typeof last.second === 'string' ? last.second : '';
    } catch {
      // first visit, defaults it is
    }
  });

  const remember = () => localStorage.setItem(KEY, JSON.stringify({ mode, level, rules, second }));

  const modes = [
    { value: 'computer' as const, label: 'The computer', hint: 'On your own, no signal needed' },
    { value: 'local' as const, label: 'This phone', hint: 'Pass it between you' },
    { value: 'online' as const, label: 'Another phone', hint: 'Send a link, a QR code or a code' }
  ];

  const levels = Object.entries(LEVELS).map(([value, { label }]) => ({
    value: value as Level,
    label
  }));

  function create() {
    remember();
    const me = cleanName(settings.name);
    const colours = [settings.colour, otherColour(settings.colour)] as [
      typeof settings.colour,
      typeof settings.colour
    ];
    if (mode === 'online') return hostMatch({ rules, names: [me || 'Player 1', ''], colours });
    return newMatch({
      mode,
      rules,
      level,
      colours,
      names:
        mode === 'computer'
          ? [me || 'You', 'Computer']
          : [me || 'Player 1', cleanName(second) || 'Player 2']
    });
  }
</script>

<svelte:head>
  <title>Battleships: play online, on one phone or against the computer</title>
  <meta
    name="description"
    content="Free battleships for two phones, one phone or you against the computer. Classic, 1967, Russian and German rules. No ads, no account."
  />
  <link rel="canonical" href="https://napkin.peng.ly/battleships" />
</svelte:head>

<StartPage
  game={GAME}
  intro="A 10 by 10 grid each. Sink their fleet before they sink yours."
  {mode}
  rules={rulesLabel(rules)}
  onrules={() => (rulesOpen = true)}
  {create}
>
  {#snippet sketch()}<Sketch />{/snippet}

  <Choice legend="Who are you playing?" stacked options={modes} bind:value={mode} />

  {#if mode === 'computer'}
    <Choice
      legend="How good is it?"
      options={levels}
      note="{LEVELS[level].hint}."
      bind:value={level}
    />
  {:else if mode === 'local'}
    <div class="names">
      <NameField label="Player 1" placeholder="Player 1" bind:value={settings.name} />
      <NameField label="Player 2" placeholder="Player 2" bind:value={second} />
    </div>
  {:else}
    <NameField
      label="Your name, so they know it's you"
      placeholder="Player 1"
      bind:value={settings.name}
    />
  {/if}
</StartPage>

<RulesSheet bind:open={rulesOpen} bind:rules computer={mode === 'computer'} onchange={remember} />

<style>
  .names {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
    gap: var(--space-4);
  }
</style>
