import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const config = readFileSync(new URL('../../docker/nginx.conf', import.meta.url), 'utf8');

describe('the Docker nginx config', () => {
  it('strips trailing slashes only from safe paths', () => {
    expect(config).toContain('rewrite ^/([\\w/-]+)/$ /$1 permanent;');
    expect(config).not.toContain('rewrite ^/(.+)/$');
  });

  it('redirects old sea-battle links only when they contain safe characters', () => {
    expect(config).toContain('location ~ ^/sea-battle(/[\\w/-]*)?$ {');
    expect(config).not.toContain('location ~ ^/sea-battle(/.*)?$ {');
  });

  it('looks for folder index files so folders cannot loop with the rewrite', () => {
    expect(config).toContain('try_files $uri $uri.html $uri/index.html =404;');
    expect(config).not.toContain('try_files $uri $uri.html $uri/ =404;');
  });
});
