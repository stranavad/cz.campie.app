import { describe, expect, it } from 'vitest';

import {
  resolveTurnusMessageAudience,
  type AudienceGuardianInput,
  type AudienceParticipantInput,
} from './resolve-audience.ts';
import { sendTurnusMessageBodySchema, testTurnusMessageBodySchema } from './turnus-message.contracts.ts';
import { TURNUS_MESSAGE_BODY_MAX_LENGTH, TURNUS_MESSAGE_SUBJECT_MAX_LENGTH } from './turnus-message.resource.ts';

function participant(overrides: Partial<AudienceParticipantInput> = {}): AudienceParticipantInput {
  return {
    participantId: '01900000-0000-7000-8000-000000000001',
    registrationId: '01900000-0000-7000-8000-000000000101',
    firstName: 'Ema',
    lastName: 'Nováková',
    status: 'registered',
    erased: false,
    unpaid: false,
    overdue: false,
    hasUnsignedConsent: false,
    hasMissingDocument: false,
    hasUnfinishedHealthRecord: false,
    boardingPlaceId: null,
    oddilId: null,
    ...overrides,
  };
}

function guardian(overrides: Partial<AudienceGuardianInput> = {}): AudienceGuardianInput {
  return {
    id: '01900000-0000-7000-8000-000000000201',
    registrationId: '01900000-0000-7000-8000-000000000101',
    firstName: 'Jana',
    lastName: 'Nováková',
    email: 'jana@example.com',
    phone: '+420 777 111 222',
    ...overrides,
  };
}

describe('resolveTurnusMessageAudience', () => {
  it('excludes cancelled and erased participants and deduplicates lowercased guardian emails across registrations', () => {
    const r1 = '01900000-0000-7000-8000-000000000101';
    const r2 = '01900000-0000-7000-8000-000000000102';
    const r3 = '01900000-0000-7000-8000-000000000103';
    const r4 = '01900000-0000-7000-8000-000000000104';

    const result = resolveTurnusMessageAudience(
      { status: 'all' },
      [
        participant({ participantId: '01900000-0000-7000-8000-000000000001', registrationId: r1 }),
        participant({ participantId: '01900000-0000-7000-8000-000000000002', registrationId: r2, firstName: 'Petr' }),
        participant({
          participantId: '01900000-0000-7000-8000-000000000003',
          registrationId: r3,
          status: 'cancelled',
        }),
        participant({
          participantId: '01900000-0000-7000-8000-000000000004',
          registrationId: r4,
          erased: true,
        }),
      ],
      new Map([
        [r1, [guardian({ id: 'g1', registrationId: r1, email: 'Jana@Example.com' })]],
        [
          r2,
          [
            guardian({ id: 'g2', registrationId: r2, email: 'jana@example.com' }),
            guardian({ id: 'g3', registrationId: r2, email: 'petr@example.com', firstName: 'Petr' }),
          ],
        ],
        [r3, [guardian({ id: 'g4', registrationId: r3, email: 'cancelled@example.com' })]],
        [r4, [guardian({ id: 'g5', registrationId: r4, email: 'erased@example.com' })]],
      ]),
      new Set(),
    );

    expect(result.recipients).toEqual([
      { registrationGuardianId: 'g1', email: 'jana@example.com' },
      { registrationGuardianId: 'g3', email: 'petr@example.com' },
    ]);
    expect(result.skippedUndeliverableCount).toBe(0);
    expect(result.undeliverableParticipants).toEqual([]);
  });

  it('filters by status, boarding place, and oddilId', () => {
    const oddilA = '01900000-0000-7000-8000-000000000901';
    const r1 = '01900000-0000-7000-8000-000000000101';
    const r2 = '01900000-0000-7000-8000-000000000102';
    const r3 = '01900000-0000-7000-8000-000000000103';

    const participants = [
      participant({
        participantId: 'p1',
        registrationId: r1,
        unpaid: true,
        overdue: true,
        boardingPlaceId: 'praha',
        oddilId: oddilA,
      }),
      participant({
        participantId: 'p2',
        registrationId: r2,
        unpaid: true,
        overdue: false,
        hasUnsignedConsent: true,
        boardingPlaceId: 'brno',
        oddilId: null,
      }),
      participant({
        participantId: 'p3',
        registrationId: r3,
        hasMissingDocument: true,
        hasUnfinishedHealthRecord: true,
        boardingPlaceId: 'praha',
        oddilId: null,
      }),
    ];
    const guardians = new Map([
      [r1, [guardian({ id: 'g1', registrationId: r1, email: 'r1@example.com' })]],
      [r2, [guardian({ id: 'g2', registrationId: r2, email: 'r2@example.com' })]],
      [r3, [guardian({ id: 'g3', registrationId: r3, email: 'r3@example.com' })]],
    ]);

    expect(
      resolveTurnusMessageAudience({ status: 'unpaid', boardingPlaceId: 'praha' }, participants, guardians, new Set())
        .recipients,
    ).toEqual([{ registrationGuardianId: 'g1', email: 'r1@example.com' }]);
    expect(resolveTurnusMessageAudience({ status: 'overdue' }, participants, guardians, new Set()).recipients).toEqual([
      { registrationGuardianId: 'g1', email: 'r1@example.com' },
    ]);
    expect(
      resolveTurnusMessageAudience({ status: 'unsigned_consents' }, participants, guardians, new Set()).recipients,
    ).toEqual([{ registrationGuardianId: 'g2', email: 'r2@example.com' }]);
    expect(
      resolveTurnusMessageAudience({ status: 'missing_documents' }, participants, guardians, new Set()).recipients,
    ).toEqual([{ registrationGuardianId: 'g3', email: 'r3@example.com' }]);
    expect(
      resolveTurnusMessageAudience({ status: 'unfinished_health_record' }, participants, guardians, new Set())
        .recipients,
    ).toEqual([{ registrationGuardianId: 'g3', email: 'r3@example.com' }]);
    expect(
      resolveTurnusMessageAudience({ status: 'all', oddilId: oddilA }, participants, guardians, new Set()).recipients,
    ).toEqual([{ registrationGuardianId: 'g1', email: 'r1@example.com' }]);
  });

  it('tracks skipped undeliverable emails and lists only participants with zero deliverable guardians', () => {
    const rPartial = '01900000-0000-7000-8000-000000000101';
    const rNone = '01900000-0000-7000-8000-000000000102';

    const result = resolveTurnusMessageAudience(
      { status: 'all' },
      [
        participant({
          participantId: '01900000-0000-7000-8000-000000000001',
          registrationId: rPartial,
          firstName: 'Adam',
          lastName: 'Dvořák',
        }),
        participant({
          participantId: '01900000-0000-7000-8000-000000000002',
          registrationId: rNone,
          firstName: 'Bára',
          lastName: 'Černá',
        }),
      ],
      new Map([
        [
          rPartial,
          [
            guardian({ id: 'g1', registrationId: rPartial, email: 'bad1@example.com', phone: '+420 601 000 001' }),
            guardian({ id: 'g2', registrationId: rPartial, email: 'ok@example.com', phone: '+420 601 000 002' }),
          ],
        ],
        [
          rNone,
          [
            guardian({
              id: 'g3',
              registrationId: rNone,
              firstName: 'Karel',
              lastName: 'Černý',
              email: 'bad2@example.com',
              phone: '+420 777 999 888',
            }),
            guardian({
              id: 'g4',
              registrationId: rNone,
              firstName: 'Eva',
              lastName: 'Černá',
              email: 'bad3@example.com',
              phone: null,
            }),
          ],
        ],
      ]),
      new Set(['bad1@example.com', 'bad2@example.com', 'bad3@example.com']),
    );

    expect(result.recipients).toEqual([{ registrationGuardianId: 'g2', email: 'ok@example.com' }]);
    expect(result.skippedUndeliverableCount).toBe(3);
    expect(result.undeliverableParticipants).toEqual([
      {
        participantId: '01900000-0000-7000-8000-000000000002',
        participantName: 'Bára Černá',
        guardianNames: ['Karel Černý', 'Eva Černá'],
        guardianPhones: ['+420 777 999 888'],
      },
    ]);
  });
});

describe('turnus message body validation', () => {
  it('enforces subject single-line and 1-200 chars, and body 1-20000 chars', () => {
    expect(
      sendTurnusMessageBodySchema.safeParse({
        audienceFilter: { status: 'all' },
        subject: 'Odjezd na tábor',
        body: 'První odstavec.\n\nDruhý odstavec.',
      }).success,
    ).toBe(true);

    expect(
      testTurnusMessageBodySchema.safeParse({
        subject: 'První řádek\nDruhý řádek',
        body: 'Text',
      }).success,
    ).toBe(false);

    expect(
      testTurnusMessageBodySchema.safeParse({
        subject: 'a'.repeat(TURNUS_MESSAGE_SUBJECT_MAX_LENGTH + 1),
        body: 'Text',
      }).success,
    ).toBe(false);

    expect(
      testTurnusMessageBodySchema.safeParse({
        subject: 'OK',
        body: 'a'.repeat(TURNUS_MESSAGE_BODY_MAX_LENGTH + 1),
      }).success,
    ).toBe(false);

    expect(
      testTurnusMessageBodySchema.safeParse({
        subject: '   ',
        body: 'Text',
      }).success,
    ).toBe(false);
  });
});
