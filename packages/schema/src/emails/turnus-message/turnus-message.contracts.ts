import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import {
  TURNUS_MESSAGE_BODY_MAX_LENGTH,
  TURNUS_MESSAGE_SUBJECT_MAX_LENGTH,
  turnusMessageAudienceFilterSchema,
  turnusMessageBoardingPlaceSchema,
  turnusMessageOddilSchema,
  turnusMessageSchema,
  undeliverableParticipantSchema,
} from './turnus-message.resource.ts';

export const turnusMessageParamsSchema = z.object({ turnusId: z.uuid() });

export type TurnusMessageParams = z.infer<typeof turnusMessageParamsSchema>;

const turnusMessageSubjectSchema = z
  .string()
  .trim()
  .min(1)
  .max(TURNUS_MESSAGE_SUBJECT_MAX_LENGTH)
  .refine((subject) => !/[\r\n]/.test(subject), 'email_subject_one_line');

const turnusMessageBodyTextSchema = z.string().trim().min(1).max(TURNUS_MESSAGE_BODY_MAX_LENGTH);

export const previewTurnusMessageBodySchema = turnusMessageAudienceFilterSchema;

export type PreviewTurnusMessageBody = z.infer<typeof previewTurnusMessageBodySchema>;

export const turnusMessagePreviewSchema = z.object({
  recipientCount: z.number().int().nonnegative(),
  skippedUndeliverableCount: z.number().int().nonnegative(),
  undeliverableParticipants: z.array(undeliverableParticipantSchema),
  boardingPlaces: z.array(turnusMessageBoardingPlaceSchema),
  oddily: z.array(turnusMessageOddilSchema),
  availableFilters: z.object({
    consents: z.boolean(),
    documents: z.boolean(),
    healthRecord: z.boolean(),
    oddily: z.boolean(),
  }),
});

export type TurnusMessagePreview = z.infer<typeof turnusMessagePreviewSchema>;

export const testTurnusMessageBodySchema = z.object({
  subject: turnusMessageSubjectSchema,
  body: turnusMessageBodyTextSchema,
});

export type TestTurnusMessageBody = z.infer<typeof testTurnusMessageBodySchema>;

export const sendTurnusMessageBodySchema = z.object({
  audienceFilter: turnusMessageAudienceFilterSchema,
  subject: turnusMessageSubjectSchema,
  body: turnusMessageBodyTextSchema,
});

export type SendTurnusMessageBody = z.infer<typeof sendTurnusMessageBodySchema>;

// Lists sent free-form messages of a Turnus, newest first. Registrations read.
export const listTurnusMessagesEndpoint = defineEndpoint({
  method: 'GET',
  path: '/turnusy/:turnusId/messages',
  params: turnusMessageParamsSchema,
  response: z.array(turnusMessageSchema),
});

// Counts unique deliverable Guardian emails and lists Participants with no deliverable Guardian for a filter.
// Registrations write.
export const previewTurnusMessageEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/messages/preview',
  params: turnusMessageParamsSchema,
  body: previewTurnusMessageBodySchema,
  response: turnusMessagePreviewSchema,
  status: 200,
});

// Sends one preview copy of the message to the signed-in admin's own address, rate-limited. Registrations write.
export const sendTestTurnusMessageEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/messages/test',
  params: turnusMessageParamsSchema,
  body: testTurnusMessageBodySchema,
});

// Persists the message, enqueues one notification job per unique deliverable Guardian email, audited.
// Registrations write.
export const sendTurnusMessageEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/messages',
  params: turnusMessageParamsSchema,
  body: sendTurnusMessageBodySchema,
  response: turnusMessageSchema,
});
