import { z } from 'zod';

import {
  webhookEnvelopeSchema,
  webhookFileMetadataSchema,
  webhookFileSchema,
  webhookGuardianSummarySchema,
  webhookParticipantSummarySchema,
} from './envelope.schema.ts';
import type { WebhookEventType, WebhookPayloadLevel } from './webhook-constants.schema.ts';

// Shared domain enums reused across v1 webhook event data (kept additive-only in v1).
export const WEBHOOK_PAYMENT_CHOICES = ['full', 'deposit'] as const;
export const WEBHOOK_PAYMENT_STATUSES = [
  'unpaid',
  'partly_paid',
  'deposit_paid',
  'paid',
  'overdue',
  'overpaid',
] as const;
export const WEBHOOK_PARTICIPANT_STATUSES = ['registered', 'cancelled'] as const;
export const WEBHOOK_PAYMENT_PAYERS = ['guardian', 'company'] as const;
export const WEBHOOK_PAYMENT_SOURCES = ['manual', 'comgate'] as const;
export const WEBHOOK_INVOICE_REQUEST_STATUSES = ['requested', 'invoiced'] as const;
export const WEBHOOK_DOCUMENT_UPLOAD_STATUSES = ['pending', 'approved', 'returned', 'on_paper'] as const;
export const WEBHOOK_HEALTH_RECORD_SOURCES = ['digital', 'paper'] as const;
export const WEBHOOK_CAMP_LETTER_WRITER_KINDS = ['guardian', 'access_email', 'share_link'] as const;

const webhookPriceLineSchema = z.object({
  kind: z.string(),
  label: z.string().nullable(),
  amount: z.number().int(),
  participantId: z.uuid().nullable(),
});

const webhookMedicationSchema = z.object({
  name: z.string(),
  dosage: z.string(),
  purpose: z.string().nullable(),
  selfAdminister: z.boolean(),
});

const webhookDeclinedItemSchema = z.object({
  key: z.string(),
  label: z.string(),
});

const webhookAnswerRecordSchema = z.record(z.string(), z.unknown());

// 1. registration.created
export const registrationCreatedMinimalDataSchema = z.object({
  registrationId: z.uuid(),
  campId: z.uuid(),
  campName: z.string(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  turnusStartDate: z.iso.date(),
  turnusEndDate: z.iso.date(),
  participantCount: z.number().int().nonnegative(),
  totalAmount: z.number().int(),
  depositTotal: z.number().int(),
  paymentChoice: z.enum(WEBHOOK_PAYMENT_CHOICES),
  source: z.enum(['public', 'api', 'admin']),
  submittedAt: z.iso.datetime(),
  adminUrl: z.url(),
});

const registrationCreatedParticipantStandardSchema = webhookParticipantSummarySchema.extend({
  status: z.enum(WEBHOOK_PARTICIPANT_STATUSES),
  answers: webhookAnswerRecordSchema,
  prihlaskaFile: webhookFileSchema.nullable(),
});

const registrationCreatedParticipantFullSchema = registrationCreatedParticipantStandardSchema.extend({
  birthNumber: z.string().nullable(),
  healthNote: z.string().nullable(),
  sensitiveAnswers: webhookAnswerRecordSchema,
});

export const registrationCreatedStandardDataSchema = registrationCreatedMinimalDataSchema.extend({
  variableSymbol: z.string(),
  paymentStatus: z.enum(WEBHOOK_PAYMENT_STATUSES),
  amountDueNow: z.number().int(),
  guardians: z.array(webhookGuardianSummarySchema),
  answers: webhookAnswerRecordSchema,
  participants: z.array(registrationCreatedParticipantStandardSchema),
  priceLines: z.array(webhookPriceLineSchema),
});

export const registrationCreatedFullDataSchema = registrationCreatedStandardDataSchema.extend({
  sensitiveAnswers: webhookAnswerRecordSchema,
  participants: z.array(registrationCreatedParticipantFullSchema),
});

// 2. registration.moved
export const registrationMovedMinimalDataSchema = z.object({
  registrationId: z.uuid(),
  campId: z.uuid(),
  campName: z.string(),
  fromTurnusId: z.uuid(),
  fromTurnusName: z.string(),
  toTurnusId: z.uuid(),
  toTurnusName: z.string(),
  toTurnusStartDate: z.iso.date(),
  toTurnusEndDate: z.iso.date(),
  participantCount: z.number().int().nonnegative(),
  totalAmount: z.number().int(),
  movedAt: z.iso.datetime(),
  adminUrl: z.url(),
});

const registrationMovedParticipantStandardSchema = webhookParticipantSummarySchema.extend({
  status: z.enum(WEBHOOK_PARTICIPANT_STATUSES),
});

const registrationMovedParticipantFullSchema = registrationMovedParticipantStandardSchema.extend({
  birthNumber: z.string().nullable(),
  healthNote: z.string().nullable(),
});

export const registrationMovedStandardDataSchema = registrationMovedMinimalDataSchema.extend({
  variableSymbol: z.string(),
  guardians: z.array(webhookGuardianSummarySchema),
  participants: z.array(registrationMovedParticipantStandardSchema),
});

export const registrationMovedFullDataSchema = registrationMovedStandardDataSchema.extend({
  participants: z.array(registrationMovedParticipantFullSchema),
});

// 3. participant.cancelled
export const participantCancelledMinimalDataSchema = z.object({
  registrationId: z.uuid(),
  participantId: z.uuid(),
  campId: z.uuid(),
  campName: z.string(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  remainingActiveParticipants: z.number().int().nonnegative(),
  cancelledAt: z.iso.datetime(),
  adminUrl: z.url(),
});

const cancelledParticipantStandardSchema = webhookParticipantSummarySchema.extend({
  status: z.literal('cancelled'),
});

const cancelledParticipantFullSchema = cancelledParticipantStandardSchema.extend({
  birthNumber: z.string().nullable(),
});

export const participantCancelledStandardDataSchema = participantCancelledMinimalDataSchema.extend({
  variableSymbol: z.string(),
  participant: cancelledParticipantStandardSchema,
  guardians: z.array(webhookGuardianSummarySchema),
});

export const participantCancelledFullDataSchema = participantCancelledStandardDataSchema.extend({
  participant: cancelledParticipantFullSchema,
});

// 4. registration.erased (tombstone-only across all payload levels; zero PII)
export const registrationErasedDataSchema = z.object({
  registrationId: z.uuid(),
  campId: z.uuid(),
  turnusId: z.uuid(),
  erasedAt: z.iso.datetime(),
  adminUrl: z.url(),
});

// 5. payment.recorded
export const paymentRecordedMinimalDataSchema = z.object({
  paymentId: z.uuid(),
  registrationId: z.uuid(),
  campId: z.uuid(),
  campName: z.string(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  amount: z.number().int(),
  isCorrecting: z.boolean(),
  payer: z.enum(WEBHOOK_PAYMENT_PAYERS),
  source: z.enum(WEBHOOK_PAYMENT_SOURCES),
  paidAt: z.iso.datetime(),
  adminUrl: z.url(),
});

export const paymentRecordedStandardDataSchema = paymentRecordedMinimalDataSchema.extend({
  variableSymbol: z.string(),
  note: z.string().nullable(),
  paymentStatus: z.enum(WEBHOOK_PAYMENT_STATUSES),
  totalAmount: z.number().int(),
  paidTotal: z.number().int(),
  amountDueNow: z.number().int(),
  guardians: z.array(webhookGuardianSummarySchema),
});

// 6. invoice_request.created
export const invoiceRequestCreatedMinimalDataSchema = z.object({
  invoiceRequestId: z.uuid(),
  registrationId: z.uuid(),
  campId: z.uuid(),
  campName: z.string(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  amount: z.number().int(),
  status: z.enum(WEBHOOK_INVOICE_REQUEST_STATUSES),
  createdAt: z.iso.datetime(),
  adminUrl: z.url(),
});

export const invoiceRequestCreatedStandardDataSchema = invoiceRequestCreatedMinimalDataSchema.extend({
  variableSymbol: z.string(),
  companyName: z.string(),
  companyIco: z.string().nullable(),
  companyDic: z.string().nullable(),
  companyAddress: z.string(),
  contactEmail: z.string().nullable(),
  note: z.string().nullable(),
  guardians: z.array(webhookGuardianSummarySchema),
});

// 7. invoice_request.updated
export const invoiceRequestUpdatedMinimalDataSchema = z.object({
  invoiceRequestId: z.uuid(),
  registrationId: z.uuid(),
  campId: z.uuid(),
  campName: z.string(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  amount: z.number().int(),
  status: z.enum(WEBHOOK_INVOICE_REQUEST_STATUSES),
  updatedAt: z.iso.datetime(),
  adminUrl: z.url(),
});

export const invoiceRequestUpdatedStandardDataSchema = invoiceRequestUpdatedMinimalDataSchema.extend({
  variableSymbol: z.string(),
  companyName: z.string(),
  companyIco: z.string().nullable(),
  companyDic: z.string().nullable(),
  companyAddress: z.string(),
  contactEmail: z.string().nullable(),
  note: z.string().nullable(),
  guardians: z.array(webhookGuardianSummarySchema),
});

// 8. invoice_request.invoiced
export const invoiceRequestInvoicedMinimalDataSchema = z.object({
  invoiceRequestId: z.uuid(),
  registrationId: z.uuid(),
  campId: z.uuid(),
  campName: z.string(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  amount: z.number().int(),
  status: z.literal('invoiced'),
  invoiceFileCount: z.number().int().nonnegative(),
  invoicedAt: z.iso.datetime(),
  adminUrl: z.url(),
});

export const invoiceRequestInvoicedStandardDataSchema = invoiceRequestInvoicedMinimalDataSchema.extend({
  variableSymbol: z.string(),
  companyName: z.string(),
  companyIco: z.string().nullable(),
  companyDic: z.string().nullable(),
  companyAddress: z.string(),
  contactEmail: z.string().nullable(),
  invoiceFiles: z.array(webhookFileSchema),
});

// 9. consent.signed
export const consentSignedMinimalDataSchema = z.object({
  signatureId: z.uuid(),
  consentId: z.uuid(),
  consentVersionId: z.uuid(),
  version: z.number().int().positive(),
  registrationId: z.uuid(),
  participantId: z.uuid(),
  campId: z.uuid(),
  campName: z.string(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  declinedItemCount: z.number().int().nonnegative(),
  signedAt: z.iso.datetime(),
  adminUrl: z.url(),
});

export const consentSignedStandardDataSchema = consentSignedMinimalDataSchema.extend({
  variableSymbol: z.string(),
  consentTitle: z.string(),
  participant: webhookParticipantSummarySchema,
  signerName: z.string(),
  signerPlace: z.string(),
  signerEmail: z.string(),
  declinedItems: z.array(webhookDeclinedItemSchema),
  signedPdf: webhookFileSchema.nullable(),
});

// 10. consent.withdrawn
export const consentWithdrawnMinimalDataSchema = z.object({
  signatureId: z.uuid(),
  consentId: z.uuid(),
  consentVersionId: z.uuid(),
  version: z.number().int().positive(),
  registrationId: z.uuid(),
  participantId: z.uuid(),
  campId: z.uuid(),
  campName: z.string(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  withdrawnAt: z.iso.datetime(),
  adminUrl: z.url(),
});

export const consentWithdrawnStandardDataSchema = consentWithdrawnMinimalDataSchema.extend({
  variableSymbol: z.string(),
  consentTitle: z.string(),
  participant: webhookParticipantSummarySchema,
  withdrawnByEmail: z.string(),
});

// 11. document.uploaded
export const documentUploadedMinimalDataSchema = z.object({
  uploadId: z.uuid(),
  documentTypeId: z.uuid(),
  registrationId: z.uuid(),
  participantId: z.uuid(),
  campId: z.uuid(),
  campName: z.string(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  isHealth: z.boolean(),
  status: z.enum(WEBHOOK_DOCUMENT_UPLOAD_STATUSES),
  uploadedAt: z.iso.datetime(),
  adminUrl: z.url(),
});

const documentUploadedBaseStandardSchema = documentUploadedMinimalDataSchema.extend({
  variableSymbol: z.string(),
  documentTypeName: z.string(),
  participant: webhookParticipantSummarySchema,
  file: webhookFileSchema,
});

// Defense-in-depth: on standard payloads, a health-flagged document must never carry a download URL.
function forbidHealthDownloadUrlOnStandard(
  data: {
    readonly isHealth: boolean;
    readonly file: { readonly downloadUrl?: string; readonly downloadUrlExpiresAt?: string } | null;
  },
  ctx: z.RefinementCtx,
): void {
  if (
    data.isHealth &&
    data.file !== null &&
    (data.file.downloadUrl !== undefined || data.file.downloadUrlExpiresAt !== undefined)
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['file', 'downloadUrl'],
      message: 'health_document_download_url_forbidden_on_standard',
    });
  }
}

export const documentUploadedStandardDataSchema = documentUploadedBaseStandardSchema.superRefine(
  forbidHealthDownloadUrlOnStandard,
);

export const documentUploadedFullDataSchema = documentUploadedBaseStandardSchema;

// 12. document.reviewed
export const documentReviewedMinimalDataSchema = z.object({
  uploadId: z.uuid(),
  documentTypeId: z.uuid(),
  registrationId: z.uuid(),
  participantId: z.uuid(),
  campId: z.uuid(),
  campName: z.string(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  isHealth: z.boolean(),
  status: z.enum(['approved', 'returned']),
  reviewedAt: z.iso.datetime(),
  adminUrl: z.url(),
});

const documentReviewedBaseStandardSchema = documentReviewedMinimalDataSchema.extend({
  variableSymbol: z.string(),
  documentTypeName: z.string(),
  participant: webhookParticipantSummarySchema,
  reviewNote: z.string().nullable(),
  file: webhookFileSchema.nullable(),
});

export const documentReviewedStandardDataSchema = documentReviewedBaseStandardSchema.superRefine(
  forbidHealthDownloadUrlOnStandard,
);

export const documentReviewedFullDataSchema = documentReviewedBaseStandardSchema;

// 13. health_record.completed
export const healthRecordCompletedMinimalDataSchema = z.object({
  healthRecordId: z.uuid(),
  registrationId: z.uuid(),
  participantId: z.uuid(),
  campId: z.uuid(),
  campName: z.string(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  status: z.literal('filled'),
  source: z.enum(WEBHOOK_HEALTH_RECORD_SOURCES),
  medicationCount: z.number().int().nonnegative(),
  attachmentCount: z.number().int().nonnegative(),
  completedAt: z.iso.datetime(),
  adminUrl: z.url(),
});

// Standard deliberately excludes health answers, medications, and attachment download URLs.
export const healthRecordCompletedStandardDataSchema = healthRecordCompletedMinimalDataSchema.extend({
  variableSymbol: z.string(),
  participant: webhookParticipantSummarySchema,
  attachments: z.array(webhookFileMetadataSchema),
});

export const healthRecordCompletedFullDataSchema = healthRecordCompletedStandardDataSchema.extend({
  answers: webhookAnswerRecordSchema,
  medications: z.array(webhookMedicationSchema),
  attachments: z.array(webhookFileSchema),
});

// 14. health_record.reopened
export const healthRecordReopenedMinimalDataSchema = z.object({
  healthRecordId: z.uuid(),
  registrationId: z.uuid(),
  participantId: z.uuid(),
  campId: z.uuid(),
  campName: z.string(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  status: z.literal('in_progress'),
  reopenedAt: z.iso.datetime(),
  adminUrl: z.url(),
});

export const healthRecordReopenedStandardDataSchema = healthRecordReopenedMinimalDataSchema.extend({
  variableSymbol: z.string(),
  participant: webhookParticipantSummarySchema,
});

export const healthRecordReopenedFullDataSchema = healthRecordReopenedStandardDataSchema.extend({
  answers: webhookAnswerRecordSchema,
  medications: z.array(webhookMedicationSchema),
});

// 15. camp_letter.submitted
export const campLetterSubmittedMinimalDataSchema = z.object({
  letterId: z.uuid(),
  registrationId: z.uuid(),
  participantId: z.uuid(),
  campId: z.uuid(),
  campName: z.string(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  targetDeliveryDate: z.iso.date(),
  writerKind: z.enum(WEBHOOK_CAMP_LETTER_WRITER_KINDS),
  hasPhoto: z.boolean(),
  submittedAt: z.iso.datetime(),
  adminUrl: z.url(),
});

// Standard deliberately excludes encrypted letter body, recipient title, sender display name, and photo download URL.
export const campLetterSubmittedStandardDataSchema = campLetterSubmittedMinimalDataSchema.extend({
  variableSymbol: z.string(),
  participant: webhookParticipantSummarySchema,
  photo: webhookFileMetadataSchema.nullable(),
});

export const campLetterSubmittedFullDataSchema = campLetterSubmittedStandardDataSchema.extend({
  recipientTitle: z.string(),
  body: z.string(),
  senderDisplayName: z.string().nullable(),
  photo: webhookFileSchema.nullable(),
});

// 16. webhook.test
export const webhookTestDataSchema = z.object({
  webhookId: z.uuid(),
  webhookName: z.string(),
  message: z.string(),
  sentAt: z.iso.datetime(),
});

type PayloadSchemasByLevel = {
  readonly minimal: z.ZodType;
  readonly standard: z.ZodType;
  readonly full: z.ZodType;
};

// Registry of v1 Webhook event data schemas per eventType and payloadLevel.
export const WEBHOOK_EVENT_DATA_SCHEMAS = {
  'registration.created': {
    minimal: registrationCreatedMinimalDataSchema,
    standard: registrationCreatedStandardDataSchema,
    full: registrationCreatedFullDataSchema,
  },
  'registration.moved': {
    minimal: registrationMovedMinimalDataSchema,
    standard: registrationMovedStandardDataSchema,
    full: registrationMovedFullDataSchema,
  },
  'participant.cancelled': {
    minimal: participantCancelledMinimalDataSchema,
    standard: participantCancelledStandardDataSchema,
    full: participantCancelledFullDataSchema,
  },
  'registration.erased': {
    minimal: registrationErasedDataSchema,
    standard: registrationErasedDataSchema,
    full: registrationErasedDataSchema,
  },
  'payment.recorded': {
    minimal: paymentRecordedMinimalDataSchema,
    standard: paymentRecordedStandardDataSchema,
    full: paymentRecordedStandardDataSchema,
  },
  'invoice_request.created': {
    minimal: invoiceRequestCreatedMinimalDataSchema,
    standard: invoiceRequestCreatedStandardDataSchema,
    full: invoiceRequestCreatedStandardDataSchema,
  },
  'invoice_request.updated': {
    minimal: invoiceRequestUpdatedMinimalDataSchema,
    standard: invoiceRequestUpdatedStandardDataSchema,
    full: invoiceRequestUpdatedStandardDataSchema,
  },
  'invoice_request.invoiced': {
    minimal: invoiceRequestInvoicedMinimalDataSchema,
    standard: invoiceRequestInvoicedStandardDataSchema,
    full: invoiceRequestInvoicedStandardDataSchema,
  },
  'consent.signed': {
    minimal: consentSignedMinimalDataSchema,
    standard: consentSignedStandardDataSchema,
    full: consentSignedStandardDataSchema,
  },
  'consent.withdrawn': {
    minimal: consentWithdrawnMinimalDataSchema,
    standard: consentWithdrawnStandardDataSchema,
    full: consentWithdrawnStandardDataSchema,
  },
  'document.uploaded': {
    minimal: documentUploadedMinimalDataSchema,
    standard: documentUploadedStandardDataSchema,
    full: documentUploadedFullDataSchema,
  },
  'document.reviewed': {
    minimal: documentReviewedMinimalDataSchema,
    standard: documentReviewedStandardDataSchema,
    full: documentReviewedFullDataSchema,
  },
  'health_record.completed': {
    minimal: healthRecordCompletedMinimalDataSchema,
    standard: healthRecordCompletedStandardDataSchema,
    full: healthRecordCompletedFullDataSchema,
  },
  'health_record.reopened': {
    minimal: healthRecordReopenedMinimalDataSchema,
    standard: healthRecordReopenedStandardDataSchema,
    full: healthRecordReopenedFullDataSchema,
  },
  'camp_letter.submitted': {
    minimal: campLetterSubmittedMinimalDataSchema,
    standard: campLetterSubmittedStandardDataSchema,
    full: campLetterSubmittedFullDataSchema,
  },
  'webhook.test': {
    minimal: webhookTestDataSchema,
    standard: webhookTestDataSchema,
    full: webhookTestDataSchema,
  },
} as const satisfies Record<WebhookEventType, PayloadSchemasByLevel>;

// Registry of complete v1 Webhook envelope schemas per eventType and payloadLevel.
export const WEBHOOK_ENVELOPE_SCHEMAS = {
  'registration.created': {
    minimal: webhookEnvelopeSchema('registration.created', 'minimal', registrationCreatedMinimalDataSchema),
    standard: webhookEnvelopeSchema('registration.created', 'standard', registrationCreatedStandardDataSchema),
    full: webhookEnvelopeSchema('registration.created', 'full', registrationCreatedFullDataSchema),
  },
  'registration.moved': {
    minimal: webhookEnvelopeSchema('registration.moved', 'minimal', registrationMovedMinimalDataSchema),
    standard: webhookEnvelopeSchema('registration.moved', 'standard', registrationMovedStandardDataSchema),
    full: webhookEnvelopeSchema('registration.moved', 'full', registrationMovedFullDataSchema),
  },
  'participant.cancelled': {
    minimal: webhookEnvelopeSchema('participant.cancelled', 'minimal', participantCancelledMinimalDataSchema),
    standard: webhookEnvelopeSchema('participant.cancelled', 'standard', participantCancelledStandardDataSchema),
    full: webhookEnvelopeSchema('participant.cancelled', 'full', participantCancelledFullDataSchema),
  },
  'registration.erased': {
    minimal: webhookEnvelopeSchema('registration.erased', 'minimal', registrationErasedDataSchema),
    standard: webhookEnvelopeSchema('registration.erased', 'standard', registrationErasedDataSchema),
    full: webhookEnvelopeSchema('registration.erased', 'full', registrationErasedDataSchema),
  },
  'payment.recorded': {
    minimal: webhookEnvelopeSchema('payment.recorded', 'minimal', paymentRecordedMinimalDataSchema),
    standard: webhookEnvelopeSchema('payment.recorded', 'standard', paymentRecordedStandardDataSchema),
    full: webhookEnvelopeSchema('payment.recorded', 'full', paymentRecordedStandardDataSchema),
  },
  'invoice_request.created': {
    minimal: webhookEnvelopeSchema('invoice_request.created', 'minimal', invoiceRequestCreatedMinimalDataSchema),
    standard: webhookEnvelopeSchema('invoice_request.created', 'standard', invoiceRequestCreatedStandardDataSchema),
    full: webhookEnvelopeSchema('invoice_request.created', 'full', invoiceRequestCreatedStandardDataSchema),
  },
  'invoice_request.updated': {
    minimal: webhookEnvelopeSchema('invoice_request.updated', 'minimal', invoiceRequestUpdatedMinimalDataSchema),
    standard: webhookEnvelopeSchema('invoice_request.updated', 'standard', invoiceRequestUpdatedStandardDataSchema),
    full: webhookEnvelopeSchema('invoice_request.updated', 'full', invoiceRequestUpdatedStandardDataSchema),
  },
  'invoice_request.invoiced': {
    minimal: webhookEnvelopeSchema('invoice_request.invoiced', 'minimal', invoiceRequestInvoicedMinimalDataSchema),
    standard: webhookEnvelopeSchema('invoice_request.invoiced', 'standard', invoiceRequestInvoicedStandardDataSchema),
    full: webhookEnvelopeSchema('invoice_request.invoiced', 'full', invoiceRequestInvoicedStandardDataSchema),
  },
  'consent.signed': {
    minimal: webhookEnvelopeSchema('consent.signed', 'minimal', consentSignedMinimalDataSchema),
    standard: webhookEnvelopeSchema('consent.signed', 'standard', consentSignedStandardDataSchema),
    full: webhookEnvelopeSchema('consent.signed', 'full', consentSignedStandardDataSchema),
  },
  'consent.withdrawn': {
    minimal: webhookEnvelopeSchema('consent.withdrawn', 'minimal', consentWithdrawnMinimalDataSchema),
    standard: webhookEnvelopeSchema('consent.withdrawn', 'standard', consentWithdrawnStandardDataSchema),
    full: webhookEnvelopeSchema('consent.withdrawn', 'full', consentWithdrawnStandardDataSchema),
  },
  'document.uploaded': {
    minimal: webhookEnvelopeSchema('document.uploaded', 'minimal', documentUploadedMinimalDataSchema),
    standard: webhookEnvelopeSchema('document.uploaded', 'standard', documentUploadedStandardDataSchema),
    full: webhookEnvelopeSchema('document.uploaded', 'full', documentUploadedFullDataSchema),
  },
  'document.reviewed': {
    minimal: webhookEnvelopeSchema('document.reviewed', 'minimal', documentReviewedMinimalDataSchema),
    standard: webhookEnvelopeSchema('document.reviewed', 'standard', documentReviewedStandardDataSchema),
    full: webhookEnvelopeSchema('document.reviewed', 'full', documentReviewedFullDataSchema),
  },
  'health_record.completed': {
    minimal: webhookEnvelopeSchema('health_record.completed', 'minimal', healthRecordCompletedMinimalDataSchema),
    standard: webhookEnvelopeSchema('health_record.completed', 'standard', healthRecordCompletedStandardDataSchema),
    full: webhookEnvelopeSchema('health_record.completed', 'full', healthRecordCompletedFullDataSchema),
  },
  'health_record.reopened': {
    minimal: webhookEnvelopeSchema('health_record.reopened', 'minimal', healthRecordReopenedMinimalDataSchema),
    standard: webhookEnvelopeSchema('health_record.reopened', 'standard', healthRecordReopenedStandardDataSchema),
    full: webhookEnvelopeSchema('health_record.reopened', 'full', healthRecordReopenedFullDataSchema),
  },
  'camp_letter.submitted': {
    minimal: webhookEnvelopeSchema('camp_letter.submitted', 'minimal', campLetterSubmittedMinimalDataSchema),
    standard: webhookEnvelopeSchema('camp_letter.submitted', 'standard', campLetterSubmittedStandardDataSchema),
    full: webhookEnvelopeSchema('camp_letter.submitted', 'full', campLetterSubmittedFullDataSchema),
  },
  'webhook.test': {
    minimal: webhookEnvelopeSchema('webhook.test', 'minimal', webhookTestDataSchema),
    standard: webhookEnvelopeSchema('webhook.test', 'standard', webhookTestDataSchema),
    full: webhookEnvelopeSchema('webhook.test', 'full', webhookTestDataSchema),
  },
} as const satisfies Record<WebhookEventType, PayloadSchemasByLevel>;

export type WebhookEnvelope<
  TEvent extends WebhookEventType = WebhookEventType,
  TLevel extends WebhookPayloadLevel = WebhookPayloadLevel,
> = z.infer<(typeof WEBHOOK_ENVELOPE_SCHEMAS)[TEvent][TLevel]>;

/**
 * Look up the strict Zod envelope schema for an event type and payload level.
 * @param eventType v1 Webhook event type
 * @param payloadLevel payload sensitivity level
 */
export function getWebhookEnvelopeSchema<TEvent extends WebhookEventType, TLevel extends WebhookPayloadLevel>(
  eventType: TEvent,
  payloadLevel: TLevel,
): (typeof WEBHOOK_ENVELOPE_SCHEMAS)[TEvent][TLevel] {
  return WEBHOOK_ENVELOPE_SCHEMAS[eventType][payloadLevel];
}
