import { describe, expect, it } from 'vitest';

import { documentTypeBodySchema, updateDocumentTypeBodySchema } from './document-type.contracts.ts';

describe('documentTypeBodySchema', () => {
  it('defaults health to false and allows health: true on requirements', () => {
    expect(
      documentTypeBodySchema.parse({
        kind: 'requirement',
        name: 'Potvrzení',
        description: '',
        dueDate: null,
        turnusIds: [],
      }).health,
    ).toBe(false);

    expect(
      documentTypeBodySchema.parse({
        kind: 'requirement',
        name: 'Posudek',
        description: '',
        dueDate: null,
        health: true,
        turnusIds: [],
      }).health,
    ).toBe(true);
  });

  it('rejects health: true on downloads', () => {
    const parsed = documentTypeBodySchema.safeParse({
      kind: 'download',
      name: 'Seznam věcí',
      description: '',
      dueDate: null,
      health: true,
      turnusIds: [],
    });

    expect(parsed).toMatchObject({
      success: false,
      error: { issues: [expect.objectContaining({ path: ['health'], message: 'document_type_health_download' })] },
    });
  });

  it('requires health explicitly on full-replacement updates', () => {
    expect(
      updateDocumentTypeBodySchema.safeParse({
        kind: 'requirement',
        name: 'Posudek',
        description: '',
        dueDate: null,
        turnusIds: [],
      }).success,
    ).toBe(false);

    expect(
      updateDocumentTypeBodySchema.safeParse({
        kind: 'requirement',
        name: 'Posudek',
        description: '',
        dueDate: null,
        health: true,
        turnusIds: [],
      }).success,
    ).toBe(true);
  });
});
