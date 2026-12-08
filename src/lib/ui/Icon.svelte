<script lang="ts" module>
  const PATHS = {
    gear: 'M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8ZM19.4 13.5l1.8 1.4-1.9 3.3-2.2-.8a7.6 7.6 0 0 1-2.2 1.3l-.4 2.3h-3.8l-.4-2.3a7.6 7.6 0 0 1-2.2-1.3l-2.2.8-1.9-3.3 1.8-1.4a7.7 7.7 0 0 1 0-3l-1.8-1.4 1.9-3.3 2.2.8A7.6 7.6 0 0 1 10.3 5l.4-2.3h3.8l.4 2.3a7.6 7.6 0 0 1 2.2 1.3l2.2-.8 1.9 3.3-1.8 1.4a7.7 7.7 0 0 1 0 3Z',
    back: 'M15 5l-7 7 7 7',
    close: 'M6 6l12 12M18 6L6 18',
    share: 'M12 15V3M7.5 7.5 12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
    copy: 'M9 9h10v10H9zM5 15V5h10',
    shuffle:
      'M3 7h3.5c4 0 6 10 10 10H21M17.5 13.5 21 17l-3.5 3.5M3 17h3.5c1.6 0 2.8-1.5 3.8-3.4M13.7 10.4c1-1.9 2.2-3.4 3.8-3.4H21M17.5 3.5 21 7l-3.5 3.5',
    swap: 'M7 4v14M3.5 14.5 7 18l3.5-3.5M17 20V6M13.5 9.5 17 6l3.5 3.5',
    flag: 'M5 21V4h11l-2 4 2 4H5',
    arrow: 'M5 12h14M13 6l6 6-6 6'
  };
  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, size = '1.25rem' }: { name: IconName; size?: string } = $props();
</script>

<svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
  <path d={PATHS[name]} />
</svg>

<style>
  svg {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
