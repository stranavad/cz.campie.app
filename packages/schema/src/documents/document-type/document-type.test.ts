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

  it('auto-marks health: true when linked to posudek or bezinfekcnost', () => {
    for (const generatedTemplate of ['posudek', 'bezinfekcnost'] as const) {
      const parsed = documentTypeBodySchema.parse({
        kind: 'requirement',
        name: 'Šablona',
        description: '',
        dueDate: null,
        health: false,
        generatedTemplate,
        turnusIds: [],
      });

      expect(parsed.health).toBe(true);
      expect(parsed.generatedTemplate).toBe(generatedTemplate);
    }
  });

  it('rejects generatedTemplate or non-anytime submissionMode on downloads', () => {
    expect(
      documentTypeBodySchema.safeParse({
        kind: 'download',
        name: 'Seznam',
        description: '',
        dueDate: null,
        generatedTemplate: 'posudek',
        turnusIds: [],
      }),
    ).toMatchObject({
      success: false,
      error: {
        issues: [
          expect.objectContaining({
            path: ['generatedTemplate'],
            message: 'document_type_generated_template_download',
          }),
        ],
      },
    });

    expect(
      documentTypeBodySchema.safeParse({
        kind: 'download',
        name: 'Seznam',
        description: '',
        dueDate: null,
        submissionMode: 'paper_at_checkin',
        turnusIds: [],
      }),
    ).toMatchObject({
      success: false,
      error: {
        issues: [
          expect.objectContaining({ path: ['submissionMode'], message: 'document_type_submission_mode_download' }),
        ],
      },
    });
  });

  it('requires openDaysBeforeStart iff submissionMode is days_before_start', () => {
    expect(
      documentTypeBodySchema.safeParse({
        kind: 'requirement',
        name: 'Bezinfekčnost',
        description: '',
        dueDate: null,
        submissionMode: 'days_before_start',
        openDaysBeforeStart: null,
        turnusIds: [],
      }),
    ).toMatchObject({
      success: false,
      error: {
        issues: [
          expect.objectContaining({ path: ['openDaysBeforeStart'], message: 'document_type_open_days_invalid' }),
        ],
      },
    });

    expect(
      documentTypeBodySchema.safeParse({
        kind: 'requirement',
        name: 'Bezinfekčnost',
        description: '',
        dueDate: null,
        submissionMode: 'paper_at_checkin',
        openDaysBeforeStart: 2,
        turnusIds: [],
      }),
    ).toMatchObject({
      success: false,
      error: {
        issues: [
          expect.objectContaining({ path: ['openDaysBeforeStart'], message: 'document_type_open_days_invalid' }),
        ],
      },
    });

    expect(
      documentTypeBodySchema.parse({
        kind: 'requirement',
        name: 'Bezinfekčnost',
        description: '',
        dueDate: null,
        submissionMode: 'days_before_start',
        openDaysBeforeStart: 2,
        turnusIds: [],
      }),
    ).toMatchObject({ submissionMode: 'days_before_start', openDaysBeforeStart: 2 });
  });
});
