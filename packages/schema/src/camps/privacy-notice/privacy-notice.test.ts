import { describe, expect, it } from 'vitest';

import { declarationSchema, PRESET_DECLARATION_IDS } from '../registration-form/declaration.ts';
import { privacyNoticeTopics } from './privacy-notice.resource.ts';

const NOTHING = { definition: { standard: [], custom: [] }, modules: [], cardPayments: false };

describe('privacyNoticeTopics', () => {
  it('names only what the Camp does', () => {
    expect(privacyNoticeTopics(NOTHING)).toEqual([]);
    expect(
      privacyNoticeTopics({
        definition: {
          standard: [
            { key: 'birthNumber', state: 'optional' },
            { key: 'healthNote', state: 'off' },
          ],
          custom: [],
        },
        modules: ['consents'],
        cardPayments: true,
      }),
    ).toEqual(['birthNumber', 'consents', 'cardPayments']);
  });

  it('tells of health data from the standard note, a custom health question or the Health record', () => {
    const question = {
      id: '0190a2b4-0000-7000-8000-000000000001',
      type: 'short_text',
      label: 'Alergie',
      hint: null,
      required: false,
      scope: 'participant',
      health: true,
    } as const;

    expect(
      privacyNoticeTopics({
        ...NOTHING,
        definition: { standard: [{ key: 'healthNote', state: 'required' }], custom: [] },
      }),
    ).toEqual(['health']);
    expect(privacyNoticeTopics({ ...NOTHING, definition: { standard: [], custom: [question] } })).toEqual(['health']);
    expect(privacyNoticeTopics({ ...NOTHING, modules: ['healthRecord'] })).toEqual(['health']);
  });
});

describe('a declaration with the platform notice', () => {
  const declaration = {
    id: PRESET_DECLARATION_IDS.gdpr,
    text: 'Beru na vědomí informace o zpracování osobních údajů.',
    mandatory: true,
    url: null,
    fileId: null,
    privacyNotice: '0.1',
  };

  it('is the personal data one, without a document of its own', () => {
    expect(declarationSchema.safeParse(declaration).success).toBe(true);
    expect(declarationSchema.safeParse({ ...declaration, id: PRESET_DECLARATION_IDS.terms }).success).toBe(false);
    expect(declarationSchema.safeParse({ ...declaration, url: 'https://tabor.example.com' }).success).toBe(false);
  });
});
