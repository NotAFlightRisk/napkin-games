<script lang="ts">
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import Notice from '#lib/ui/Notice.svelte';
  import { liveMatches, newMatch } from '#lib/games/sea-battle/match.svelte.ts';
  import { DEFAULT_RULES } from '#lib/games/sea-battle/rules.ts';
  import { CODE_PATTERN, LIMITS } from '#lib/net/protocol.ts';
  import { save } from '#lib/store/db.svelte.ts';
  import { cleanName, otherColour, saveSettings, settings } from '#lib/store/settings.svelte.ts';

  let code = $state('');
  let secret = $state('');
  let ready = $state(false);
  let busy = $state(false);
  let problem = $state('');

  const valid = $derived(CODE_PATTERN.test(code));

  onMount(async () => {
    code = (location.pathname.split('/')[2] ?? '').toUpperCase();
    secret = location.hash.slice(1);
    const known = await liveMatches().catch(() => []);
    const mine = known.find((game) => game.room?.code === code);
    if (mine) return goto(`/sea-battle/play?game=${mine.id}`, { replaceState: true });
    ready = true;
  });

  async function join(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    saveSettings();
    const record = newMatch({
      mode: 'online',
      rules: DEFAULT_RULES,
      names: ['', cleanName(settings.name) || 'Player 2'],
      colours: [otherColour(settings.colour), settings.colour],
      room: { code, secret, host: false }
    });
    try {
      await save(record);
      await goto(`/sea-battle/play?game=${record.id}`, { replaceState: true });
    } catch {
      problem = "Couldn't save the game on this phone. Its storage might be full.";
      busy = false;
    }
  }
</script>

<svelte:head>
  <title>Join a game of Sea Battle</title>
  <meta
    name="description"
    content="Someone's invited you to a game of Sea Battle (battleships). Tap join to play."
  />
  <meta property="og:title" content="Fancy a game of Sea Battle?" />
  <meta property="og:description" content="Battleships on two phones. Tap the link to join." />
  <meta property="og:image" content="https://napkin.peng.ly/og.png" />
  <meta name="robots" content="noindex" />
</svelte:head>

{#if ready && !valid}
  <Notice heading="h1" title="That code doesn't look right">
    <p>Codes are five letters and numbers, like K7QXD. Check it with whoever sent it.</p>
    <a class="button primary" href="/sea-battle">Go to Sea Battle</a>
  </Notice>
{:else if ready}
  <Notice heading="h1" title="Fancy a game of Sea Battle?">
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
