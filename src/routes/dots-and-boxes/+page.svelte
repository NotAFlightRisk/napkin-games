<script lang="ts">
  import { onMount } from 'svelte';
  import Choice from '#lib/ui/Choice.svelte';
  import NameField from '#lib/ui/NameField.svelte';
  import StartPage from '#lib/components/StartPage.svelte';
  import RulesSheet from '#lib/games/dots-and-boxes/views/RulesSheet.svelte';
  import Sketch from '#lib/games/dots-and-boxes/views/Sketch.svelte';
  import { LEVELS } from '#lib/games/dots-and-boxes/describe.ts';
  import type { Level } from '#lib/games/dots-and-boxes/ai.ts';
  import { MAX_SEATS, MIN_SEATS } from '#lib/games/dots-and-boxes/game.ts';
  import { GAME, hostMatch, newMatch, type Mode } from '#lib/games/dots-and-boxes/match.svelte.ts';
  import {
    DEFAULT_RULES,
    isRules,
    rulesLabel,
    type Rules
  } from '#lib/games/dots-and-boxes/rules.ts';
  import { cleanName, settings } from '#lib/store/settings.svelte.ts';

  const KEY = 'napkin:dots-and-boxes';
  const COUNTS = Array.from({ length: MAX_SEATS - MIN_SEATS + 1 }, (_, at) => at + MIN_SEATS);

  let mode: Mode = $state('computer');
  let level: Level = $state('easy');
  let seats = $state(2);
  let rules: Rules = $state({ ...DEFAULT_RULES });
  let others: string[] = $state(['', '', '']);
  let rulesOpen = $state(false);

  onMount(() => {
    try {
      const last = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      if (['computer', 'local', 'online'].includes(last.mode)) mode = last.mode;
      if (last.level in LEVELS) level = last.level;
      if (COUNTS.includes(last.seats)) seats = last.seats;
      if (isRules(last.rules)) rules = last.rules;
      if (Array.isArray(last.others)) others = others.map((_, at) => String(last.others[at] ?? ''));
    } catch {
      // first visit, defaults it is
    }
  });

  const remember = () =>
    localStorage.setItem(KEY, JSON.stringify({ mode, level, seats, rules, others }));

  const modes = [
    { value: 'computer' as const, label: 'The computer', hint: 'On your own, no signal needed' },
    { value: 'local' as const, label: 'This phone', hint: 'Pass it round the table' },
    { value: 'online' as const, label: 'Other phones', hint: 'Send a link, a QR code or a code' }
  ];

  const levels = Object.entries(LEVELS).map(([value, { label }]) => ({
    value: value as Level,
    label
  }));

  const counts = $derived(
    COUNTS.map((count) => ({
      value: count,
      label: String(mode === 'computer' ? count - 1 : count)
    }))
  );

  const computers = (count: number) =>
    count === 1 ? ['Computer'] : Array.from({ length: count }, (_, at) => `Computer ${at + 1}`);

  function create() {
    remember();
    const me = cleanName(settings.name);
    const setup = { rules, seats, colour: settings.colour, level };
    if (mode === 'online') return hostMatch({ ...setup, names: [me] });
    const local = others
      .slice(0, seats - 1)
      .map((name, at) => cleanName(name) || `Player ${at + 2}`);
    return newMatch({
      ...setup,
      mode,
      names:
        mode === 'computer' ? [me || 'You', ...computers(seats - 1)] : [me || 'Player 1', ...local]
    });
  }
</script>

<svelte:head>
  <title>Dots and Boxes: play online, on one phone or against the computer</title>
  <meta
    name="description"
    content="Free Dots and Boxes for 2 to 4 players, on one phone, across phones or against the computer. No ads, no account."
  />
  <link rel="canonical" href="https://napkin.peng.ly/dots-and-boxes" />
</svelte:head>

<StartPage
  game={GAME}
  intro="Take turns joining two dots. Finish a box and it's yours, and you go again. Most boxes wins."
  {mode}
  rules={rulesLabel(rules)}
  onrules={() => (rulesOpen = true)}
  {create}
>
  {#snippet sketch()}<Sketch />{/snippet}

  <Choice legend="Who are you playing?" stacked options={modes} bind:value={mode} />

  <Choice
    legend={mode === 'computer' ? 'How many computers?' : 'How many players?'}
    options={counts}
    bind:value={seats}
  />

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
      {#each others.slice(0, seats - 1), at (at)}
        <NameField label="Player {at + 2}" placeholder="Player {at + 2}" bind:value={others[at]} />
      {/each}
    </div>
  {:else}
    <NameField
      label="Your name, so they know it's you"
      placeholder="Player 1"
      bind:value={settings.name}
    />
  {/if}
</StartPage>

<RulesSheet bind:open={rulesOpen} bind:rules onchange={remember} />

<style>
  .names {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
    gap: var(--space-4);
  }
</style>
