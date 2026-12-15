import { describe, expect, it } from 'vitest';

import { DEFAULT_SUPPORT_GRANT_AREAS } from '@repo/schema/shared';

import { grantSupportAccessBodySchema } from './support-access.contracts.ts';

describe('grantSupportAccessBodySchema', () => {
  it('defaults areas to all non-health permission areas', () => {
    const parsed = grantSupportAccessBodySchema.parse({ hours: 24 });

    expect(parsed.areas).toEqual([...DEFAULT_SUPPORT_GRANT_AREAS]);
    expect(parsed.areas).not.toContain('health');
  });

  it('rejects empty or repeated permission areas', () => {
    expect(grantSupportAccessBodySchema.safeParse({ hours: 24, areas: [] }).success).toBe(false);
    expect(
      grantSupportAccessBodySchema.safeParse({ hours: 24, areas: ['registrations', 'registrations'] }).success,
    ).toBe(false);
  });

  it('accepts an explicit selection including health', () => {
    const parsed = grantSupportAccessBodySchema.parse({
      hours: 2,
      allowWrites: true,
      areas: ['registrations', 'health'],
    });

    expect(parsed).toEqual({ hours: 2, allowWrites: true, areas: ['registrations', 'health'] });
  });
});
