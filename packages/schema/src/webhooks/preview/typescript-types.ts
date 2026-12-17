import type { WebhookEventType, WebhookPayloadLevel } from '../events/webhook-constants.schema.ts';

function pascalCaseEvent(eventType: WebhookEventType): string {
  return eventType
    .split(/[._]/)
    .map((segment) => (segment[0]?.toUpperCase() ?? '') + segment.slice(1))
    .join('');
}

function fileTypeRef(includeDownloadUrls: boolean, allowed: boolean): string {
  return includeDownloadUrls && allowed ? 'WebhookFileWithDownloadUrl' : 'WebhookFileMetadata';
}

function renderEventDataFields(
  eventType: WebhookEventType,
  payloadLevel: WebhookPayloadLevel,
  includeDownloadUrls: boolean,
): string[] {
  const standard = payloadLevel === 'standard' || payloadLevel === 'full';
  const full = payloadLevel === 'full';
  const nonHealthFile = fileTypeRef(includeDownloadUrls, standard);
  const healthFile = fileTypeRef(includeDownloadUrls, full);

  switch (eventType) {
    case 'registration.created': {
      const lines = [
        'registrationId: string;',
        'campId: string;',
        'campName: string;',
        'turnusId: string;',
        'turnusName: string;',
        'turnusStartDate: string;',
        'turnusEndDate: string;',
        'participantCount: number;',
        'totalAmount: number;',
        'depositTotal: number;',
        "paymentChoice: 'full' | 'deposit';",
        "source: 'public' | 'api' | 'admin';",
        'submittedAt: string;',
        'adminUrl: string;',
      ];

      if (standard) {
        const participantFields = [
          'id: string;',
          'firstName: string;',
          'lastName: string;',
          'birthDate: string;',
          "status: 'registered' | 'cancelled';",
          'answers: Record<string, unknown>;',
          `prihlaskaFile: ${nonHealthFile} | null;`,
          ...(full
            ? [
                'birthNumber: string | null;',
                'healthNote: string | null;',
                'sensitiveAnswers: Record<string, unknown>;',
              ]
            : []),
        ];

        lines.push(
          'variableSymbol: string;',
          "paymentStatus: 'unpaid' | 'partly_paid' | 'deposit_paid' | 'paid' | 'overdue' | 'overpaid';",
          'amountDueNow: number;',
          'guardians: WebhookGuardianSummary[];',
          'answers: Record<string, unknown>;',
          ...(full ? ['sensitiveAnswers: Record<string, unknown>;'] : []),
          `participants: Array<{\n      ${participantFields.join('\n      ')}\n    }>;`,
          'priceLines: Array<{ kind: string; label: string | null; amount: number; participantId: string | null }>;',
        );
      }

      return lines;
    }

    case 'registration.moved': {
      const lines = [
        'registrationId: string;',
        'campId: string;',
        'campName: string;',
        'fromTurnusId: string;',
        'fromTurnusName: string;',
        'toTurnusId: string;',
        'toTurnusName: string;',
        'toTurnusStartDate: string;',
        'toTurnusEndDate: string;',
        'participantCount: number;',
        'totalAmount: number;',
        'movedAt: string;',
        'adminUrl: string;',
      ];

      if (standard) {
        const participantFields = [
          'id: string;',
          'firstName: string;',
          'lastName: string;',
          'birthDate: string;',
          "status: 'registered' | 'cancelled';",
          ...(full ? ['birthNumber: string | null;', 'healthNote: string | null;'] : []),
        ];

        lines.push(
          'variableSymbol: string;',
          'guardians: WebhookGuardianSummary[];',
          `participants: Array<{\n      ${participantFields.join('\n      ')}\n    }>;`,
        );
      }

      return lines;
    }

    case 'participant.cancelled': {
      const lines = [
        'registrationId: string;',
        'participantId: string;',
        'campId: string;',
        'campName: string;',
        'turnusId: string;',
        'turnusName: string;',
        'remainingActiveParticipants: number;',
        'cancelledAt: string;',
        'adminUrl: string;',
      ];

      if (standard) {
        const participantFields = [
          'id: string;',
          'firstName: string;',
          'lastName: string;',
          'birthDate: string;',
          "status: 'cancelled';",
          ...(full ? ['birthNumber: string | null;'] : []),
        ];

        lines.push(
          'variableSymbol: string;',
          `participant: {\n      ${participantFields.join('\n      ')}\n    };`,
          'guardians: WebhookGuardianSummary[];',
        );
      }

      return lines;
    }

    case 'registration.erased':
      return [
        'registrationId: string;',
        'campId: string;',
        'turnusId: string;',
        'erasedAt: string;',
        'adminUrl: string;',
      ];

    case 'payment.recorded': {
      const lines = [
        'paymentId: string;',
        'registrationId: string;',
        'campId: string;',
        'campName: string;',
        'turnusId: string;',
        'turnusName: string;',
        'amount: number;',
        'isCorrecting: boolean;',
        "payer: 'guardian' | 'company';",
        "source: 'manual' | 'comgate';",
        'paidAt: string;',
        'adminUrl: string;',
      ];

      if (standard) {
        lines.push(
          'variableSymbol: string;',
          'note: string | null;',
          "paymentStatus: 'unpaid' | 'partly_paid' | 'deposit_paid' | 'paid' | 'overdue' | 'overpaid';",
          'totalAmount: number;',
          'paidTotal: number;',
          'amountDueNow: number;',
          'guardians: WebhookGuardianSummary[];',
        );
      }

      return lines;
    }

    case 'invoice_request.created':
    case 'invoice_request.updated': {
      const timestampField = eventType === 'invoice_request.created' ? 'createdAt: string;' : 'updatedAt: string;';
      const lines = [
        'invoiceRequestId: string;',
        'registrationId: string;',
        'campId: string;',
        'campName: string;',
        'turnusId: string;',
        'turnusName: string;',
        'amount: number;',
        "status: 'requested' | 'invoiced';",
        timestampField,
        'adminUrl: string;',
      ];

      if (standard) {
        lines.push(
          'variableSymbol: string;',
          'companyName: string;',
          'companyIco: string | null;',
          'companyDic: string | null;',
          'companyAddress: string;',
          'contactEmail: string | null;',
          'note: string | null;',
          'guardians: WebhookGuardianSummary[];',
        );
      }

      return lines;
    }

    case 'invoice_request.invoiced': {
      const lines = [
        'invoiceRequestId: string;',
        'registrationId: string;',
        'campId: string;',
        'campName: string;',
        'turnusId: string;',
        'turnusName: string;',
        'amount: number;',
        "status: 'invoiced';",
        'invoiceFileCount: number;',
        'invoicedAt: string;',
        'adminUrl: string;',
      ];

      if (standard) {
        lines.push(
          'variableSymbol: string;',
          'companyName: string;',
          'companyIco: string | null;',
          'companyDic: string | null;',
          'companyAddress: string;',
          'contactEmail: string | null;',
          `invoiceFiles: ${nonHealthFile}[];`,
        );
      }

      return lines;
    }

    case 'consent.signed': {
      const lines = [
        'signatureId: string;',
        'consentId: string;',
        'consentVersionId: string;',
        'version: number;',
        'registrationId: string;',
        'participantId: string;',
        'campId: string;',
        'campName: string;',
        'turnusId: string;',
        'turnusName: string;',
        'declinedItemCount: number;',
        'signedAt: string;',
        'adminUrl: string;',
      ];

      if (standard) {
        lines.push(
          'variableSymbol: string;',
          'consentTitle: string;',
          'participant: WebhookParticipantSummary;',
          'signerName: string;',
          'signerPlace: string;',
          'signerEmail: string;',
          'declinedItems: Array<{ key: string; label: string }>;',
          `signedPdf: ${nonHealthFile} | null;`,
        );
      }

      return lines;
    }

    case 'consent.withdrawn': {
      const lines = [
        'signatureId: string;',
        'consentId: string;',
        'consentVersionId: string;',
        'version: number;',
        'registrationId: string;',
        'participantId: string;',
        'campId: string;',
        'campName: string;',
        'turnusId: string;',
        'turnusName: string;',
        'withdrawnAt: string;',
        'adminUrl: string;',
      ];

      if (standard) {
        lines.push(
          'variableSymbol: string;',
          'consentTitle: string;',
          'participant: WebhookParticipantSummary;',
          'withdrawnByEmail: string;',
        );
      }

      return lines;
    }

    case 'document.uploaded': {
      const lines = [
        'uploadId: string;',
        'documentTypeId: string;',
        'registrationId: string;',
        'participantId: string;',
        'campId: string;',
        'campName: string;',
        'turnusId: string;',
        'turnusName: string;',
        'isHealth: boolean;',
        "status: 'pending' | 'approved' | 'returned' | 'on_paper';",
        'uploadedAt: string;',
        'adminUrl: string;',
      ];

      if (standard) {
        // On standard, downloadUrl is omitted when isHealth === true.
        const docFileType = includeDownloadUrls ? 'WebhookFile' : 'WebhookFileMetadata';

        lines.push(
          'variableSymbol: string;',
          'documentTypeName: string;',
          'participant: WebhookParticipantSummary;',
          `file: ${docFileType};`,
        );
      }

      return lines;
    }

    case 'document.reviewed': {
      const lines = [
        'uploadId: string;',
        'documentTypeId: string;',
        'registrationId: string;',
        'participantId: string;',
        'campId: string;',
        'campName: string;',
        'turnusId: string;',
        'turnusName: string;',
        'isHealth: boolean;',
        "status: 'approved' | 'returned';",
        'reviewedAt: string;',
        'adminUrl: string;',
      ];

      if (standard) {
        const docFileType = includeDownloadUrls ? 'WebhookFile' : 'WebhookFileMetadata';

        lines.push(
          'variableSymbol: string;',
          'documentTypeName: string;',
          'participant: WebhookParticipantSummary;',
          'reviewNote: string | null;',
          `file: ${docFileType} | null;`,
        );
      }

      return lines;
    }

    case 'health_record.completed': {
      const lines = [
        'healthRecordId: string;',
        'registrationId: string;',
        'participantId: string;',
        'campId: string;',
        'campName: string;',
        'turnusId: string;',
        'turnusName: string;',
        "status: 'filled';",
        "source: 'digital' | 'paper';",
        'medicationCount: number;',
        'attachmentCount: number;',
        'completedAt: string;',
        'adminUrl: string;',
      ];

      if (standard) {
        lines.push(
          'variableSymbol: string;',
          'participant: WebhookParticipantSummary;',
          `attachments: ${healthFile}[];`,
        );
      }

      if (full) {
        lines.push(
          'answers: Record<string, unknown>;',
          'medications: Array<{ name: string; dosage: string; purpose: string | null; selfAdminister: boolean }>;',
        );
      }

      return lines;
    }

    case 'health_record.reopened': {
      const lines = [
        'healthRecordId: string;',
        'registrationId: string;',
        'participantId: string;',
        'campId: string;',
        'campName: string;',
        'turnusId: string;',
        'turnusName: string;',
        "status: 'in_progress';",
        'reopenedAt: string;',
        'adminUrl: string;',
      ];

      if (standard) {
        lines.push('variableSymbol: string;', 'participant: WebhookParticipantSummary;');
      }

      if (full) {
        lines.push(
          'answers: Record<string, unknown>;',
          'medications: Array<{ name: string; dosage: string; purpose: string | null; selfAdminister: boolean }>;',
        );
      }

      return lines;
    }

    case 'camp_letter.submitted': {
      const lines = [
        'letterId: string;',
        'registrationId: string;',
        'participantId: string;',
        'campId: string;',
        'campName: string;',
        'turnusId: string;',
        'turnusName: string;',
        'targetDeliveryDate: string;',
        "writerKind: 'guardian' | 'access_email' | 'share_link';",
        'hasPhoto: boolean;',
        'submittedAt: string;',
        'adminUrl: string;',
      ];

      if (standard) {
        lines.push(
          'variableSymbol: string;',
          'participant: WebhookParticipantSummary;',
          `photo: ${healthFile} | null;`,
        );
      }

      if (full) {
        lines.push('recipientTitle: string;', 'body: string;', 'senderDisplayName: string | null;');
      }

      return lines;
    }

    case 'webhook.test':
      return ['webhookId: string;', 'webhookName: string;', 'message: string;', 'sentAt: string;'];
  }
}

/**
 * Generate copy-ready TypeScript interfaces and a discriminated union matching the selected
 * Webhook events, payload level, and download-URL option.
 * @param eventTypes selected event types
 * @param payloadLevel payload sensitivity level
 * @param includeDownloadUrls whether optional 15-minute signed download URLs are enabled
 */
export function generateWebhookTypeScriptTypes(
  eventTypes: readonly WebhookEventType[],
  payloadLevel: WebhookPayloadLevel,
  includeDownloadUrls: boolean,
): string {
  const uniqueEvents = [...new Set(eventTypes)];
  const sections: string[] = [
    `// Campie Outbound Webhooks v1 - payloadLevel: '${payloadLevel}', includeDownloadUrls: ${String(includeDownloadUrls)}`,
    `export interface WebhookEnvelope<TEvent extends string, TData> {
  apiVersion: 'v1';
  eventId: string;
  eventType: TEvent;
  occurredAt: string;
  payloadLevel: '${payloadLevel}';
  organisation: {
    id: string;
    name: string;
    subdomain: string;
  };
  camp: {
    id: string;
    name: string;
    slug: string;
  } | null;
  actor: {
    kind: 'guardian' | 'api' | 'gateway' | 'admin' | 'system';
    source?: 'public' | 'api' | 'admin';
  };
  data: TData;
}`,
  ];

  const renderedBodies = uniqueEvents.map((eventType) => ({
    eventType,
    typeName: `${pascalCaseEvent(eventType)}WebhookEvent`,
    fields: renderEventDataFields(eventType, payloadLevel, includeDownloadUrls),
  }));

  const combinedBodyText = renderedBodies.map((item) => item.fields.join('\n')).join('\n');

  if (combinedBodyText.includes('WebhookGuardianSummary')) {
    sections.push(`export interface WebhookGuardianSummary {
  position: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
}`);
  }

  if (combinedBodyText.includes('WebhookParticipantSummary')) {
    sections.push(`export interface WebhookParticipantSummary {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string;
}`);
  }

  if (
    combinedBodyText.includes('WebhookFileMetadata') ||
    combinedBodyText.includes('WebhookFileWithDownloadUrl') ||
    combinedBodyText.includes('WebhookFile')
  ) {
    sections.push(`export interface WebhookFileMetadata {
  fileId: string;
  fileName: string;
  mimeType: string;
  size: number;
}`);
  }

  if (combinedBodyText.includes('WebhookFileWithDownloadUrl')) {
    sections.push(`export interface WebhookFileWithDownloadUrl extends WebhookFileMetadata {
  downloadUrl?: string;
  downloadUrlExpiresAt?: string;
}`);
  }

  if (/\bWebhookFile\b/.test(combinedBodyText)) {
    sections.push(`export interface WebhookFile extends WebhookFileMetadata {
  // Omitted for health-flagged documents unless payloadLevel is 'full'.
  downloadUrl?: string;
  downloadUrlExpiresAt?: string;
}`);
  }

  for (const { eventType, typeName, fields } of renderedBodies) {
    sections.push(`export type ${typeName} = WebhookEnvelope<
  '${eventType}',
  {
    ${fields.join('\n    ')}
  }
>;`);
  }

  const unionMembers =
    renderedBodies.length === 0 ? 'never' : renderedBodies.map((item) => item.typeName).join('\n  | ');

  sections.push(`export type CampieWebhookEvent =\n  | ${unionMembers};`);

  return sections.join('\n\n');
}
