<script lang="ts">
  import type { Snippet } from 'svelte';
  import Qr from '#lib/components/Qr.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import { catchFocus } from '#lib/ui/focus.ts';
  import { GAMES, joinPath, type GameKey } from '#lib/games/index.ts';

  type Knock = { id: string; name: string };
  type Props = {
    game: GameKey;
    code: string;
    secret: string;
    knocks: Knock[];
    heading?: string;
    onadmit: (id: string) => void;
    onrefuse: (id: string) => void;
    children?: Snippet;
  };
  let {
    game,
    code,
    secret,
    knocks,
    heading = 'Get the other phone in',
    onadmit,
    onrefuse,
    children
  }: Props = $props();

  const title = $derived(GAMES[game].title);
  const link = $derived(`${location.origin}${joinPath(game, code)}#${secret}`);
  const canShare = 'share' in navigator;
  let copied = $state(false);
  let section: HTMLElement | undefined = $state();

  function answer(id: string, admit: boolean) {
    (admit ? onadmit : onrefuse)(id);
    void catchFocus(section);
  }

  async function share() {
    const invite = { title, text: `Fancy a game of ${title}?`, url: link };
    if (canShare) return navigator.share(invite).catch(() => {});
    await navigator.clipboard.writeText(link);
    copied = true;
  }
</script>

<section class="lobby split" aria-labelledby="lobby" bind:this={section}>
  {#each knocks.slice(0, 1) as knock (knock.id)}
    <div class="knock" role="region" aria-labelledby="knock">
      <p id="knock"><strong>{knock.name || 'Someone'}</strong> wants to join with the code.</p>
      <div class="row">
        <button
          type="button"
          class="button primary"
          onclick={() => answer(knock.id, true)}
          {@attach (button) => button.focus()}
        >
          Let them in
        </button>
        <button type="button" class="button" onclick={() => answer(knock.id, false)}>No</button>
      </div>
    </div>
  {/each}

  <h2 id="lobby">{heading}</h2>

  {@render children?.()}

  <div class="qr stage">
    <Qr text={link} label="QR code that opens the invite link" />
  </div>
  <p class="hint">Point their camera at this, or send them the link.</p>

  <button type="button" class="button" onclick={share}>
    <Icon name={canShare ? 'share' : 'copy'} />
    {copied ? 'Link copied' : canShare ? 'Send the link' : 'Copy the link'}
  </button>

  <div class="code">
    <p class="hint">Or they can type this code on the {title} page</p>
    <p class="letters" aria-label="Code {code.split('').join(' ')}">{code}</p>
  </div>
</section>

<style>
  .lobby {
    display: grid;
    justify-items: center;
    row-gap: var(--space-4);
    text-align: center;

    h2 {
      font-size: var(--step-2);
      font-weight: 800;
    }
  }

  .qr {
    width: min(100%, 14rem);
  }

  .hint {
    font-size: var(--step--1);
    color: var(--text-muted);
  }

  .code {
    display: grid;
    gap: var(--space-2);
    width: 100%;
    margin-top: var(--space-3);
    padding-top: var(--space-5);
    border-top: 1px solid var(--line);
  }

  .letters {
    font: 600 var(--step-4) / 1 var(--font-mono);
    letter-spacing: 0.18em;
    margin-right: -0.18em;
  }

  @media (min-width: 52rem) {
    .lobby {
      --side: 24rem;
      --board-width: 24rem;
      justify-items: start;
      text-align: start;
    }

    .qr {
      width: 100%;
    }
  }

  .knock {
    position: fixed;
    inset: auto var(--gutter) max(var(--space-4), env(safe-area-inset-bottom));
    z-index: 5;
    display: grid;
    gap: var(--space-3);
    max-width: var(--page);
    margin-inline: auto;
    padding: var(--space-4);
    border-radius: var(--radius-m);
    background: var(--surface-raised);
    box-shadow:
      0 0 0 2px var(--action),
      0 8px 24px var(--shadow);
    animation: arrive var(--steady) var(--ease-out);

    .row {
      display: grid;
      grid-template-columns: 2fr 1fr;
      gap: var(--space-2);
    }
  }

  @keyframes arrive {
    from {
      transform: translateY(0.75rem);
      opacity: 0;
    }
  }
</style>
