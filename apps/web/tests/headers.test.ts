import { describe, expect, it } from 'vitest';

import { buildHeaders, buildRobots } from '../src/lib/headers.ts';

// The headers for every path: the block under "/*".
const allPaths = (headers: string) => headers.split('\n/')[0] ?? '';

describe('analytics per deployment', () => {
  it('keeps CSP strictly same-origin for analytics with no third-party Umami origin exposed', () => {
    const csp = (env: 'production' | 'dev' | 'local') =>
      /Content-Security-Policy: (.*)/.exec(buildHeaders(env))?.[1] ?? '';
    for (const env of ['production', 'dev', 'local'] as const) {
      expect(csp(env)).toContain("script-src 'self'");
      expect(csp(env)).toContain("connect-src 'self'");
      expect(csp(env)).not.toContain('umami');
    }
  });
});

describe('indexing per deployment', () => {
  it('lets production be indexed', () => {
    expect(allPaths(buildHeaders('production'))).not.toContain('X-Robots-Tag');
    expect(buildRobots('production')).toBe('User-agent: *\nAllow: /\n\nSitemap: https://campie.cz/sitemap-index.xml\n');
  });

  it('keeps the preview and local builds out of search engines', () => {
    for (const env of ['dev', 'local'] as const) {
      expect(allPaths(buildHeaders(env))).toContain('X-Robots-Tag: noindex, nofollow');
      expect(buildRobots(env)).toBe('User-agent: *\nDisallow: /\n');
    }
  });
});
