<script lang="ts">
  import { goto } from '$app/navigation';
  import { onMount, untrack } from 'svelte';
  import Battle from './Battle.svelte';
  import Board from './Board.svelte';
  import Over from './Over.svelte';
  import Placement from './Placement.svelte';
  import Lobby from '#lib/components/Lobby.svelte';
  import WrongGame from '#lib/components/WrongGame.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import Notice from '#lib/ui/Notice.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { catchFocus } from '#lib/ui/focus.ts';
  import { layoutCells, type Layout } from '../board.ts';
  import { possessive } from '#lib/ui/words.ts';
  import { other, pending, type Seat, type State } from '../game.ts';
  import type { Match } from '../match.svelte.ts';
  import { fleetOf, rulesLabel, RULES_VERSION } from '../rules.ts';
  import { feel, primeSound, stayAwake } from '#lib/feedback.ts';
  import { isGame } from '#lib/games/index.ts';
  import { PROTOCOL } from '#lib/net/protocol.ts';
  import { forceUpdate } from '#lib/update.ts';

  let { match }: { match: Match } = $props();

  const AWAY_LIMIT = 5 * 60_000;
  const ENDED = {
    refused: [
      "They didn't let you in",
      'Ask them for the link instead, or start a game of your own.'
    ],
    full: ['That game already has two players', 'Ask whoever sent it for a new link.'],
    gone: [
      "That game isn't there",
      "Either the code's not right, or nobody's moved in a day. Check it with whoever sent it, or start a new one."
    ],
    swapped: ['The host let someone else in', 'If that was a mistake, ask them for a new link.'],
    replaced: ["This game's open somewhere else", 'Another tab or phone picked it up.']
  };

  const record = $derived(match.record);
  const game = $derived(match.state);
  const local = $derived(record.mode === 'local');
  const online = $derived(record.mode === 'online');
  const me = $derived(record.me);
  const them = $derived(other(me));
  const status = $derived(match.status);
  const connected = $derived(!online || status.kind === 'online' || status.kind === 'error');

  /** Whose boards the game wants on screen. In pass-and-play, whoever's turn it is */
  const active: Seat = $derived.by(() => {
    if (!local) return me;
    if (game.phase === 'placing') return game.ready[0] ? 1 : 0;
    return game.turn;
  });

  let viewer: Seat = $state(untrack(() => active));
  // after a reload mid-game, nobody's boards show until the right person says so
  let covered = $state(untrack(() => local && game.phase !== 'over' && record.log.length > 1));
  let quitting = $state(false);
  let slow = $state(false);
  let now = $state(Date.now());
  let main: HTMLElement | undefined = $state();

  const seat: Seat = $derived(local ? viewer : me);
  const passing = $derived(local && seat !== active && game.phase !== 'over');

  const names = $derived.by(() => {
    const shown = [...record.names] as [string, string];
    if (!local) shown[me] = 'You';
    if (record.mode === 'computer') shown[1] = 'The computer';
    if (online && !shown[them]) shown[them] = 'Them';
    return shown;
  });

  const queued = $derived.by(() => {
    const body = record.outbox.find((item) => item.body.t === 'shot')?.body;
    return body?.t === 'shot' ? body.at : undefined;
  });

  const canFire = $derived(
    game.phase === 'playing' &&
      game.turn === seat &&
      !passing &&
      !pending(game) &&
      queued === undefined
  );

  const turnLine = $derived.by(() => {
    if (passing) return `${possessive(names[active])} go next`;
    if (game.turn !== seat) {
      return record.mode === 'computer'
        ? 'The computer is thinking'
        : `${possessive(names[game.turn])} go`;
    }
    if (pending(game) || queued !== undefined) return 'Firing';
    return local ? `${names[seat]}, your go` : 'Your go';
  });

  const theirs = $derived(match.presence.find((one) => one.seat === them));
  const away = $derived(online && game.phase !== 'over' && theirs !== undefined && !theirs.online);
  const awayLong = $derived(away && now - theirs!.seen > AWAY_LIMIT);
  const readied = $derived(online ? match.readied : game.ready[seat]);
  const guestIn = $derived(
    match.presence.some((one) => one.seat === 1) || game.ready[1] || game.phase !== 'placing'
  );
  const lobby = $derived(online && record.room?.host && connected && !guestIn);
  const canSwap = $derived(
    online && record.room?.host && guestIn && game.phase === 'placing' && !game.ready[1]
  );

  const banner = $derived.by(() => {
    if (match.saveFailed) return "Couldn't save the last move on this phone. Is its storage full?";
    if (online && !connected && game.phase !== 'setup' && status.kind !== 'ended')
      return 'Reconnecting';
    if (away) return `${names[them]} is reconnecting`;
    return undefined;
  });

  const ships = (layout: Layout | null) =>
    layout ? (layoutCells(fleetOf(record.rules), layout, record.rules.touch) ?? []) : [];

  const headline = $derived.by(() => {
    if (game.left !== undefined) {
      return game.left === me && !local ? 'You left the game' : `${names[game.left]} left the game`;
    }
    return game.winner === me && !local ? 'You won' : `${names[game.winner!]} won`;
  });

  const endLayouts = $derived.by((): [Layout | null, Layout | null] => {
    if (!online) return record.layouts;
    const shown: [Layout | null, Layout | null] = [null, null];
    shown[me] = record.layouts[me];
    shown[them] = game.reveals[them]?.layout ?? null;
    return shown;
  });

  const rematch = $derived.by(() => {
    if (!online) return { label: 'Play again', busy: false, line: undefined };
    if (game.left !== undefined) return { label: 'New game', busy: false, line: undefined };
    const [mine, yours] = [game.rematch[me], game.rematch[them]];
    if (mine && yours) return { label: 'Rematch', busy: true, line: 'Setting up the next game' };
    if (mine) return { label: 'Rematch', busy: true, line: `Waiting for ${names[them]}` };
    return {
      label: 'Rematch',
      busy: false,
      line: yours ? `${names[them]} wants a rematch` : undefined
    };
  });

  const behind = $derived(
    status.kind === 'version' && (status.protocol > PROTOCOL || status.rules > RULES_VERSION)
  );

  const keyOf = (last: State['last']) => (last ? `${last.by}:${last.at}` : '');
  let heard = untrack(() => keyOf(match.state.last));

  $effect(() => {
    const last = game.last;
    if (keyOf(last) === heard) return;
    heard = keyOf(last);
    const res = last && game.shots[last.by].find((shot) => shot.at === last.at)?.res;
    if (res) feel(!res.hit ? 'miss' : res.sunk ? 'sunk' : 'hit');
  });

  $effect(() => {
    void stayAwake(game.phase !== 'over');
  });

  const screen = $derived(`${covered}:${lobby}:${game.phase}:${readied}`);
  let shown = untrack(() => screen);

  $effect(() => {
    if (screen === shown) return;
    shown = screen;
    void catchFocus(main);
  });

  $effect(() => {
    if (status.kind !== 'waiting') return;
    const nudge = setTimeout(() => (slow = true), 10_000);
    return () => {
      clearTimeout(nudge);
      slow = false;
    };
  });

  $effect(() => {
    if (record.nextId) void goto(`/battleships/play?game=${record.nextId}`, { replaceState: true });
  });

  function back() {
    if (document.visibilityState !== 'visible') return;
    match.wake();
    void stayAwake(match.state.phase !== 'over');
  }

  function playAgain() {
    if (online && game.left !== undefined) return goto('/battleships');
    return match.rematch();
  }

  function show() {
    viewer = active;
    covered = false;
  }

  async function cancel() {
    await match.forget();
    await goto('/battleships');
  }

  async function end() {
    quitting = false;
    await match.leave(local ? seat : me);
  }

  onMount(() => {
    const tick = setInterval(() => (now = Date.now()), 15_000);
    return () => {
      clearInterval(tick);
      void stayAwake(false);
    };
  });
</script>

<svelte:document onvisibilitychange={back} />
<svelte:window ononline={back} onpointerdown={primeSound} onkeydown={primeSound} />

{#snippet pass()}
  {#if passing}
    <div class="pass">
      <button type="button" class="button primary" onclick={() => (covered = true)}>
        Pass to {names[active]}
      </button>
    </div>
  {/if}
{/snippet}

<div class="table" inert={covered}>
  <header class="top">
    <a class="icon" href="/" aria-label="Home"><Icon name="back" /></a>
    <div class="title">
      <h1>Battleships</h1>
      <p>{rulesLabel(record.rules)} rules</p>
    </div>
    {#if (game.phase === 'placing' || game.phase === 'playing') && status.kind !== 'ended'}
      <button type="button" class="button quiet" onclick={() => (quitting = true)}>
        <Icon name="flag" /> End
      </button>
    {/if}
  </header>

  {#if banner}
    <p class="banner" role="status">
      {banner}
      {#if awayLong}
        <button type="button" class="button" onclick={() => match.leave(them)}>End the game</button>
      {/if}
    </p>
  {/if}

  <main bind:this={main}>
    {#if status.kind === 'ended' && game.phase !== 'over'}
      {@const [title, line] = ENDED[status.why]}
      <Notice {title}>
        <p>{line}</p>
        {#if status.why === 'replaced'}
          <button type="button" class="button primary" onclick={() => location.reload()}>
            Play it here
          </button>
        {:else}
          <a class="button primary" href="/battleships">Start a new game</a>
        {/if}
      </Notice>
    {:else if status.kind === 'version' && status.game !== 'battleships' && isGame(status.game)}
      <WrongGame game={status.game} code={record.room!.code} onleave={() => match.forget()} />
    {:else if status.kind === 'version'}
      <Notice title="One of you needs to update">
        {#if behind}
          <p>This phone has an older version of Napkin Games than the game needs.</p>
          <button type="button" class="button primary" onclick={forceUpdate}>
            Update this phone
          </button>
        {:else}
          <p>
            Their phone has an older version. Ask them to reload Napkin Games, then start a new
            game.
          </p>
        {/if}
      </Notice>
    {:else if game.phase === 'over'}
      <Over
        rules={record.rules}
        state={game}
        {names}
        colours={record.colours}
        layouts={endLayouts}
        {headline}
        score={match.score}
        checked={match.checked}
        checking={online && game.left === undefined && !match.checked}
        rematchLine={rematch.line}
        rematchLabel={rematch.label}
        rematchBusy={rematch.busy}
        onrematch={playAgain}
      />
    {:else if lobby}
      <Lobby
        game="battleships"
        code={record.room!.code}
        secret={record.room!.secret}
        knocks={match.knocks}
        onadmit={match.admit}
        onrefuse={match.refuse}
      />
    {:else if game.phase === 'setup'}
      <Notice title={status.kind === 'waiting' ? 'Knocking' : 'Joining'}>
        <p>
          {status.kind === 'waiting'
            ? 'Waiting for them to let you in.'
            : online && !connected
              ? 'Connecting to the game.'
              : 'Getting the rules from the other phone.'}
        </p>
        {#if status.kind === 'waiting'}
          {#if slow}
            <p role="status">Still waiting. They need to tap Let them in on their phone.</p>
          {/if}
          <button type="button" class="button" onclick={cancel}>Cancel</button>
        {/if}
      </Notice>
    {:else if game.phase === 'placing' && !readied}
      {#if canSwap}
        <p class="with">
          Playing with {names[1]}.
          <button type="button" class="link" onclick={match.swapGuest}>Not them?</button>
        </p>
      {/if}
      <Placement
        rules={record.rules}
        layout={record.layouts[seat]!}
        heading={local ? `${names[seat]}, place your ships` : 'Place your ships'}
        tint="var(--player-{record.colours[seat]})"
        onchange={(layout) => match.place(seat, layout)}
        onready={() => match.ready(seat)}
      />
    {:else if game.phase === 'placing'}
      <section class="waiting split" aria-labelledby="waiting">
        <h2 id="waiting">
          {passing ? 'Ready' : `Waiting for ${names[them]} to place their ships`}
        </h2>
        <div class="stage">
          <Board
            label="{possessive(names[seat])} fleet"
            tint="var(--player-{record.colours[seat]})"
            ships={ships(record.layouts[seat]).map((cells) => ({ cells }))}
          />
        </div>
        {@render pass()}
      </section>
    {:else}
      <Battle
        rules={record.rules}
        state={game}
        {seat}
        {names}
        colours={record.colours}
        layout={record.layouts[seat]}
        {turnLine}
        {canFire}
        {queued}
        onfire={(cell) => match.fire(cell)}
        children={pass}
      />
    {/if}
  </main>
</div>

{#if covered}
  <div class="cover" role="dialog" aria-modal="true" aria-labelledby="cover">
    <h2 id="cover">{possessive(names[active])} go</h2>
    <p>Hand the phone over. No peeking, {names[other(active)]}.</p>
    <button
      type="button"
      class="button primary"
      onclick={show}
      {@attach (button) => button.focus()}
    >
      Show {possessive(names[active])} boards
    </button>
  </div>
{/if}

<Sheet title="End this game?" bind:open={quitting}>
  <p>It won't count towards the score.</p>
  <div class="choices">
    <button type="button" class="button primary" onclick={end}>End it</button>
    <button type="button" class="button" onclick={() => (quitting = false)}>Keep playing</button>
  </div>
</Sheet>

<style>
  .table {
    display: grid;
    align-content: start;
    gap: var(--space-4);
    max-width: var(--page-full);
    min-height: 100dvh;
    margin: 0 auto;
    padding: max(var(--space-3), env(safe-area-inset-top)) var(--gutter)
      max(var(--space-6), env(safe-area-inset-bottom));
  }

  main {
    display: grid;
    gap: var(--space-4);
    width: 100%;
    max-width: var(--page);
    margin: 0 auto;

    &:has(:global(.battle)) {
      max-width: none;
    }
  }

  .top {
    display: flex;
    align-items: center;
    gap: var(--space-2);

    .title {
      flex: 1;

      h1 {
        font-size: var(--step-1);
        font-weight: 800;
      }

      p {
        font-size: var(--step--1);
        color: var(--text-muted);
      }
    }
  }

  .icon {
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

  .banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-m);
    background: var(--surface-sunken);
    font-size: var(--step--1);
    font-weight: 650;
  }

  .with {
    font-size: var(--step--1);
    color: var(--text-muted);
  }

  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--text);
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }

  .waiting {
    display: grid;
    row-gap: var(--space-4);

    h2 {
      margin-bottom: var(--space-2);
      font-size: var(--step-2);
      font-weight: 800;
      text-align: center;
    }
  }

  .pass {
    position: sticky;
    bottom: 0;
    display: grid;
    padding: var(--space-4) 0 max(var(--space-2), env(safe-area-inset-bottom));
    background: linear-gradient(to top, var(--surface) 70%, transparent);
  }

  .cover {
    position: fixed;
    inset: 0;
    z-index: 10;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: var(--space-4);
    padding: var(--gutter);
    background: var(--game);
    color: var(--on-game);
    text-align: center;

    h2 {
      font-size: var(--step-4);
      font-weight: 850;
    }

    p {
      max-width: 22rem;
      color: var(--on-game-muted);
    }

    .button {
      margin-top: var(--space-4);
      background: var(--on-game);
      color: var(--game);
    }
  }

  .choices {
    display: grid;
    gap: var(--space-2);
  }

  @media (min-width: 52rem) {
    main {
      max-width: none;
    }

    .with {
      text-align: center;
    }

    .waiting h2 {
      text-align: start;
    }

    .pass {
      align-self: start;
      padding: 0 0 var(--space-2);
      background: none;
    }
  }
</style>
