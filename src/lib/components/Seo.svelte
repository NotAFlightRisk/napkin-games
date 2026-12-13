<script lang="ts">
  const SITE = 'https://napkin.peng.ly';

  let {
    title,
    description,
    path,
    schema
  }: { title: string; description: string; path: string; schema?: object[] } = $props();

  const url = $derived(SITE + path);
  const json = $derived(
    schema &&
      JSON.stringify({ '@context': 'https://schema.org', '@graph': schema }).replaceAll(
        '<',
        '\\u003c'
      )
  );
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
  <link rel="canonical" href={url} />
  <meta property="og:title" content={title} />
  <meta property="og:description" content={description} />
  <meta property="og:url" content={url} />
  <meta property="og:image" content="{SITE}/og.png" />
  {#if json}
    {@html `<script type="application/ld+json">${json}</script>`}
  {/if}
</svelte:head>
