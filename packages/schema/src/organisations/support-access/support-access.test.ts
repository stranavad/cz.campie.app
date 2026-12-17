import { describe, expect, it } from 'vitest';

import { DEFAULT_SUPPORT_GRANT_AREAS } from '@repo/schema/shared';

import { grantSupportAccessBodySchema } from './support-access.contracts.ts';

describe('grantSupportAccessBodySchema', () => {
  it('defaults areas to all non-health permission areas and allowWebhooks to false', () => {
    const parsed = grantSupportAccessBodySchema.parse({ hours: 24 });

    expect(parsed.areas).toEqual([...DEFAULT_SUPPORT_GRANT_AREAS]);
    expect(parsed.areas).not.toContain('health');
    expect(parsed.allowWebhooks).toBe(false);
  });

  it('rejects empty scope or repeated permission areas, while allowing webhooks-only grants', () => {
    expect(grantSupportAccessBodySchema.safeParse({ hours: 24, areas: [] }).success).toBe(false);
    expect(grantSupportAccessBodySchema.safeParse({ hours: 24, areas: [], allowWebhooks: false }).success).toBe(false);
    expect(
      grantSupportAccessBodySchema.safeParse({ hours: 24, areas: ['registrations', 'registrations'] }).success,
    ).toBe(false);

    const webhooksOnly = grantSupportAccessBodySchema.parse({ hours: 24, areas: [], allowWebhooks: true });
    expect(webhooksOnly).toEqual({ hours: 24, allowWrites: false, allowWebhooks: true, areas: [] });
  });

  it('accepts an explicit selection including health and webhooks', () => {
    const parsed = grantSupportAccessBodySchema.parse({
      hours: 2,
      allowWrites: true,
      allowWebhooks: true,
      areas: ['registrations', 'health'],
    });

    expect(parsed).toEqual({
      hours: 2,
      allowWrites: true,
      allowWebhooks: true,
      areas: ['registrations', 'health'],
    });
  });
});
