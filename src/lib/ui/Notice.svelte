<script lang="ts">
  import type { Snippet } from 'svelte';

  type Props = { title: string; heading?: 'h1' | 'h2'; page?: boolean; children?: Snippet };
  let { title, heading = 'h2', page = false, children }: Props = $props();
</script>

<svelte:element this={page ? 'main' : 'section'} class="notice">
  <svelte:element this={heading}>{title}</svelte:element>
  {@render children?.()}
</svelte:element>

<style>
  .notice {
    display: grid;
    align-content: center;
    gap: var(--space-4);
    min-height: 50dvh;
    max-width: var(--page);
    margin: 0 auto;
    padding: var(--space-6) var(--gutter);

    > :first-child {
      font-size: var(--step-3);
      font-weight: 850;
    }

    :global(p) {
      color: var(--text-muted);
    }
  }
</style>
