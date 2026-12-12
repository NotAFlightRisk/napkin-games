<script lang="ts" generics="M extends { start(): void; stop(): void }">
  import { onMount, type Snippet } from 'svelte';
  import Notice from '#lib/ui/Notice.svelte';
  import { report } from '#lib/report.ts';

  type Props = {
    id: string;
    home: string;
    open: (id: string) => Promise<M | undefined>;
    children: Snippet<[M]>;
  };
  let { id, home, open, children }: Props = $props();

  let match: M | undefined = $state();
  let problem: 'missing' | 'elsewhere' | undefined = $state();
  let release: (() => void) | undefined;

  async function begin() {
    const found = await open(id).catch(report);
    if (!found) return void (problem = 'missing');
    match = found;
    match.start();
  }

  /** One tab per game, or two tabs would fight over the same save */
  function claim(steal = false) {
    problem = undefined;
    if (!navigator.locks) return void begin();
    navigator.locks
      .request(`napkin:${id}`, steal ? { steal } : { ifAvailable: true }, (lock) => {
        if (!lock) return void (problem = 'elsewhere');
        void begin();
        return new Promise<void>((resolve) => (release = resolve));
      })
      .catch(() => {
        match?.stop();
        match = undefined;
        problem = 'elsewhere';
      });
  }

  onMount(() => {
    claim();
    return () => {
      match?.stop();
      release?.();
    };
  });
</script>

{#if match}
  {@render children(match)}
{:else if problem === 'missing'}
  <Notice page heading="h1" title="Can't find that game">
    <p>It isn't saved on this phone. A game lives on the phones it's played on.</p>
    <a class="button primary" href={home}>Start a new one</a>
  </Notice>
{:else if problem === 'elsewhere'}
  <Notice page heading="h1" title="This game's open in another tab">
    <p>Carry on there, or bring it over to this one.</p>
    <button type="button" class="button primary" onclick={() => claim(true)}>Play it here</button>
  </Notice>
{/if}
