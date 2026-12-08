import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { report } from '../../src/relay/report.ts';

const post = vi.fn(async (_url: string, _init: RequestInit) => new Response());

beforeEach(() => {
  vi.stubGlobal('fetch', post);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  post.mockClear();
});

it('keeps it to the logs without a DSN', async () => {
  await report(new Error('boom'), '');
  expect(console.error).toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
});

it('posts just the error to the DSN’s store endpoint', async () => {
  await report(new TypeError('boom'), 'https://key@oops.peng.ly/7');
  const [url, init] = post.mock.calls[0];
  expect(url).toBe('https://oops.peng.ly/api/7/store/?sentry_key=key&sentry_version=7');
  const event = JSON.parse(String(init.body));
  expect(Object.keys(event)).toEqual(['platform', 'level', 'tags', 'exception']);
  expect(event.exception.values).toMatchObject([{ type: 'TypeError', value: 'boom' }]);
  expect(event.exception.values[0].stacktrace.frames.length).toBeGreaterThan(0);
});
