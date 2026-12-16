import { describe, expect, it } from 'vitest';

import { checklistOf, isOpenForGuardians, type ChecklistInput } from './checklist.ts';

const CONSENT = '0190a2b4-0000-7000-8000-0000000000f1';
const REQUIREMENT = '0190a2b4-0000-7000-8000-0000000000f2';

const INPUT: ChecklistInput = {
  participantStatus: 'registered',
  modules: { consents: true, documents: true, healthRecord: true },
  payment: { amountDue: 2000, dueDate: '2027-04-24' },
  missingAnswers: 0,
  consents: [{ consentId: CONSENT, title: 'Souhlas s fotografováním', state: 'unsigned' }],
  healthRecord: null,
  requirements: [
    {
      documentTypeId: REQUIREMENT,
      name: 'Potvrzení od lékaře',
      dueDate: null,
      state: 'missing',
      submissionMode: 'anytime',
      openDaysBeforeStart: null,
    },
  ],
  turnusStartDate: '2027-07-10',
  today: '2027-06-01',
};

const summary = (input: ChecklistInput) =>
  checklistOf(input)?.map(({ kind, state, done }) => `${kind}:${state}:${done ? 'done' : 'open'}`);

describe('checklistOf', () => {
  it('lists payment, each Consent and each requirement, open until done', () => {
    expect(summary(INPUT)).toEqual(['payment:open:open', 'consent:unsigned:open', 'document:missing:open']);
    expect(checklistOf(INPUT)?.[0]).toMatchObject({ dueDate: '2027-04-24' });
  });

  it('counts payment done once nothing is due now', () => {
    expect(summary({ ...INPUT, payment: { amountDue: 0, dueDate: null } })?.[0]).toBe('payment:done:done');
  });

  it('adds one item for answers owed to fields added later', () => {
    expect(checklistOf({ ...INPUT, missingAnswers: 2 })).toContainEqual(
      expect.objectContaining({ kind: 'missing_answers', count: 2, done: false }),
    );
  });

  it('counts a signed, Withdrawn or Cleared Consent done', () => {
    for (const state of ['signed', 'withdrawn', 'cleared'] as const) {
      expect(summary({ ...INPUT, consents: [{ consentId: CONSENT, title: 'Souhlas', state }] })?.[1]).toBe(
        `consent:${state}:done`,
      );
    }
  });

  it('counts a requirement done when approved, on paper or Cleared, and open when Returned or pending', () => {
    const stateOf = (state: ChecklistInput['requirements'][number]['state']) =>
      summary({
        ...INPUT,
        requirements: [
          {
            documentTypeId: REQUIREMENT,
            name: 'Potvrzení',
            dueDate: null,
            state,
            submissionMode: 'anytime',
            openDaysBeforeStart: null,
          },
        ],
      })?.[2];

    expect(stateOf('approved')).toBe('document:approved:done');
    expect(stateOf('cleared')).toBe('document:cleared:done');
    expect(stateOf('returned')).toBe('document:returned:open');
    expect(stateOf('pending')).toBe('document:pending:open');
  });

  it('reports the Health record once it exists, with its soft deadline while open, and Cleared after cleanup', () => {
    const open = checklistOf({ ...INPUT, healthRecord: { complete: false, dueDate: '2027-06-26' } });
    const done = checklistOf({ ...INPUT, healthRecord: { complete: true, dueDate: '2027-06-26' } });
    const cleared = checklistOf({ ...INPUT, healthRecord: { complete: false, cleared: true, dueDate: '2027-06-26' } });

    expect(open).toContainEqual(
      expect.objectContaining({ kind: 'health_record', state: 'open', done: false, dueDate: '2027-06-26' }),
    );
    expect(done).toContainEqual(
      expect.objectContaining({ kind: 'health_record', state: 'done', done: true, dueDate: null }),
    );
    expect(cleared).toContainEqual(
      expect.objectContaining({ kind: 'health_record', state: 'cleared', done: true, dueDate: null }),
    );
  });

  it('leaves out the modules switched off', () => {
    expect(
      summary({
        ...INPUT,
        healthRecord: { complete: true },
        modules: { consents: false, documents: false, healthRecord: false },
      }),
    ).toEqual(['payment:open:open']);
  });

  it('gives a Cancelled child no checklist', () => {
    expect(checklistOf({ ...INPUT, participantStatus: 'cancelled' })).toBeNull();
  });

  it('tells what asks something of the guardians: not payment, nor a document waiting for review', () => {
    const items = checklistOf({
      ...INPUT,
      requirements: [
        {
          documentTypeId: REQUIREMENT,
          name: 'Potvrzení',
          dueDate: null,
          state: 'pending',
          submissionMode: 'anytime',
          openDaysBeforeStart: null,
        },
        {
          documentTypeId: CONSENT,
          name: 'Průkaz',
          dueDate: null,
          state: 'returned',
          submissionMode: 'anytime',
          openDaysBeforeStart: null,
        },
      ],
    });

    expect(items?.filter(isOpenForGuardians).map(({ kind, state }) => `${kind}:${state}`)).toEqual([
      'consent:unsigned',
      'document:returned',
    ]);
  });

  it('excludes paper_at_checkin before Turnus.startDate and days_before_start before opening from isOpenForGuardians', () => {
    const base = {
      ...INPUT,
      consents: [],
      turnusStartDate: '2027-07-10',
      requirements: [
        {
          documentTypeId: REQUIREMENT,
          name: 'Bezinfekčnost (okno)',
          dueDate: null,
          state: 'missing' as const,
          submissionMode: 'days_before_start' as const,
          openDaysBeforeStart: 2,
        },
        {
          documentTypeId: CONSENT,
          name: 'Bezinfekčnost (papír)',
          dueDate: null,
          state: 'missing' as const,
          submissionMode: 'paper_at_checkin' as const,
          openDaysBeforeStart: null,
        },
      ],
    };

    // Before opening (2027-07-07): neither is open for guardians.
    expect(checklistOf({ ...base, today: '2027-07-07' })?.filter(isOpenForGuardians)).toEqual([]);
    // On opening day (2027-07-08): days_before_start opens, paper_at_checkin stays deferred.
    expect(
      checklistOf({ ...base, today: '2027-07-08' })
        ?.filter(isOpenForGuardians)
        .map(({ key }) => key),
    ).toEqual([REQUIREMENT]);
    // On Turnus.startDate (2027-07-10): both are open.
    expect(
      checklistOf({ ...base, today: '2027-07-10' })
        ?.filter(isOpenForGuardians)
        .map(({ key }) => key),
    ).toEqual([REQUIREMENT, CONSENT]);
  });
});
