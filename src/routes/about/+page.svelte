<script lang="ts">
  import Icon from '#lib/ui/Icon.svelte';
  import { reporting } from '#lib/report.ts';

  const counting = Boolean(import.meta.env.PUBLIC_PLAUSIBLE_SCRIPT);
</script>

<svelte:head>
  <title>About Napkin Games: how to play Battleships and Dots and Boxes, and what we keep</title>
  <meta
    name="description"
    content="How to play Battleships and Dots and Boxes, how the games across phones work, and the very short list of what Napkin Games keeps about you."
  />
  <link rel="canonical" href="https://napkin.peng.ly/about" />
</svelte:head>

<div class="page">
  <header>
    <a class="back" href="/" aria-label="Home"><Icon name="back" /></a>
    <h1>About</h1>
  </header>

  <main>
    <section aria-labelledby="what">
      <h2 id="what">What's this?</h2>
      <p>
        The games you used to play on the back of a napkin, on your phone instead. Battleships and
        Dots and Boxes so far. It's free, there are no ads and there's no account, and the computer
        and pass-the-phone games work with no signal at all.
      </p>
    </section>

    <section aria-labelledby="how">
      <h2 id="how">How to play Battleships</h2>
      <p>
        You each hide a fleet on a 10 by 10 grid, then take turns calling out squares on the other
        one. They tell you if it's a hit or a miss, and when the last square of a ship goes they
        tell you it's sunk. First to sink the whole fleet wins.
      </p>
      <p>
        The rules screen has the versions people actually grew up with. Classic is the board game
        fleet since 2002, Classic 1967 swaps in the old Cruiser, and Russian and German have ten
        ships that can't touch. You can mix and match the settings too.
      </p>
    </section>

    <section aria-labelledby="dots">
      <h2 id="dots">How to play Dots and Boxes</h2>
      <p>
        Take turns drawing a line between two dots next to each other. Draw the fourth side of a box
        and it's yours, and you go again. When every box is taken, whoever has the most wins.
      </p>
      <p>
        It's for two to four players. The trick is not drawing the third side of a box, since that
        hands it to whoever's next. Late in the game everyone runs out of safe lines, and the player
        who has to open the long chains usually loses. Swedish and Icelandic rules start with some
        edges already drawn.
      </p>
    </section>

    <section aria-labelledby="phones">
      <h2 id="phones">Playing across phones</h2>
      <p>
        One of you starts a game and sends the other a link, a QR code or a five-character code. A
        link or QR code gets them straight in. With the code, you'll be asked to let them in, so a
        stranger guessing codes gets nowhere.
      </p>
      <p>
        Each phone keeps its own fleet. When you press Ready, your phone sends a scrambled
        fingerprint of where your ships are, and at the end it sends the real layout. The other
        phone checks the two match and that every hit and miss you called was true, so nobody can
        quietly move a ship mid-game.
      </p>
      <p>
        If a phone drops signal or gets locked, the game waits and picks up where it left off. After
        five minutes away, the other player can call it a day. In Dots and Boxes, with three or four
        of you, the rest can carry on without them instead.
      </p>
    </section>

    <section aria-labelledby="privacy">
      <h2 id="privacy">What we keep</h2>
      <p>
        Games are saved on your phone, not on a server. For two-phone games, the moves pass through
        our relay with the names you typed, and the room is deleted about a day after the last move.
        Nothing else is stored, and there are no cookies.
      </p>
      {#if counting}
        <p>
          We count how many games get started, and whether they're against the computer, on one
          phone or across phones, with our own Plausible. It doesn't know who you are.
        </p>
      {/if}
      {#if reporting}
        <p>
          If the app crashes, it sends us the error (what broke and on which browser) so we can fix
          it. Your names and boards aren't in it.
        </p>
      {/if}
    </section>

    <section aria-labelledby="source">
      <h2 id="source">Source</h2>
      <p>
        It's open source under the MIT licence, on
        <a href="https://github.com/NotAFlightRisk/napkin-games">GitHub</a>. Bugs and ideas are
        welcome there.
      </p>
    </section>
  </main>
</div>

<style>
  .page {
    display: grid;
    gap: var(--space-5);
    max-width: var(--page);
    margin: 0 auto;
    padding: max(var(--space-3), env(safe-area-inset-top)) var(--gutter)
      max(var(--space-7), env(safe-area-inset-bottom));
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
    gap: var(--space-6);
  }

  section {
    display: grid;
    gap: var(--space-3);

    h2 {
      font-size: var(--step-1);
      font-weight: 750;
    }

    p {
      max-width: 62ch;
    }
  }

  @media (min-width: 52rem) {
    .page {
      max-width: 62rem;
    }

    main {
      gap: var(--space-7);
    }

    section {
      grid-template-columns: 16rem 1fr;
      column-gap: var(--space-7);

      p {
        grid-column: 2;
      }
    }
  }
</style>
