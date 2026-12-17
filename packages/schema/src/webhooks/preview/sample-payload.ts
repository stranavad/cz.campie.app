import type { WebhookFile, WebhookFileMetadata } from '../events/envelope.schema.ts';
import { getWebhookEnvelopeSchema, type WebhookEnvelope } from '../events/event-payloads.schema.ts';
import {
  WEBHOOK_API_VERSION,
  type WebhookActorKind,
  type WebhookActorSource,
  type WebhookEventType,
  type WebhookPayloadLevel,
} from '../events/webhook-constants.schema.ts';

// Deterministic UUIDv7 placeholders for obviously fake sample payloads.
const SAMPLE_IDS = {
  event: '0195a000-0000-7000-8000-000000000001',
  organisation: '0195a000-0000-7000-8000-000000000010',
  camp: '0195a000-0000-7000-8000-000000000020',
  turnus: '0195a000-0000-7000-8000-000000000030',
  previousTurnus: '0195a000-0000-7000-8000-000000000031',
  registration: '0195a000-0000-7000-8000-000000000040',
  participant: '0195a000-0000-7000-8000-000000000050',
  payment: '0195a000-0000-7000-8000-000000000060',
  invoiceRequest: '0195a000-0000-7000-8000-000000000070',
  consent: '0195a000-0000-7000-8000-000000000080',
  consentVersion: '0195a000-0000-7000-8000-000000000081',
  signature: '0195a000-0000-7000-8000-000000000082',
  documentType: '0195a000-0000-7000-8000-000000000090',
  upload: '0195a000-0000-7000-8000-000000000091',
  healthRecord: '0195a000-0000-7000-8000-000000000100',
  letter: '0195a000-0000-7000-8000-000000000110',
  webhook: '0195a000-0000-7000-8000-000000000120',
  filePrihlaska: '0195a000-0000-7000-8000-000000000201',
  fileInvoice: '0195a000-0000-7000-8000-000000000202',
  fileConsent: '0195a000-0000-7000-8000-000000000203',
  fileDocument: '0195a000-0000-7000-8000-000000000204',
  fileHealthAttachment: '0195a000-0000-7000-8000-000000000205',
  fileLetterPhoto: '0195a000-0000-7000-8000-000000000206',
} as const;

const SAMPLE_OCCURRED_AT = '2027-03-15T10:30:00.000Z';
const SAMPLE_DOWNLOAD_EXPIRES_AT = '2027-03-15T10:45:00.000Z';

const SAMPLE_ORGANISATION = {
  id: SAMPLE_IDS.organisation,
  name: 'Ukázkový tábor z.s.',
  subdomain: 'ukazkovy-tabor',
};

const SAMPLE_CAMP = {
  id: SAMPLE_IDS.camp,
  name: 'Letní tábor Lesní údolí',
  slug: 'lesni-udoli',
};

const SAMPLE_GUARDIAN = {
  position: 1,
  firstName: 'Jana',
  lastName: 'Ukázková',
  email: 'jana.ukazkova@example.test',
  phone: '+420 600 000 001',
};

const SAMPLE_PARTICIPANT = {
  id: SAMPLE_IDS.participant,
  firstName: 'Jakub',
  lastName: 'Ukázkový',
  birthDate: '2015-07-12',
};

const SAMPLE_ADMIN_URL = `https://app.campie.cz/prihlasky/${SAMPLE_IDS.registration}`;

function sampleFile(meta: WebhookFileMetadata, tokenSlug: string, allowDownloadUrl: boolean): WebhookFile {
  if (!allowDownloadUrl) {
    return meta;
  }

  return {
    ...meta,
    downloadUrl: `https://api.campie.cz/downloads/sample-${tokenSlug}`,
    downloadUrlExpiresAt: SAMPLE_DOWNLOAD_EXPIRES_AT,
  };
}

function sampleActor(eventType: WebhookEventType): { kind: WebhookActorKind; source?: WebhookActorSource } {
  switch (eventType) {
    case 'registration.created':
      return { kind: 'guardian', source: 'public' };
    case 'registration.moved':
    case 'participant.cancelled':
    case 'registration.erased':
    case 'invoice_request.invoiced':
    case 'document.reviewed':
    case 'health_record.reopened':
      return { kind: 'admin' };
    case 'payment.recorded':
      return { kind: 'gateway' };
    case 'invoice_request.created':
    case 'invoice_request.updated':
    case 'consent.signed':
    case 'consent.withdrawn':
    case 'document.uploaded':
    case 'health_record.completed':
    case 'camp_letter.submitted':
      return { kind: 'guardian' };
    case 'webhook.test':
      return { kind: 'admin' };
  }
}

function buildSampleData(
  eventType: WebhookEventType,
  payloadLevel: WebhookPayloadLevel,
  includeDownloadUrls: boolean,
): Record<string, unknown> {
  const nonHealthUrls = includeDownloadUrls && payloadLevel !== 'minimal';
  const healthUrls = includeDownloadUrls && payloadLevel === 'full';

  switch (eventType) {
    case 'registration.created': {
      const minimal = {
        registrationId: SAMPLE_IDS.registration,
        campId: SAMPLE_CAMP.id,
        campName: SAMPLE_CAMP.name,
        turnusId: SAMPLE_IDS.turnus,
        turnusName: '1. turnus 2027',
        turnusStartDate: '2027-07-03',
        turnusEndDate: '2027-07-17',
        participantCount: 1,
        totalAmount: 6500,
        depositTotal: 2000,
        paymentChoice: 'deposit' as const,
        source: 'public' as const,
        submittedAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

      if (payloadLevel === 'minimal') {
        return minimal;
      }

      const prihlaskaFile = sampleFile(
        {
          fileId: SAMPLE_IDS.filePrihlaska,
          fileName: 'prihlaska-27123456.pdf',
          mimeType: 'application/pdf',
          size: 148290,
        },
        'prihlaska',
        nonHealthUrls,
      );

      const standardParticipant = {
        ...SAMPLE_PARTICIPANT,
        status: 'registered' as const,
        answers: {
          tshirtSize: '146-152',
          transport: 'bus_praha',
        },
        prihlaskaFile,
      };

      const standard = {
        ...minimal,
        variableSymbol: '27123456',
        paymentStatus: 'unpaid' as const,
        amountDueNow: 2000,
        guardians: [SAMPLE_GUARDIAN],
        answers: {
          transport: 'bus_praha',
        },
        participants: [standardParticipant],
        priceLines: [
          {
            kind: 'base',
            label: 'Základní cena - 1. turnus 2027',
            amount: 6500,
            participantId: SAMPLE_IDS.participant,
          },
        ],
      };

      if (payloadLevel === 'standard') {
        return standard;
      }

      return {
        ...standard,
        sensitiveAnswers: {},
        participants: [
          {
            ...standardParticipant,
            birthNumber: '150712/0009',
            healthNote: 'Ukázková poznámka - bez alergií',
            sensitiveAnswers: {
              swimmingAbility: 'plavec',
            },
          },
        ],
      };
    }

    case 'registration.moved': {
      const minimal = {
        registrationId: SAMPLE_IDS.registration,
        campId: SAMPLE_CAMP.id,
        campName: SAMPLE_CAMP.name,
        fromTurnusId: SAMPLE_IDS.previousTurnus,
        fromTurnusName: '1. turnus 2027',
        toTurnusId: SAMPLE_IDS.turnus,
        toTurnusName: '2. turnus 2027',
        toTurnusStartDate: '2027-07-18',
        toTurnusEndDate: '2027-08-01',
        participantCount: 1,
        totalAmount: 6500,
        movedAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

      if (payloadLevel === 'minimal') {
        return minimal;
      }

      const standardParticipant = {
        ...SAMPLE_PARTICIPANT,
        status: 'registered' as const,
      };

      const standard = {
        ...minimal,
        variableSymbol: '27123456',
        guardians: [SAMPLE_GUARDIAN],
        answers: {
          transport: 'bus_praha',
        },
        participants: [standardParticipant],
      };

      if (payloadLevel === 'standard') {
        return standard;
      }

      return {
        ...standard,
        sensitiveAnswers: {},
        participants: [
          {
            ...standardParticipant,
            birthNumber: '150712/0009',
            healthNote: 'Ukázková poznámka - bez alergií',
          },
        ],
      };
    }

    case 'participant.cancelled': {
      const minimal = {
        registrationId: SAMPLE_IDS.registration,
        participantId: SAMPLE_IDS.participant,
        campId: SAMPLE_CAMP.id,
        campName: SAMPLE_CAMP.name,
        turnusId: SAMPLE_IDS.turnus,
        turnusName: '1. turnus 2027',
        remainingActiveParticipants: 0,
        cancelledAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

      if (payloadLevel === 'minimal') {
        return minimal;
      }

      const standardParticipant = {
        ...SAMPLE_PARTICIPANT,
        status: 'cancelled' as const,
      };

      const standard = {
        ...minimal,
        variableSymbol: '27123456',
        participant: standardParticipant,
        guardians: [SAMPLE_GUARDIAN],
      };

      if (payloadLevel === 'standard') {
        return standard;
      }

      return {
        ...standard,
        participant: {
          ...standardParticipant,
          birthNumber: '150712/0009',
        },
      };
    }

    case 'registration.erased':
      return {
        registrationId: SAMPLE_IDS.registration,
        campId: SAMPLE_CAMP.id,
        turnusId: SAMPLE_IDS.turnus,
        erasedAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

    case 'payment.recorded': {
      const minimal = {
        paymentId: SAMPLE_IDS.payment,
        registrationId: SAMPLE_IDS.registration,
        campId: SAMPLE_CAMP.id,
        campName: SAMPLE_CAMP.name,
        turnusId: SAMPLE_IDS.turnus,
        turnusName: '1. turnus 2027',
        amount: 2000,
        isCorrecting: false,
        payer: 'guardian' as const,
        source: 'comgate' as const,
        paidAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

      if (payloadLevel === 'minimal') {
        return minimal;
      }

      return {
        ...minimal,
        variableSymbol: '27123456',
        note: 'Platba kartou Comgate',
        paymentStatus: 'deposit_paid' as const,
        totalAmount: 6500,
        paidTotal: 2000,
        amountDueNow: 0,
        guardians: [SAMPLE_GUARDIAN],
      };
    }

    case 'invoice_request.created': {
      const minimal = {
        invoiceRequestId: SAMPLE_IDS.invoiceRequest,
        registrationId: SAMPLE_IDS.registration,
        campId: SAMPLE_CAMP.id,
        campName: SAMPLE_CAMP.name,
        turnusId: SAMPLE_IDS.turnus,
        turnusName: '1. turnus 2027',
        amount: 3000,
        status: 'requested' as const,
        createdAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

      if (payloadLevel === 'minimal') {
        return minimal;
      }

      return {
        ...minimal,
        variableSymbol: '27123456',
        companyName: 'Ukázková firma s.r.o.',
        companyIco: '00000001',
        companyDic: 'CZ00000001',
        companyAddress: 'Ukázková 12, 110 00 Praha 1',
        contactEmail: 'fakturace@example.test',
        note: 'Příspěvek FKSP na letní tábor',
        guardians: [SAMPLE_GUARDIAN],
      };
    }

    case 'invoice_request.updated': {
      const minimal = {
        invoiceRequestId: SAMPLE_IDS.invoiceRequest,
        registrationId: SAMPLE_IDS.registration,
        campId: SAMPLE_CAMP.id,
        campName: SAMPLE_CAMP.name,
        turnusId: SAMPLE_IDS.turnus,
        turnusName: '1. turnus 2027',
        amount: 3500,
        status: 'requested' as const,
        updatedAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

      if (payloadLevel === 'minimal') {
        return minimal;
      }

      return {
        ...minimal,
        variableSymbol: '27123456',
        companyName: 'Ukázková firma s.r.o.',
        companyIco: '00000001',
        companyDic: 'CZ00000001',
        companyAddress: 'Ukázková 12, 110 00 Praha 1',
        contactEmail: 'fakturace@example.test',
        note: 'Upravená částka příspěvku',
        guardians: [SAMPLE_GUARDIAN],
      };
    }

    case 'invoice_request.invoiced': {
      const minimal = {
        invoiceRequestId: SAMPLE_IDS.invoiceRequest,
        registrationId: SAMPLE_IDS.registration,
        campId: SAMPLE_CAMP.id,
        campName: SAMPLE_CAMP.name,
        turnusId: SAMPLE_IDS.turnus,
        turnusName: '1. turnus 2027',
        amount: 3500,
        status: 'invoiced' as const,
        invoiceFileCount: 1,
        invoicedAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

      if (payloadLevel === 'minimal') {
        return minimal;
      }

      return {
        ...minimal,
        variableSymbol: '27123456',
        companyName: 'Ukázková firma s.r.o.',
        companyIco: '00000001',
        companyDic: 'CZ00000001',
        companyAddress: 'Ukázková 12, 110 00 Praha 1',
        contactEmail: 'fakturace@example.test',
        invoiceFiles: [
          sampleFile(
            {
              fileId: SAMPLE_IDS.fileInvoice,
              fileName: 'faktura-2027001.pdf',
              mimeType: 'application/pdf',
              size: 84120,
            },
            'faktura',
            nonHealthUrls,
          ),
        ],
      };
    }

    case 'consent.signed': {
      const minimal = {
        signatureId: SAMPLE_IDS.signature,
        consentId: SAMPLE_IDS.consent,
        consentVersionId: SAMPLE_IDS.consentVersion,
        version: 1,
        registrationId: SAMPLE_IDS.registration,
        participantId: SAMPLE_IDS.participant,
        campId: SAMPLE_CAMP.id,
        campName: SAMPLE_CAMP.name,
        turnusId: SAMPLE_IDS.turnus,
        turnusName: '1. turnus 2027',
        declinedItemCount: 1,
        signedAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

      if (payloadLevel === 'minimal') {
        return minimal;
      }

      return {
        ...minimal,
        variableSymbol: '27123456',
        consentTitle: 'Souhlas s fotografováním a GDPR',
        participant: SAMPLE_PARTICIPANT,
        signerName: 'Jana Ukázková',
        signerPlace: 'Praha',
        signerEmail: SAMPLE_GUARDIAN.email,
        declinedItems: [
          {
            key: 'social_media_photos',
            label: 'Zveřejnění fotografií na sociálních sítích',
          },
        ],
        signedPdf: sampleFile(
          {
            fileId: SAMPLE_IDS.fileConsent,
            fileName: 'souhlas-podpis.pdf',
            mimeType: 'application/pdf',
            size: 112400,
          },
          'souhlas',
          nonHealthUrls,
        ),
      };
    }

    case 'consent.withdrawn': {
      const minimal = {
        signatureId: SAMPLE_IDS.signature,
        consentId: SAMPLE_IDS.consent,
        consentVersionId: SAMPLE_IDS.consentVersion,
        version: 1,
        registrationId: SAMPLE_IDS.registration,
        participantId: SAMPLE_IDS.participant,
        campId: SAMPLE_CAMP.id,
        campName: SAMPLE_CAMP.name,
        turnusId: SAMPLE_IDS.turnus,
        turnusName: '1. turnus 2027',
        withdrawnAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

      if (payloadLevel === 'minimal') {
        return minimal;
      }

      return {
        ...minimal,
        variableSymbol: '27123456',
        consentTitle: 'Souhlas s fotografováním a GDPR',
        participant: SAMPLE_PARTICIPANT,
        withdrawnByEmail: SAMPLE_GUARDIAN.email,
      };
    }

    case 'document.uploaded': {
      const minimal = {
        uploadId: SAMPLE_IDS.upload,
        documentTypeId: SAMPLE_IDS.documentType,
        registrationId: SAMPLE_IDS.registration,
        participantId: SAMPLE_IDS.participant,
        campId: SAMPLE_CAMP.id,
        campName: SAMPLE_CAMP.name,
        turnusId: SAMPLE_IDS.turnus,
        turnusName: '1. turnus 2027',
        isHealth: false,
        status: 'pending' as const,
        uploadedAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

      if (payloadLevel === 'minimal') {
        return minimal;
      }

      return {
        ...minimal,
        variableSymbol: '27123456',
        documentTypeName: 'Kopie kartičky pojištěnce',
        participant: SAMPLE_PARTICIPANT,
        file: sampleFile(
          {
            fileId: SAMPLE_IDS.fileDocument,
            fileName: 'dokument-ukazka.pdf',
            mimeType: 'application/pdf',
            size: 204800,
          },
          'dokument',
          nonHealthUrls,
        ),
      };
    }

    case 'document.reviewed': {
      const minimal = {
        uploadId: SAMPLE_IDS.upload,
        documentTypeId: SAMPLE_IDS.documentType,
        registrationId: SAMPLE_IDS.registration,
        participantId: SAMPLE_IDS.participant,
        campId: SAMPLE_CAMP.id,
        campName: SAMPLE_CAMP.name,
        turnusId: SAMPLE_IDS.turnus,
        turnusName: '1. turnus 2027',
        isHealth: false,
        status: 'approved' as const,
        reviewedAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

      if (payloadLevel === 'minimal') {
        return minimal;
      }

      return {
        ...minimal,
        variableSymbol: '27123456',
        documentTypeName: 'Kopie kartičky pojištěnce',
        participant: SAMPLE_PARTICIPANT,
        reviewNote: 'V pořádku, schváleno',
        file: sampleFile(
          {
            fileId: SAMPLE_IDS.fileDocument,
            fileName: 'dokument-ukazka.pdf',
            mimeType: 'application/pdf',
            size: 204800,
          },
          'dokument',
          nonHealthUrls,
        ),
      };
    }

    case 'health_record.completed': {
      const minimal = {
        healthRecordId: SAMPLE_IDS.healthRecord,
        registrationId: SAMPLE_IDS.registration,
        participantId: SAMPLE_IDS.participant,
        campId: SAMPLE_CAMP.id,
        campName: SAMPLE_CAMP.name,
        turnusId: SAMPLE_IDS.turnus,
        turnusName: '1. turnus 2027',
        status: 'filled' as const,
        source: 'digital' as const,
        medicationCount: 1,
        attachmentCount: 1,
        completedAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

      if (payloadLevel === 'minimal') {
        return minimal;
      }

      const attachmentMeta: WebhookFileMetadata = {
        fileId: SAMPLE_IDS.fileHealthAttachment,
        fileName: 'zdravotni-priloha-ukazka.pdf',
        mimeType: 'application/pdf',
        size: 132000,
      };

      const standard = {
        ...minimal,
        variableSymbol: '27123456',
        participant: SAMPLE_PARTICIPANT,
        attachments: [attachmentMeta],
      };

      if (payloadLevel === 'standard') {
        return standard;
      }

      return {
        ...standard,
        answers: {
          allergies: 'Ukázkový údaj - pyl',
          dietRestrictions: 'Bez omezení',
        },
        medications: [
          {
            name: 'Ukázkový lék 10 mg',
            dosage: '1 tableta ráno po snídani',
            purpose: 'Pouze při potížích',
            selfAdminister: false,
          },
        ],
        attachments: [sampleFile(attachmentMeta, 'zdravotni-priloha', healthUrls)],
      };
    }

    case 'health_record.reopened': {
      const minimal = {
        healthRecordId: SAMPLE_IDS.healthRecord,
        registrationId: SAMPLE_IDS.registration,
        participantId: SAMPLE_IDS.participant,
        campId: SAMPLE_CAMP.id,
        campName: SAMPLE_CAMP.name,
        turnusId: SAMPLE_IDS.turnus,
        turnusName: '1. turnus 2027',
        status: 'in_progress' as const,
        reopenedAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

      if (payloadLevel === 'minimal') {
        return minimal;
      }

      const standard = {
        ...minimal,
        variableSymbol: '27123456',
        participant: SAMPLE_PARTICIPANT,
      };

      if (payloadLevel === 'standard') {
        return standard;
      }

      return {
        ...standard,
        answers: {
          allergies: 'Ukázkový údaj - pyl',
        },
        medications: [
          {
            name: 'Ukázkový lék 10 mg',
            dosage: '1 tableta ráno po snídani',
            purpose: null,
            selfAdminister: false,
          },
        ],
      };
    }

    case 'camp_letter.submitted': {
      const minimal = {
        letterId: SAMPLE_IDS.letter,
        registrationId: SAMPLE_IDS.registration,
        participantId: SAMPLE_IDS.participant,
        campId: SAMPLE_CAMP.id,
        campName: SAMPLE_CAMP.name,
        turnusId: SAMPLE_IDS.turnus,
        turnusName: '1. turnus 2027',
        targetDeliveryDate: '2027-07-06',
        writerKind: 'guardian' as const,
        hasPhoto: true,
        submittedAt: SAMPLE_OCCURRED_AT,
        adminUrl: SAMPLE_ADMIN_URL,
      };

      if (payloadLevel === 'minimal') {
        return minimal;
      }

      const photoMeta: WebhookFileMetadata = {
        fileId: SAMPLE_IDS.fileLetterPhoto,
        fileName: 'pohlednice-ukazka.jpg',
        mimeType: 'image/jpeg',
        size: 312400,
      };

      const standard = {
        ...minimal,
        variableSymbol: '27123456',
        participant: SAMPLE_PARTICIPANT,
        photo: photoMeta,
      };

      if (payloadLevel === 'standard') {
        return standard;
      }

      return {
        ...standard,
        recipientTitle: 'Pro Kubu do oddílu',
        body: 'Ahoj Kubo, posíláme ukázkový pozdrav z domova a přejeme krásné počasí na táboře.',
        senderDisplayName: 'Máma a táta',
        photo: sampleFile(photoMeta, 'taborova-posta', healthUrls),
      };
    }

    case 'webhook.test':
      return {
        webhookId: SAMPLE_IDS.webhook,
        webhookName: 'Ukázkový webhook',
        message: 'Testovací doručení z Campie',
        sentAt: SAMPLE_OCCURRED_AT,
      };
  }
}

/**
 * Build a deterministic, Zod-validated v1 Webhook sample payload for preview, OpenAPI docs,
 * and interactive test pings. Uses obviously fake Czech camp data only.
 * @param eventType v1 Webhook event type
 * @param payloadLevel payload sensitivity level
 * @param includeDownloadUrls whether optional 15-minute signed download URLs are enabled
 */
export function buildWebhookSamplePayload<TEvent extends WebhookEventType, TLevel extends WebhookPayloadLevel>(
  eventType: TEvent,
  payloadLevel: TLevel,
  includeDownloadUrls: boolean,
): WebhookEnvelope<TEvent, TLevel> {
  const schema = getWebhookEnvelopeSchema(eventType, payloadLevel);
  const candidate = {
    apiVersion: WEBHOOK_API_VERSION,
    eventId: SAMPLE_IDS.event,
    eventType,
    occurredAt: SAMPLE_OCCURRED_AT,
    payloadLevel,
    organisation: SAMPLE_ORGANISATION,
    camp: eventType === 'webhook.test' ? null : SAMPLE_CAMP,
    actor: sampleActor(eventType),
    data: buildSampleData(eventType, payloadLevel, includeDownloadUrls),
  };

  return schema.parse(candidate) as WebhookEnvelope<TEvent, TLevel>;
}
