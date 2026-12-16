import { z } from 'zod';

import type { ConsentState } from '@repo/schema/consents';
import {
  isRequirementDeferredForGuardians,
  UPLOAD_STATUSES,
  type DocumentSubmissionMode,
} from '@repo/schema/documents';
import type { ParticipantStatus } from '@repo/schema/registrations';

// What a child's checklist is made of, each module reporting its own items.
export const CHECKLIST_ITEM_KINDS = ['payment', 'missing_answers', 'consent', 'health_record', 'document'] as const;

export type ChecklistItemKind = (typeof CHECKLIST_ITEM_KINDS)[number];

// A requirement's state for a child: nothing handed in, its newest document's review, or Cleared by the
// Turnus cleanup, which counts as done.
export const REQUIREMENT_STATES = ['missing', ...UPLOAD_STATUSES, 'cleared'] as const;

export type RequirementState = (typeof REQUIREMENT_STATES)[number];

export const checklistItemSchema = z.object({
  kind: z.enum(CHECKLIST_ITEM_KINDS),
  // The Consent's or requirement's id; null for the items a child has one of.
  key: z.uuid().nullable(),
  // The Consent's title or the requirement's name; null for the platform's own wording of the kind.
  label: z.string().nullable(),
  // The item's own state: a Consent's, a requirement's, or `open`/`done`.
  state: z.string(),
  done: z.boolean(),
  dueDate: z.iso.date().nullable(),
  // Missing answers only: how many.
  count: z.number().int().nullable(),
  // True for document requirements not yet open for guardians (`paper_at_checkin` before Turnus start, or
  // `days_before_start` before Turnus start - openDaysBeforeStart); excluded from guardian reminders.
  notYetOpen: z.boolean(),
});

export type ChecklistItem = z.infer<typeof checklistItemSchema>;

export interface ChecklistInput {
  readonly participantStatus: ParticipantStatus;
  // The Camp's modules that report items; a module switched off reports none.
  readonly modules: { readonly consents: boolean; readonly documents: boolean; readonly healthRecord: boolean };
  // The Registration's amount due now and its due date.
  readonly payment: { readonly amountDue: number; readonly dueDate: string | null };
  // Required answers the child still owes to fields added in later versions of the form.
  readonly missingAnswers: number;
  readonly consents: readonly {
    readonly consentId: string;
    readonly title: string;
    readonly state: ConsentState | 'cleared';
  }[];
  // Whether the Health record is complete (or cleared by Post-Turnus cleanup) and its optional soft deadline;
  // null when no Health record form version has been published yet.
  readonly healthRecord: {
    readonly complete: boolean;
    readonly cleared?: boolean;
    readonly dueDate?: string | null;
  } | null;
  readonly requirements: readonly {
    readonly documentTypeId: string;
    readonly name: string;
    readonly dueDate: string | null;
    readonly state: RequirementState;
    readonly submissionMode: DocumentSubmissionMode;
    readonly openDaysBeforeStart: number | null;
  }[];
  // Turnus start date and current Prague date (YYYY-MM-DD), used to evaluate pre-camp deferred requirements.
  readonly turnusStartDate: string;
  readonly today: string;
}

const item = (fields: Partial<ChecklistItem> & Pick<ChecklistItem, 'kind' | 'state' | 'done'>): ChecklistItem => ({
  key: null,
  label: null,
  dueDate: null,
  count: null,
  notYetOpen: false,
  ...fields,
});

/**
 * Gather a child's checklist from what each module reports: payment, missing answers, each Consent, the
 * Health record and each document requirement. A Withdrawn Consent is the guardians' answer, so it counts
 * as done; a document waiting for review is not done but asks nothing of them.
 * @param input what each module reports for the child
 * @returns the items, or null for a Cancelled child, who has no checklist
 */
export function checklistOf(input: ChecklistInput): ChecklistItem[] | null {
  if (input.participantStatus === 'cancelled') {
    return null;
  }

  const paid = input.payment.amountDue <= 0;
  const items: ChecklistItem[] = [
    item({
      kind: 'payment',
      state: paid ? 'done' : 'open',
      done: paid,
      dueDate: paid ? null : input.payment.dueDate,
    }),
  ];

  if (input.missingAnswers > 0) {
    items.push(item({ kind: 'missing_answers', state: 'open', done: false, count: input.missingAnswers }));
  }

  if (input.modules.consents) {
    items.push(
      ...input.consents.map(({ consentId, title, state }) =>
        item({ kind: 'consent', key: consentId, label: title, state, done: state !== 'unsigned' }),
      ),
    );
  }

  if (input.modules.healthRecord && input.healthRecord !== null) {
    const { complete, cleared = false, dueDate = null } = input.healthRecord;
    const done = complete || cleared;

    items.push(
      item({
        kind: 'health_record',
        state: cleared ? 'cleared' : complete ? 'done' : 'open',
        done,
        dueDate: done ? null : dueDate,
      }),
    );
  }

  if (input.modules.documents) {
    items.push(
      ...input.requirements.map(({ documentTypeId, name, dueDate, state, submissionMode, openDaysBeforeStart }) =>
        item({
          kind: 'document',
          key: documentTypeId,
          label: name,
          state,
          done: state === 'approved' || state === 'cleared',
          dueDate,
          notYetOpen: isRequirementDeferredForGuardians(
            { submissionMode, openDaysBeforeStart },
            input.turnusStartDate,
            input.today,
          ),
        }),
      ),
    );
  }

  return items;
}

/**
 * Tell whether an item asks something of the guardians other than money: open, not deferred until closer to
 * departure, and not a document waiting for the camp's review. Payment is reminded on its own.
 * @param item the checklist item
 */
export function isOpenForGuardians(item: ChecklistItem): boolean {
  return (
    !item.done && !item.notYetOpen && item.kind !== 'payment' && !(item.kind === 'document' && item.state === 'pending')
  );
}
