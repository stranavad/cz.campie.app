import { describe, expect, it } from 'vitest';

import { normalizeReturnOrigin, normalizeReturnOrigins } from './origin.ts';

describe('normalizeReturnOrigin', () => {
  it('accepts pure https origins and normalizes case and default port', () => {
    expect(normalizeReturnOrigin('https://tabordomino.cz', { allowLocalhostHttp: false })).toBe(
      'https://tabordomino.cz',
    );
    expect(normalizeReturnOrigin('https://Example.CZ:443', { allowLocalhostHttp: false })).toBe('https://example.cz');
    expect(normalizeReturnOrigin('https://example.cz:8443', { allowLocalhostHttp: false })).toBe(
      'https://example.cz:8443',
    );
  });

  it('rejects paths, trailing slashes, queries, fragments, credentials, wildcards and non-https schemes', () => {
    const invalid = [
      '',
      '   ',
      'https://example.cz/',
      'https://example.cz/platba',
      'https://example.cz?a=1',
      'https://example.cz#top',
      'https://user:pass@example.cz',
      'https://*.example.cz',
      'javascript:alert(1)',
      'data:text/html,hi',
      'http://example.cz',
      'http://127.0.0.1:3000',
      'example.cz',
    ];

    for (const candidate of invalid) {
      expect(normalizeReturnOrigin(candidate, { allowLocalhostHttp: false })).toBeNull();
      expect(normalizeReturnOrigin(candidate, { allowLocalhostHttp: true })).toBeNull();
    }
  });

  it('allows http://localhost with optional port only when allowLocalhostHttp is true', () => {
    expect(normalizeReturnOrigin('http://localhost', { allowLocalhostHttp: false })).toBeNull();
    expect(normalizeReturnOrigin('http://localhost:4321', { allowLocalhostHttp: false })).toBeNull();

    expect(normalizeReturnOrigin('http://localhost', { allowLocalhostHttp: true })).toBe('http://localhost');
    expect(normalizeReturnOrigin('http://localhost:4321', { allowLocalhostHttp: true })).toBe('http://localhost:4321');
    expect(normalizeReturnOrigin('http://localhost:4321/platba', { allowLocalhostHttp: true })).toBeNull();
  });

  it('deduplicates canonical origins while preserving order', () => {
    expect(
      normalizeReturnOrigins(['https://Example.cz', 'https://example.cz:443', 'https://druhy.cz'], {
        allowLocalhostHttp: false,
      }),
    ).toEqual({ ok: true, origins: ['https://example.cz', 'https://druhy.cz'] });
  });
});
