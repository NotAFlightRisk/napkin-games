import { sentryVitePlugin } from '@sentry/vite-plugin';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

type Origin = `${string}.${string}`;
const originOf = (url: string) => (url ? [new URL(url).origin as Origin] : []);

const plausible = process.env.PUBLIC_PLAUSIBLE_SCRIPT ?? '';
const sentry = process.env.PUBLIC_SENTRY_DSN ?? '';
const relay = process.env.PUBLIC_RELAY_URL ?? '';
const relaySocket = relay ? [new URL(relay).origin.replace(/^http/, 'ws') as Origin] : [];
const uploadMaps = Boolean(process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_URL);

export default defineConfig({
  define: {
    'import.meta.env.PUBLIC_PLAUSIBLE_SCRIPT': JSON.stringify(plausible),
    'import.meta.env.PUBLIC_SENTRY_DSN': JSON.stringify(sentry),
    'import.meta.env.PUBLIC_RELAY_URL': JSON.stringify(relay)
  },
  build: {
    sourcemap: uploadMaps && 'hidden',
    assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined)
  },
  plugins: [
    sveltekit({
      compilerOptions: {
        runes: ({ filename }) =>
          filename.split(/[/\\]/).includes('node_modules') ? undefined : true
      },
      adapter: adapter({ fallback: '404.html' }),
      paths: { relative: false },
      prerender: { entries: ['*', '/sitemap.xml'] },
      csp: {
        mode: 'hash',
        directives: {
          'default-src': ['self'],
          'script-src': ['self', ...originOf(plausible)],
          'connect-src': [
            'self',
            ...originOf(plausible),
            ...originOf(sentry),
            ...originOf(relay),
            ...relaySocket
          ],
          'img-src': ['self', 'data:', 'blob:'],
          'worker-src': ['self'],
          'style-src': ['self', 'unsafe-inline'],
          'font-src': ['self'],
          'manifest-src': ['self'],
          'base-uri': ['none'],
          'form-action': ['self']
        }
      }
    }),
    uploadMaps &&
      sentryVitePlugin({
        telemetry: false,
        release: { create: false, finalize: false, setCommits: false, deploy: false },
        bundleSizeOptimizations: { excludeDebugStatements: true, excludeTracing: true },
        sourcemaps: {
          assets: '.svelte-kit/output/client/**',
          filesToDeleteAfterUpload: '.svelte-kit/output/**/*.map'
        }
      })
  ],
  test: {
    include: ['tests/**/*.test.ts'],
    alias: { 'cloudflare:workers': new URL('./tests/workers.ts', import.meta.url).pathname }
  }
});
