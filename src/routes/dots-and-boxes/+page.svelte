<script lang="ts">
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import Choice from '#lib/ui/Choice.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import RulesSheet from '#lib/games/dots-and-boxes/views/RulesSheet.svelte';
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
  import { joinPath } from '#lib/games/index.ts';
  import { CODE_LENGTH, CODE_PATTERN, LIMITS } from '#lib/net/protocol.ts';
  import { track } from '#lib/plausible.ts';
  import { save } from '#lib/store/db.svelte.ts';
  import { cleanName, saveSettings, settings } from '#lib/store/settings.svelte.ts';

  const KEY = 'napkin:dots-and-boxes';
  const COUNTS = Array.from({ length: MAX_SEATS - MIN_SEATS + 1 }, (_, at) => at + MIN_SEATS);

  let mode: Mode = $state('computer');
  let level: Level = $state('easy');
  let seats = $state(2);
  let rules: Rules = $state({ ...DEFAULT_RULES });
  let others: string[] = $state(['', '', '']);
  let rulesOpen = $state(false);
  let busy = $state(false);
  let problem = $state('');
  let code = $state('');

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

  async function play() {
    busy = true;
    problem = '';
    remember();
    saveSettings();
    const me = cleanName(settings.name);
    const setup = { rules, seats, colour: settings.colour, level };
    try {
      const record =
        mode === 'online'
          ? await hostMatch({ ...setup, names: [me] })
          : newMatch({
              ...setup,
              mode,
              names:
                mode === 'computer'
                  ? [me || 'You', ...computers(seats - 1)]
                  : [
                      me || 'Player 1',
                      ...others
                        .slice(0, seats - 1)
                        .map((name, at) => cleanName(name) || `Player ${at + 2}`)
                    ]
            });
      await save(record);
      track('Game started', { mode, game: GAME });
      await goto(`/dots-and-boxes/play?game=${record.id}`);
    } catch {
      problem =
        mode === 'online'
          ? "Couldn't reach the game server. Check your signal and try again."
          : "Couldn't save the game on this phone. Its storage might be full.";
      busy = false;
    }
  }

  // join links have no route of their own, the host serves one page for all of them
  const join = () => location.assign(joinPath(GAME, code.toUpperCase()));
</script>

<svelte:head>
  <title>Dots and Boxes: play online, on one phone or against the computer</title>
  <meta
    name="description"
    content="Free Dots and Boxes for 2 to 4 players, on one phone, across phones or against the computer. No ads, no account."
  />
  <link rel="canonical" href="https://napkin.peng.ly/dots-and-boxes" />
</svelte:head>

<div class="page">
  <header>
    <a class="back" href="/" aria-label="Home"><Icon name="back" /></a>
    <h1>Dots and Boxes</h1>
  </header>

  <main>
    <p class="intro">
      Take turns joining two dots. Finish a box and it's yours, and you go again. Most boxes wins.
    </p>

    <Choice legend="Who are you playing?" stacked options={modes} bind:value={mode} />

    <Choice
      legend={mode === 'computer' ? 'How many computers?' : 'How many players?'}
      options={counts}
      bind:value={seats}
    />

    {#if mode === 'computer'}
      <div class="detail">
        <Choice legend="How good is it?" options={levels} bind:value={level} />
        <p class="hint">{LEVELS[level].hint}.</p>
      </div>
    {:else if mode === 'local'}
      <div class="detail names">
        <label>
          <span>Player 1</span>
          <input bind:value={settings.name} maxlength={LIMITS.nameLength} placeholder="Player 1" />
        </label>
        {#each others.slice(0, seats - 1), at (at)}
          <label>
            <span>Player {at + 2}</span>
            <input
              bind:value={others[at]}
              maxlength={LIMITS.nameLength}
              placeholder="Player {at + 2}"
            />
          </label>
        {/each}
      </div>
    {:else}
      <div class="detail names">
        <label>
          <span>Your name, so they know it's you</span>
          <input bind:value={settings.name} maxlength={LIMITS.nameLength} placeholder="Player 1" />
        </label>
      </div>
    {/if}

    <button type="button" class="rules" onclick={() => (rulesOpen = true)}>
      <span class="what">Rules</span>
      <span class="which">{rulesLabel(rules)}</span>
      <Icon name="gear" />
    </button>

    <form
      class="code"
      onsubmit={(event) => {
        event.preventDefault();
        join();
      }}
    >
      <label for="code">Got a code from someone?</label>
      <div class="row">
        <input
          id="code"
          bind:value={code}
          maxlength={CODE_LENGTH}
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          placeholder="K7QXD"
        />
        <button class="button" disabled={!CODE_PATTERN.test(code.toUpperCase())}>Join</button>
      </div>
    </form>
  </main>

  <footer>
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    <button type="button" class="button primary" disabled={busy} onclick={play}>
      {busy ? 'Setting up' : 'Play'}
    </button>
  </footer>
</div>

<RulesSheet bind:open={rulesOpen} bind:rules onchange={remember} />

<style>
  .page {
    display: grid;
    grid-template-rows: auto 1fr auto;
    gap: var(--space-5);
    min-height: 100dvh;
    max-width: var(--page);
    margin: 0 auto;
    padding: max(var(--space-3), env(safe-area-inset-top)) var(--gutter) 0;
  }

  header {
    display: flex;
    align-items: center;
    gap: var(--space-2);

    h1 {
      font-size: var(--step-2);
      font-weight: 850;
    }
  }

  .back {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    margin-left: calc(var(--space-3) * -1);
    border-radius: 50%;
    color: var(--text-muted);

    &:hover {
      background: var(--surface-sunken);
      color: var(--text);
    }
  }

  main {
    display: grid;
    align-content: start;
    gap: var(--space-5);
  }

  .intro {
    color: var(--text-muted);
  }

  .detail {
    display: grid;
    gap: var(--space-2);
  }

  .hint {
    font-size: var(--step--1);
    color: var(--text-muted);
  }

  .names {
    gap: var(--space-4);

    label {
      display: grid;
      gap: var(--space-2);
      font-size: var(--step--1);
      font-weight: 650;
      color: var(--text-muted);
    }
  }

  input {
    min-height: var(--tap);
    padding: 0 var(--space-4);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-m);
    background: var(--surface-raised);
    font-size: var(--step-0);
  }

  .rules {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 3.5rem;
    padding: 0 var(--space-4);
    border: 1px solid var(--line);
    border-radius: var(--radius-m);
    background: var(--surface-raised);
    text-align: start;

    .what {
      color: var(--text-muted);
    }

    .which {
      flex: 1;
      font-weight: 700;
    }
  }

  .code {
    display: grid;
    gap: var(--space-2);
    padding-top: var(--space-4);
    border-top: 1px solid var(--line);

    label {
      font-size: var(--step--1);
      font-weight: 650;
      color: var(--text-muted);
    }

    .row {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: var(--space-2);
    }

    input {
      min-width: 0;
      font-family: var(--font-mono);
      letter-spacing: 0.2em;
      text-transform: uppercase;
    }
  }

  footer {
    position: sticky;
    bottom: 0;
    display: grid;
    gap: var(--space-3);
    padding: var(--space-4) 0 max(var(--space-4), env(safe-area-inset-bottom));
    background: linear-gradient(to top, var(--surface) 75%, transparent);
  }

  .problem {
    color: var(--danger);
    font-size: var(--step--1);
  }
</style>
