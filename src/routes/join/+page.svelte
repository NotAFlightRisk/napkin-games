<script lang="ts">
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import Notice from '#lib/ui/Notice.svelte';
  import * as battleships from '#lib/games/battleships/match.svelte.ts';
  import { DEFAULT_RULES } from '#lib/games/battleships/rules.ts';
  import * as dots from '#lib/games/dots-and-boxes/match.svelte.ts';
  import { DEFAULT_RULES as DOTS_RULES } from '#lib/games/dots-and-boxes/rules.ts';
  import { GAMES, isGame, playPath, type GameKey } from '#lib/games/index.ts';
  import { CODE_PATTERN, LIMITS } from '#lib/net/protocol.ts';
  import { live, save, type Saved } from '#lib/store/db.svelte.ts';
  import { cleanName, otherColour, saveSettings, settings } from '#lib/store/settings.svelte.ts';

  let code = $state('');
  let secret = $state('');
  let game: GameKey = $state('battleships');
  let ready = $state(false);
  let busy = $state(false);
  let problem = $state('');

  const valid = $derived(CODE_PATTERN.test(code));
  const title = $derived(GAMES[game].title);

  onMount(async () => {
    code = (location.pathname.split('/')[2] ?? '').toUpperCase();
    secret = location.hash.slice(1);
    const asked = new URLSearchParams(location.search).get('game');
    if (isGame(asked)) game = asked;
    const known = await live<Saved & { room?: { code: string } }>().catch(() => []);
    const mine = known.find((saved) => saved.room?.code === code && isGame(saved.game));
    if (mine) return goto(playPath(mine.game as GameKey, mine.id), { replaceState: true });
    ready = true;
  });

  async function join(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    saveSettings();
    const name = cleanName(settings.name);
    const room = { code, secret, host: false };
    const record =
      game === 'battleships'
        ? battleships.newMatch({
            mode: 'online',
            rules: DEFAULT_RULES,
            names: ['', name || 'Player 2'],
            colours: [otherColour(settings.colour), settings.colour],
            room
          })
        : dots.newMatch({
            mode: 'online',
            rules: DOTS_RULES,
            seats: 2,
            names: dots.guestNames(name),
            colour: settings.colour,
            room
          });
    try {
      await save(record);
      await goto(playPath(game, record.id), { replaceState: true });
    } catch {
      problem = "Couldn't save the game on this phone. Its storage might be full.";
      busy = false;
    }
  }
</script>

<svelte:head>
  <title>Join a game on Napkin Games</title>
  <meta name="description" content="Someone's invited you to a game. Tap join to play." />
  <meta property="og:title" content="Fancy a game?" />
  <meta property="og:description" content="Paper games across phones. Tap the link to join." />
  <meta property="og:image" content="https://napkin.peng.ly/og.png" />
  <meta name="robots" content="noindex" />
</svelte:head>

{#if ready && !valid}
  <Notice page heading="h1" title="That code doesn't look right">
    <p>Codes are five letters and numbers, like K7QXD. Check it with whoever sent it.</p>
    <a class="button primary" href={GAMES[game].path}>Go to {title}</a>
  </Notice>
{:else if ready}
  <Notice page heading="h1" title="Fancy a game of {title}?">
    <p>
      {secret
        ? "You've been sent an invite. Pop your name in so they know it's you."
        : "Once you've asked, they'll need to let you in."}
    </p>
    <form onsubmit={join}>
      <label>
        <span>Your name</span>
        <input
          bind:value={settings.name}
          maxlength={LIMITS.nameLength}
          autocomplete="nickname"
          placeholder="Player 2"
        />
      </label>
      {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
      <button class="button primary" disabled={busy}>{secret ? 'Join' : 'Ask to join'}</button>
    </form>
    <p class="code">Game <span>{code}</span></p>
  </Notice>
{/if}

<style>
  form {
    display: grid;
    gap: var(--space-4);
    margin-top: var(--space-2);
  }

  label {
    display: grid;
    gap: var(--space-2);
    font-size: var(--step--1);
    font-weight: 650;
    color: var(--text-muted);
  }

  input {
    min-height: var(--tap);
    padding: 0 var(--space-4);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-m);
    background: var(--surface-raised);
    font-size: var(--step-0);
  }

  .problem {
    color: var(--danger);
    font-size: var(--step--1);
  }

  .code {
    font-size: var(--step--1);

    span {
      font-family: var(--font-mono);
      letter-spacing: 0.15em;
    }
  }
</style>
