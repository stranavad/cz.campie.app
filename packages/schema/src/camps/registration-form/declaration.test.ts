import { describe, expect, it } from 'vitest';

import { declarationMissingDocument, PRESET_DECLARATION_IDS, PRESET_DOCUMENT_DECLARATION_IDS } from './declaration.ts';

describe('declarationMissingDocument', () => {
  const [gdprId, termsId] = PRESET_DOCUMENT_DECLARATION_IDS;

  it('flags preset document declarations without a URL or PDF', () => {
    expect(declarationMissingDocument({ id: gdprId, url: null, file: null })).toBe(true);
    expect(declarationMissingDocument({ id: termsId, url: '   ', fileId: null })).toBe(true);
  });

  it('clears the flag once a URL or PDF is attached', () => {
    expect(declarationMissingDocument({ id: gdprId, url: 'https://tabor.example.com/gdpr', file: null })).toBe(false);
    expect(
      declarationMissingDocument({
        id: termsId,
        url: null,
        file: { id: '01950000-0000-7000-8000-000000000001' },
      }),
    ).toBe(false);
    expect(
      declarationMissingDocument({
        id: gdprId,
        url: null,
        fileId: '01950000-0000-7000-8000-000000000002',
      }),
    ).toBe(false);
  });

  it('does not flag plain-statement preset declarations or custom declarations', () => {
    expect(declarationMissingDocument({ id: PRESET_DECLARATION_IDS.binding, url: null, file: null })).toBe(false);
    expect(declarationMissingDocument({ id: PRESET_DECLARATION_IDS.accuracy, url: null, file: null })).toBe(false);
    expect(declarationMissingDocument({ id: '01950000-0000-7000-8000-000000000099', url: null, file: null })).toBe(
      false,
    );
  });
});
