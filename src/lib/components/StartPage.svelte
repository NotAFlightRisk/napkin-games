<script lang="ts">
  import { goto } from '$app/navigation';
  import type { Snippet } from 'svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import { GAMES, joinPathFrom, playPath, type GameKey } from '#lib/games/index.ts';
  import { track } from '#lib/plausible.ts';
  import { save, type Saved } from '#lib/store/db.svelte.ts';
  import { saveSettings } from '#lib/store/settings.svelte.ts';

  type Props = {
    game: GameKey;
    intro: string;
    mode: 'computer' | 'local' | 'online';
    rules: string;
    onrules: () => void;
    create: () => Saved | Promise<Saved>;
    sketch: Snippet;
    children: Snippet;
  };
  let { game, intro, mode, rules, onrules, create, sketch, children }: Props = $props();

  let busy = $state(false);
  let problem = $state('');
  let code = $state('');

  async function play() {
    busy = true;
    problem = '';
    saveSettings();
    try {
      const record = await create();
      await save(record);
      track('Game started', { mode, game });
      await goto(playPath(game, record.id));
    } catch {
      problem =
        mode === 'online'
          ? "Couldn't reach the game server. Check your signal and try again."
          : "Couldn't save the game on this phone. Its storage might be full.";
      busy = false;
    }
  }

  // join links have no route of their own, the host serves one page for all of them
  const target = $derived(joinPathFrom(game, code));

  function join(event: SubmitEvent) {
    event.preventDefault();
    if (target) location.assign(target);
  }
</script>

<main class="page">
  <div class="game">
    <header>
      <a class="back" href="/" aria-label="Home"><Icon name="back" /></a>
      <h1>{GAMES[game].title}</h1>
    </header>
    <p class="intro">{intro}</p>
    <div class="art {game}">{@render sketch()}</div>
  </div>

  <div class="setup">
    <div class="choices">
      {@render children()}

      <button type="button" class="rules" onclick={onrules}>
        <span class="what">Rules</span>
        <span class="which">{rules}</span>
        <Icon name="gear" />
      </button>

      <form class="code" onsubmit={join}>
        <label for="code">Got a code from someone?</label>
        <div class="row">
          <input
            id="code"
            bind:value={code}
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            placeholder="K7QXD"
          />
          <button class="button" disabled={!target}>Join</button>
        </div>
      </form>
    </div>

    <footer>
      {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
      <button type="button" class="button primary" disabled={busy} onclick={play}>
        {busy ? 'Setting up' : 'Play'}
      </button>
    </footer>
  </div>
</main>

<style>
  .page {
    display: grid;
    grid-template-rows: auto 1fr;
    gap: var(--space-5);
    min-height: 100dvh;
    max-width: var(--page);
    margin: 0 auto;
    padding: max(var(--space-3), env(safe-area-inset-top)) var(--gutter) 0;
  }

  .game,
  .setup,
  .choices {
    display: grid;
    align-content: start;
    gap: var(--space-5);
  }

  .setup {
    grid-template-rows: 1fr auto;
  }

  .choices {
    container-type: inline-size;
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

  .intro {
    color: var(--text-muted);
  }

  .art {
    display: none;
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
      min-height: var(--tap);
      padding: 0 var(--space-4);
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-m);
      background: var(--surface-raised);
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

  @media (min-width: 52rem) {
    .page {
      grid-template: auto / 5fr 6fr;
      align-items: start;
      column-gap: var(--space-8);
      max-width: var(--page-wide);
      padding-top: var(--space-7);
    }

    header h1 {
      font-size: var(--step-4);
    }

    .art {
      display: grid;
      place-items: center;
      aspect-ratio: 4 / 3;
      padding: var(--space-6);
      border-radius: var(--radius-l);
      background: var(--game);

      &.dots-and-boxes {
        background: var(--paper);
        box-shadow: inset 0 0 0 1px var(--line);
      }
    }
  }
</style>
