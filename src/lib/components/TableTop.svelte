<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '#lib/ui/Icon.svelte';

  type Props = {
    title: string;
    subtitle: string;
    banner?: string;
    end?: Snippet;
    nudge?: Snippet;
  };
  let { title, subtitle, banner, end, nudge }: Props = $props();
</script>

<header class="top">
  <a class="icon" href="/" aria-label="Home"><Icon name="back" /></a>
  <div class="title">
    <h1>{title}</h1>
    <p>{subtitle}</p>
  </div>
  {@render end?.()}
</header>

{#if banner}
  <p class="banner" role="status">
    {banner}
    {@render nudge?.()}
  </p>
{/if}

<style>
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
</style>
