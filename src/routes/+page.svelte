<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import Napkin from '#lib/components/Napkin.svelte';
  import SettingsSheet from '#lib/components/SettingsSheet.svelte';
  import * as battleships from '#lib/games/battleships/describe.ts';
  import { replay as replayShips } from '#lib/games/battleships/game.ts';
  import type { MatchRecord as ShipsRecord } from '#lib/games/battleships/match.svelte.ts';
  import * as dots from '#lib/games/dots-and-boxes/describe.ts';
  import { replay as replayDots } from '#lib/games/dots-and-boxes/game.ts';
  import type { MatchRecord as DotsRecord } from '#lib/games/dots-and-boxes/match.svelte.ts';
  import { GAMES, playPath } from '#lib/games/index.ts';
  import { live } from '#lib/store/db.svelte.ts';
  import { takeUpdate } from '#lib/update.ts';

  type AnyRecord = ShipsRecord | DotsRecord;

  let games: AnyRecord[] = $state([]);

  /** Who and where, in the words each game uses. Saves from before the rename are battleships */
  const lines = (game: AnyRecord) => {
    if (game.game === 'dots-and-boxes') {
      const state = replayDots(game.log);
      return { kind: game.game, who: dots.against(game, state), where: dots.whereAt(game, state) };
    }
    const state = replayShips(game.log);
    const [who, where] = [battleships.against(game), battleships.whereAt(game, state)];
    return { kind: 'battleships' as const, who, where };
  };
  let settingsOpen = $state(false);

  onMount(() => {
    takeUpdate();
    live<AnyRecord>()
      .then((found) => (games = found))
      .catch(() => (games = []));
  });
</script>

<svelte:head>
  <title>Napkin Games: battleships, dots and boxes and other paper games, on your phone</title>
  <meta
    name="description"
    content="Battleships and Dots and Boxes against the computer, on one phone or across phones. Free, no ads, no account. Send a link or a QR code and play."
  />
  <meta property="og:title" content="Napkin Games" />
  <meta
    property="og:description"
    content="Battleships and Dots and Boxes with the rules you grew up with. The computer, one phone or a few."
  />
  <meta property="og:image" content="https://napkin.peng.ly/og.png" />
  <link rel="canonical" href="https://napkin.peng.ly/" />
</svelte:head>

<div class="page">
  <header>
    <p class="wordmark">Napkin Games</p>
    <button
      type="button"
      class="icon-button"
      aria-label="Settings"
      onclick={() => (settingsOpen = true)}
    >
      <Icon name="gear" size="1.4rem" />
    </button>
  </header>

  <main>
    <div class="hero">
      <div class="art"><Napkin /></div>
      <h1>Paper games, without the paper.</h1>
    </div>

    {#if games.length}
      <section aria-labelledby="continue">
        <h2 id="continue">Carry on</h2>
        <ul class="games">
          {#each games as game (game.id)}
            {@const { kind, who, where } = lines(game)}
            <li>
              <a href={playPath(kind, game.id)}>
                <span class="what">{GAMES[kind].title}</span>
                <span class="who">{who}</span>
                <span class="where">{where}</span>
                <span class="when">{battleships.ago(game.updated)}</span>
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <section aria-labelledby="games">
      <h2 id="games" class="visually-hidden">Games</h2>
      <a class="tile" href="/battleships">
        <svg class="sketch" viewBox="0 0 164 120" aria-hidden="true">
          {#each [0, 1, 2, 3, 4, 5, 6, 7] as line (line)}
            <line x1={5 + line * 22} y1="5" x2={5 + line * 22} y2="115" />
          {/each}
          {#each [0, 1, 2, 3, 4, 5] as line (line)}
            <line x1="5" y1={5 + line * 22} x2="159" y2={5 + line * 22} />
          {/each}
          <rect class="ship" x="30" y="8" width="60" height="16" rx="5" />
          <line class="strike" x1="27" y1="16" x2="93" y2="16" />
          <rect class="ship" x="140" y="30" width="16" height="60" rx="5" />
          <g class="hit">
            <line x1="142" y1="54" x2="154" y2="66" />
            <line x1="154" y1="54" x2="142" y2="66" />
          </g>
          <circle class="miss" cx="38" cy="82" r="3.5" />
          <circle class="miss" cx="82" cy="104" r="3.5" />
          <circle class="miss" cx="104" cy="38" r="3.5" />
        </svg>
        <span class="name">Battleships</span>
        <span class="line">With the rules you grew up with</span>
        <span class="go"><Icon name="arrow" /></span>
      </a>
      <a class="tile paper" href="/dots-and-boxes">
        <svg class="sketch" viewBox="0 0 164 120" aria-hidden="true">
          <rect class="box mine" x="30" y="16" width="32" height="32" />
          <rect class="box theirs" x="62" y="48" width="32" height="32" />
          <path class="mine" d="M30 16H62V48H30ZM62 48V80" />
          <path class="theirs" d="M62 48H94V80H62M94 48V16H126M126 48V80H158" />
          {#each [16, 48, 80, 112] as y (y)}
            {#each [30, 62, 94, 126, 158] as x (x)}
              <circle class="dot" cx={x} cy={y} r="3.5" />
            {/each}
          {/each}
        </svg>
        <span class="name">Dots and Boxes</span>
        <span class="line">For two to four, round the table or across phones</span>
        <span class="go"><Icon name="arrow" /></span>
      </a>
    </section>
  </main>

  <footer>
    <a href="/about">About and privacy</a>
    <a href="https://github.com/NotAFlightRisk/napkin-games">Source on GitHub</a>
  </footer>
</div>

<SettingsSheet bind:open={settingsOpen} />

<style>
  .page {
    display: grid;
    grid-template-rows: auto 1fr auto;
    gap: var(--space-6);
    min-height: 100dvh;
    max-width: var(--page);
    margin: 0 auto;
    padding: max(var(--space-4), env(safe-area-inset-top)) var(--gutter)
      max(var(--space-5), env(safe-area-inset-bottom));
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .wordmark {
    font-size: var(--step-1);
    font-weight: 850;
    letter-spacing: -0.02em;
  }

  .icon-button {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    margin-right: calc(var(--space-3) * -1);
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--text-muted);

    &:hover {
      background: var(--surface-sunken);
      color: var(--text);
    }
  }

  main {
    display: grid;
    align-content: start;
    gap: var(--space-6);
  }

  .hero {
    display: grid;
    gap: var(--space-4);

    .art {
      width: min(100%, 19rem);
      margin-inline-start: calc(var(--space-3) * -1);
    }
  }

  h1 {
    font-size: var(--step-3);
    font-weight: 800;
    max-width: 14ch;
  }

  section {
    display: grid;
    gap: var(--space-3);
  }

  h2 {
    font-size: var(--step--1);
    font-weight: 650;
    color: var(--text-muted);
  }

  .games {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;

    a {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 2px var(--space-3);
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--line);
      border-radius: var(--radius-m);
      background: var(--surface-raised);
      text-decoration: none;

      &:hover {
        border-color: var(--line-strong);
      }
    }

    .what {
      font-weight: 700;
    }

    .who,
    .when {
      font-size: var(--step--1);
      color: var(--text-muted);
    }

    .when {
      text-align: end;
    }

    .where {
      grid-row: 1;
      grid-column: 2;
      font-size: var(--step--1);
      font-weight: 650;
      text-align: end;
    }
  }

  .tile {
    position: relative;
    display: grid;
    gap: var(--space-1);
    padding: var(--space-5);
    border-radius: var(--radius-l);
    background: var(--game);
    color: var(--on-game);
    text-decoration: none;
    overflow: hidden;
    transition: transform var(--quick) var(--ease-out);

    &:active {
      transform: scale(0.985);
    }

    .name {
      font-size: var(--step-3);
      font-weight: 850;
      letter-spacing: -0.02em;
    }

    .line {
      max-width: 17ch;
      color: var(--on-game-muted);
    }

    .go {
      position: absolute;
      right: var(--space-5);
      bottom: var(--space-5);
      display: grid;
      place-items: center;
      width: var(--tap);
      height: var(--tap);
      border-radius: 50%;
      background: var(--on-game);
      color: var(--game);
    }
  }

  .paper {
    background: var(--paper);
    box-shadow: inset 0 0 0 1px var(--line);
    color: var(--on-paper);

    .line {
      color: var(--on-paper-muted);
    }

    .go {
      background: var(--on-paper);
      color: var(--paper);
    }

    .sketch {
      .dot {
        fill: var(--on-paper);
      }

      path {
        fill: none;
        stroke-width: 3.5;
        stroke-linecap: round;
        stroke-linejoin: round;
      }

      .mine {
        stroke: var(--player-blue);
      }

      .theirs {
        stroke: var(--player-plum);
      }

      .box {
        stroke: none;
        opacity: 0.22;

        &.mine {
          fill: var(--player-blue);
        }

        &.theirs {
          fill: var(--player-plum);
        }
      }
    }
  }

  .sketch {
    width: 100%;
    max-width: 18rem;
    margin: 0 0 var(--space-4) auto;

    line {
      stroke: oklch(100% 0 0 / 0.16);
      stroke-width: 1;
    }

    .ship {
      fill: oklch(100% 0 0 / 0.2);
    }

    .strike,
    .hit line {
      stroke: var(--hit);
      stroke-width: 3.5;
      stroke-linecap: round;
    }

    .miss {
      fill: oklch(100% 0 0 / 0.75);
    }
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-5);
    font-size: var(--step--1);
    color: var(--text-muted);
  }
</style>
