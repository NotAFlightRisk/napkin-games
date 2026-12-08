<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  type Props = { title: string; open: boolean; onclose?: () => void; children: Snippet };
  let { title, open = $bindable(), onclose, children }: Props = $props();

  let dialog: HTMLDialogElement | undefined = $state();

  $effect(() => {
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  });

  function closed() {
    open = false;
    onclose?.();
  }
</script>

<dialog
  bind:this={dialog}
  aria-label={title}
  onclose={closed}
  onclick={(event) => event.target === dialog && dialog.close()}
>
  <div class="sheet">
    <header>
      <h2>{title}</h2>
      <button type="button" class="close" aria-label="Close" onclick={() => dialog?.close()}>
        <Icon name="close" />
      </button>
    </header>
    <div class="body">
      {@render children()}
    </div>
  </div>
</dialog>

<style>
  dialog {
    width: min(100%, var(--page));
    max-height: min(92dvh, 46rem);
    margin: auto auto 0;
    padding: 0;
    border: 0;
    border-radius: var(--radius-l) var(--radius-l) 0 0;
    background: var(--surface-raised);
    color: var(--text);
    box-shadow: 0 -8px 32px var(--shadow);
    overflow: hidden;

    &::backdrop {
      background: oklch(15% 0.04 260 / 0.45);
    }

    &[open] {
      display: flex;
      animation: rise var(--steady) var(--ease-out);
    }

    @media (min-width: 40rem) {
      margin: auto;
      border-radius: var(--radius-l);
    }
  }

  .sheet {
    display: flex;
    flex-direction: column;
    width: 100%;
    min-height: 0;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-4) var(--space-4) var(--space-2) var(--space-5);

    h2 {
      font-size: var(--step-1);
      font-weight: 750;
    }
  }

  .close {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--text-muted);

    &:hover {
      background: var(--surface-sunken);
      color: var(--text);
    }
  }

  .body {
    display: grid;
    gap: var(--space-5);
    padding: var(--space-2) var(--space-5) calc(var(--space-6) + env(safe-area-inset-bottom));
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  @keyframes rise {
    from {
      transform: translateY(2rem);
      opacity: 0;
    }
  }
</style>
