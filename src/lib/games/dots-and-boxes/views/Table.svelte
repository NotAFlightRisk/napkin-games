<script lang="ts">
  import { goto } from '$app/navigation';
  import { onMount, untrack } from 'svelte';
  import Board from './Board.svelte';
  import Players from './Players.svelte';
  import Lobby from '#lib/components/Lobby.svelte';
  import WrongGame from '#lib/components/WrongGame.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import Notice from '#lib/ui/Notice.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { catchFocus } from '#lib/ui/focus.ts';
  import { gridOf, lineLabel } from '../board.ts';
  import { possessive } from '#lib/games/battleships/describe.ts';
  import type { State } from '../game.ts';
  import { coloursOf, GAME, type Match } from '../match.svelte.ts';
  import { rulesLabel, RULES_VERSION } from '../rules.ts';
  import { feel, primeSound, stayAwake } from '#lib/feedback.ts';
  import { GAMES, isGame } from '#lib/games/index.ts';
  import { PROTOCOL } from '#lib/net/protocol.ts';
  import { forceUpdate } from '#lib/update.ts';

  let { match }: { match: Match } = $props();

  const AWAY_LIMIT = 5 * 60_000;
  const HOME = GAMES[GAME].path;
  const ENDED = {
    refused: [
      "They didn't let you in",
      'Ask them for the link instead, or start a game of your own.'
    ],
    full: ['That game has everyone it needs', 'Ask whoever sent it for a new link.'],
    gone: [
      "That game isn't there",
      "Either the code's not right, or nobody's moved in a day. Check it with whoever sent it, or start a new one."
    ],
    swapped: ['The host let someone else in', 'If that was a mistake, ask them for a new link.'],
    replaced: ["This game's open somewhere else", 'Another tab or phone picked it up.']
  };

  const record = $derived(match.record);
  const game = $derived(match.state);
  const seats = $derived(game.seats || record.seats);
  const local = $derived(record.mode === 'local');
  const online = $derived(record.mode === 'online');
  const computer = $derived(record.mode === 'computer');
  const me = $derived(record.me);
  const status = $derived(match.status);
  const connected = $derived(!online || status.kind === 'online' || status.kind === 'error');
  const host = $derived(online && record.room?.host);
  const tints = $derived(
    coloursOf(me, record.colour, seats).map((colour) => `var(--player-${colour})`)
  );

  let quitting = $state(false);
  let slow = $state(false);
  let now = $state(Date.now());
  let main: HTMLElement | undefined = $state();

  const names = $derived.by(() => {
    const shown = match.names;
    if (!local) shown[me] = 'You';
    return shown;
  });

  const queued = $derived.by(() => {
    const body = record.outbox.find((item) => item.body.t === 'line')?.body;
    return body?.t === 'line' ? body.at : undefined;
  });

  const mine = $derived(local || game.turn === me);
  const canDraw = $derived(game.phase === 'playing' && mine && queued === undefined);

  const turnLine = $derived.by(() => {
    const who = names[game.turn];
    const again = game.last?.by === game.turn && game.last.took.length > 0;
    if (queued !== undefined) return 'Drawing';
    if (mine) {
      if (local) return again ? `${who} goes again` : `${possessive(who)} go`;
      return again ? 'Go again' : 'Your go';
    }
    if (computer) return `${who} is thinking`;
    return again ? `${who} goes again` : `${possessive(who)} go`;
  });

  const lastLine = $derived.by(() => {
    const last = game.last;
    if (!last) return '';
    const took = last.took.length;
    const boxes = took ? ` and took ${took === 1 ? 'a box' : 'two boxes'}` : '';
    return `${names[last.by]} drew ${lineLabel(gridOf(record.rules.size), last.at)}${boxes}.`;
  });

  const away = $derived(
    online && game.phase !== 'over' && !game.gone[me]
      ? match.presence.filter(
          ({ seat, online: on }) => seat !== me && !on && !game.gone[seat] && game.in[seat]
        )
      : []
  );
  const awayLong = $derived(away.find(({ seen }) => now - seen > AWAY_LIMIT));
  const lastTwo = $derived(game.gone.filter((gone) => !gone).length <= 2);

  const banner = $derived.by(() => {
    if (match.saveFailed) return "Couldn't save the last move on this phone. Is its storage full?";
    if (online && !connected && game.phase !== 'setup' && status.kind !== 'ended')
      return 'Reconnecting';
    if (away.length) return `${names[away[0].seat]} is reconnecting`;
    return undefined;
  });

  const missing = $derived(game.in.filter((joined) => !joined).length);
  const lobbyHeading = $derived(
    seats === 2
      ? 'Get the other phone in'
      : `Get ${missing} more ${missing === 1 ? 'phone' : 'phones'} in`
  );
  const lobby = $derived(host && connected && game.phase !== 'over' && game.phase !== 'playing');

  const gone = $derived(online && game.gone[me] && game.phase !== 'over');

  const headline = $derived.by(() => {
    if (online && game.gone[me]) return 'You left the game';
    if (game.ended === 'quit') return 'Game ended';
    if (game.ended === 'left') {
      const leavers = game.gone.flatMap((left, seat) => (left ? [seat] : []));
      return leavers.length === 1 ? `${names[leavers[0]]} left the game` : 'Everyone else left';
    }
    const [winner, ...tied] = game.winners;
    if (tied.length) return tied.length + 1 === seats ? "It's a draw" : 'A tie for first';
    return winner === me && !local ? 'You won' : `${names[winner]} won`;
  });

  const rematch = $derived.by(() => {
    if (!online) return { label: 'Play again', busy: false, line: undefined };
    if (game.ended || game.gone.some(Boolean)) return { label: '', busy: false, line: undefined };
    const waitingOn = game.rematch.flatMap((yes, seat) => (yes ? [] : [names[seat]]));
    if (!waitingOn.length)
      return { label: 'Rematch', busy: true, line: 'Setting up the next game' };
    if (game.rematch[me]) {
      return { label: 'Rematch', busy: true, line: `Waiting for ${waitingOn.join(' and ')}` };
    }
    const keen = game.rematch.some(Boolean);
    return { label: 'Rematch', busy: false, line: keen ? 'They want a rematch' : undefined };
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
    if (last) feel(last.took.length ? 'hit' : 'miss');
  });

  $effect(() => {
    void stayAwake(game.phase !== 'over');
  });

  const screen = $derived(`${lobby}:${game.phase}:${gone}`);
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
    if (record.nextId) void goto(`${HOME}/play?game=${record.nextId}`, { replaceState: true });
  });

  function back() {
    if (document.visibilityState !== 'visible') return;
    match.wake();
    void stayAwake(match.state.phase !== 'over');
  }

  async function cancel() {
    await match.forget();
    await goto(HOME);
  }

  async function end() {
    quitting = false;
    await (online ? match.leave(me) : match.quit());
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

<div class="table">
  <header class="top">
    <a class="icon" href="/" aria-label="Home"><Icon name="back" /></a>
    <div class="title">
      <h1>Dots and Boxes</h1>
      <p>{rulesLabel(record.rules)}, {seats} players</p>
    </div>
    {#if (game.phase === 'waiting' || game.phase === 'playing') && !gone && status.kind !== 'ended'}
      <button type="button" class="button quiet" onclick={() => (quitting = true)}>
        <Icon name="flag" />
        {online ? 'Leave' : 'End'}
      </button>
    {/if}
  </header>

  {#if banner}
    <p class="banner" role="status">
      {banner}
      {#if awayLong}
        <button type="button" class="button" onclick={() => match.leave(awayLong.seat)}>
          {lastTwo ? 'End the game' : 'Carry on without them'}
        </button>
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
          <a class="button primary" href={HOME}>Start a new game</a>
        {/if}
      </Notice>
    {:else if status.kind === 'version' && status.game !== GAME && isGame(status.game)}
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
            Another phone has an older version. Ask them to reload Napkin Games, then start a new
            game.
          </p>
        {/if}
      </Notice>
    {:else if game.phase === 'over' || gone}
      <section class="over split" aria-labelledby="over">
        <h2 id="over">{headline}</h2>
        <Players state={game} {names} {tints} final />
        <div class="stage">
          <Board
            {game}
            size={record.rules.size}
            {names}
            {tints}
            canDraw={false}
            ondraw={() => {}}
          />
        </div>
        {#if match.score.some(Boolean)}
          <p class="tally">
            Running score: {names
              .map((name, seat) => `${name} ${match.score[seat] ?? 0}`)
              .join(', ')}
          </p>
        {/if}
        <div class="choices">
          {#if rematch.line}<p class="hint" role="status">{rematch.line}</p>{/if}
          {#if gone || !rematch.label}
            <a class="button primary" href={HOME}>New game</a>
          {:else}
            <button
              type="button"
              class="button primary"
              disabled={rematch.busy}
              onclick={() => match.rematch()}
            >
              {rematch.label}
            </button>
            <a class="button" href={HOME}>Change the rules</a>
          {/if}
        </div>
      </section>
    {:else if lobby}
      <Lobby
        game={GAME}
        code={record.room!.code}
        secret={record.room!.secret}
        knocks={match.knocks}
        heading={lobbyHeading}
        onadmit={match.admit}
        onrefuse={match.refuse}
      >
        {#if seats > 2}
          <Players state={game} {names} {tints} joining />
        {/if}
      </Lobby>
    {:else if game.phase === 'setup' || game.phase === 'waiting'}
      <Notice
        title={status.kind === 'waiting'
          ? 'Knocking'
          : game.phase === 'waiting'
            ? "You're in"
            : 'Joining'}
      >
        <p>
          {status.kind === 'waiting'
            ? 'Waiting for them to let you in.'
            : game.phase === 'waiting'
              ? 'Waiting for everyone else to join.'
              : online && !connected
                ? 'Connecting to the game.'
                : 'Getting the rules from the other phone.'}
        </p>
        {#if game.phase === 'waiting'}
          <Players state={game} {names} {tints} joining />
        {/if}
        {#if status.kind === 'waiting'}
          {#if slow}
            <p role="status">Still waiting. They need to tap Let them in on their phone.</p>
          {/if}
          <button type="button" class="button" onclick={cancel}>Cancel</button>
        {/if}
      </Notice>
    {:else}
      <section class="play split" aria-labelledby="turn">
        <Players state={game} {names} {tints} />
        <h2 id="turn" class="turn" style:--tint={tints[game.turn]}>
          <span class="swatch" aria-hidden="true"></span>
          {turnLine}
        </h2>
        <p class="visually-hidden" aria-live="polite">{lastLine}</p>
        <div class="stage">
          <Board
            {game}
            size={record.rules.size}
            {names}
            {tints}
            {canDraw}
            {queued}
            ondraw={match.draw}
          />
        </div>
      </section>
    {/if}
  </main>
</div>

<Sheet title={online ? 'Leave this game?' : 'End this game?'} bind:open={quitting}>
  <p>
    {online && seats > 2 && !lastTwo
      ? "Everyone else can carry on without you. It won't count towards the score."
      : "It won't count towards the score."}
  </p>
  <div class="choices">
    <button type="button" class="button primary" onclick={end}>
      {online ? 'Leave' : 'End it'}
    </button>
    <button type="button" class="button" onclick={() => (quitting = false)}>Keep playing</button>
  </div>
</Sheet>

<style>
  .table {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: var(--page-full);
    min-height: 100dvh;
    margin: 0 auto;
    padding: max(var(--space-3), env(safe-area-inset-top)) var(--gutter)
      max(var(--space-6), env(safe-area-inset-bottom));
  }

  main {
    flex: 1;
    display: grid;
    align-content: start;
    gap: var(--space-4);
    width: 100%;
    max-width: var(--page);
    margin: 0 auto;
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

  .play,
  .over {
    display: grid;
    row-gap: var(--space-4);
  }

  main:has(.play) {
    align-content: stretch;
  }

  .play {
    grid-template-rows: auto auto 1fr;

    .stage {
      align-items: center;
      padding-bottom: var(--space-6);
    }
  }

  .turn {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    font-size: var(--step-2);
    font-weight: 800;
    text-align: center;

    .swatch {
      width: 0.8em;
      height: 0.8em;
      border-radius: 50%;
      background: var(--tint);
    }
  }

  .over h2 {
    font-size: var(--step-3);
    font-weight: 850;
    text-align: center;
  }

  .tally,
  .hint {
    font-size: var(--step--1);
    color: var(--text-muted);
    text-align: center;
  }

  .choices {
    display: grid;
    gap: var(--space-2);
  }

  @media (min-width: 52rem) {
    main {
      max-width: none;
    }

    .play,
    .over {
      --player-columns: 1;
    }

    .play .stage {
      padding: 0;
    }

    .turn {
      order: -1;
      justify-content: start;
      text-align: start;
    }

    .over h2,
    .tally,
    .hint {
      text-align: start;
    }
  }
</style>
