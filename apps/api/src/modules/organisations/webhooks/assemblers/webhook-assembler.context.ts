import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';

import { REGISTRATION_FIELD_CATALOGUE } from '@repo/schema/camps';
import type { FileLink } from '@repo/schema/files';
import { answerValueSchema, sensitiveKeys, type Answers, type SensitiveKeys } from '@repo/schema/form-engine';
import { balanceOf, type Balance } from '@repo/schema/pricing';
import { pragueDateOf } from '@repo/schema/shared';
import {
  getWebhookEnvelopeSchema,
  WEBHOOK_API_VERSION,
  type WebhookActor,
  type WebhookCampSummary,
  type WebhookEnvelope,
  type WebhookFile,
  type WebhookFileMetadata,
  type WebhookGuardianSummary,
  type WebhookParticipantSummary,
  type WebhookPayloadLevel,
} from '@repo/schema/webhooks';

import type { Env } from '../../../../core/config/env.schema.ts';
import type { OrganisationCipher } from '../../../../core/encryption/cipher.ts';
import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import { FileService } from '../../../../core/files/file.service.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import type { CampEntity } from '../../../../repositories/camps/camp/camp.entity.ts';
import { RegistrationFormRepository } from '../../../../repositories/camps/registration-form/registration-form.repository.ts';
import type { OrganisationEntity } from '../../../../repositories/organisations/organisation/organisation.entity.ts';
import type { WebhookDeliveryEntity } from '../../../../repositories/organisations/webhook-delivery/webhook-delivery.entity.ts';
import { InvoiceRequestRepository } from '../../../../repositories/registrations/invoice-request/invoice-request.repository.ts';
import type { ParticipantEntity } from '../../../../repositories/registrations/participant/participant.entity.ts';
import { PaymentRepository } from '../../../../repositories/registrations/payment/payment.repository.ts';
import { PriceAdjustmentRepository } from '../../../../repositories/registrations/price-adjustment/price-adjustment.repository.ts';
import type { RegistrationEntity } from '../../../../repositories/registrations/registration/registration.entity.ts';
import {
  RegistrationRepository,
  type GuardianFields,
  type StoredAnswers,
} from '../../../../repositories/registrations/registration/registration.repository.ts';
import type { AssembledWebhookPayload } from '../services/webhook-payload-assembler.service.ts';

// 15-minute expiry for freshly minted Webhook download links.
export const WEBHOOK_DOWNLOAD_LINK_LIFETIME_MS = 15 * 60 * 1000;

const sealedAnswersSchema = z.record(z.string(), answerValueSchema);

export interface FileResolutionOptions {
  readonly payloadLevel: WebhookPayloadLevel;
  readonly includeDownloadUrls: boolean;
  // True for health-flagged Documents, Health record attachments, and Camp letter photos.
  readonly sensitive: boolean;
}

// Shared assembly helpers for all 15 operational Webhook assemblers: strict Zod envelope validation,
// admin deep links, 15-minute signed download URLs with health/privacy gating, and balance derivation.
@Injectable()
export class WebhookAssemblerContext {
  private readonly scheme: string;
  private readonly domain: string;

  constructor(
    private readonly registrations: RegistrationRepository,
    private readonly payments: PaymentRepository,
    private readonly adjustments: PriceAdjustmentRepository,
    private readonly invoiceRequests: InvoiceRequestRepository,
    private readonly registrationForms: RegistrationFormRepository,
    private readonly files: FileService,
    private readonly encryption: EncryptionService,
    private readonly clock: Clock,
    config: ConfigService<Env, true>,
  ) {
    this.scheme = config.get('PLATFORM_SCHEME', { infer: true });
    this.domain = config.get('PLATFORM_DOMAIN', { infer: true });
  }

  /**
   * Build a direct Campie admin deep-link on the configured main host (browser paths omit the internal
   * `/platform` host-rewrite prefix).
   * @param path absolute browser path starting with `/` (e.g. `/prihlasky/<id>`)
   */
  public adminUrl(path: string): string {
    return `${this.scheme}://app.${this.domain}${path}`;
  }

  /**
   * Validate an assembled event payload against its exact strict Zod schema for `(eventType, payloadLevel)`
   * and serialize it to JSON. Throws if any required field is missing or any privacy invariant is violated.
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   * @param camp parent Camp, or null
   * @param data event-specific payload object
   */
  public finish(
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
    camp: CampEntity | null,
    data: unknown,
  ): AssembledWebhookPayload {
    const actor: WebhookActor =
      delivery.actorSource === null
        ? { kind: delivery.actorKind }
        : { kind: delivery.actorKind, source: delivery.actorSource };
    const campSummary: WebhookCampSummary | null =
      camp === null ? null : { id: camp.id, name: camp.name, slug: camp.slug };
    const schema = getWebhookEnvelopeSchema(delivery.eventType, delivery.payloadLevel);
    const envelope: WebhookEnvelope = schema.parse({
      apiVersion: WEBHOOK_API_VERSION,
      eventId: delivery.eventId,
      eventType: delivery.eventType,
      occurredAt: delivery.createdAt.toISOString(),
      payloadLevel: delivery.payloadLevel,
      organisation: {
        id: organisation.id,
        name: organisation.displayName,
        subdomain: organisation.subdomain,
      },
      camp: campSummary,
      actor,
      data,
    });

    return { status: 'ready', envelope, rawBody: JSON.stringify(envelope) };
  }

  /**
   * Load the Organisation cipher strictly when assembling `full` payloads.
   */
  public cipherForFull(): Promise<OrganisationCipher> {
    return this.encryption.cipher();
  }

  /**
   * Shape ordered Registration guardians into Webhook guardian summaries.
   * @param guardians ordered legal guardians
   */
  public formatGuardians(guardians: readonly GuardianFields[]): WebhookGuardianSummary[] {
    return guardians.map((guardian, index) => ({
      position: index + 1,
      firstName: guardian.firstName,
      lastName: guardian.lastName,
      email: guardian.email,
      phone: guardian.phone,
    }));
  }

  /**
   * Shape a non-erased Participant into its standard Webhook summary.
   * @param participant Participant entity
   */
  public formatParticipantSummary(participant: ParticipantEntity): WebhookParticipantSummary {
    return {
      id: participant.id,
      firstName: participant.firstName,
      lastName: participant.lastName,
      birthDate: participant.birthDate ?? '1970-01-01',
    };
  }

  /**
   * Compute a Registration's current balance (Prague date) from its frozen price lines, adjustments, payments,
   * and optional Invoice request.
   * @param registration Registration entity
   */
  public async balanceOfRegistration(registration: RegistrationEntity): Promise<{
    readonly balance: Balance;
    readonly paymentStatus: 'unpaid' | 'partly_paid' | 'deposit_paid' | 'paid' | 'overdue' | 'overpaid';
  }> {
    const lines = await this.registrations.listPriceLines(registration.id);
    const payments = await this.payments.listByRegistration(registration.id);
    const adjustments = await this.adjustments.listByRegistration(registration.id);
    const invoiceRequest = await this.invoiceRequests.getByRegistration(registration.id);
    const balance = balanceOf(
      {
        lines,
        adjustments,
        payments,
        invoiced: invoiceRequest?.amount ?? null,
        depositTotal: registration.depositTotal,
        depositDueDate: registration.depositDueDate,
        balanceDueDate: registration.balanceDueDate,
      },
      pragueDateOf(this.clock.now()),
    );
    const paymentStatus =
      balance.overdue && balance.status !== 'paid' && balance.status !== 'overpaid' ? 'overdue' : balance.status;

    return { balance, paymentStatus };
  }

  /**
   * Load the sensitive-key map for a Registration's form version (and Camp's published versions) so non-sensitive
   * answers can be separated cleanly from encrypted/health answers.
   * @param registration Registration entity
   * @param campId Camp id
   */
  public async sensitiveKeysOf(registration: RegistrationEntity, campId: string): Promise<SensitiveKeys> {
    const version = await this.registrationForms.getVersionByIdOrThrow(registration.formVersionId);
    const published = await this.registrationForms.listPublished(campId);
    const definitions = [version.definition, ...published.map(({ definition }) => definition)];

    return sensitiveKeys(definitions, REGISTRATION_FIELD_CATALOGUE);
  }

  /**
   * Return strictly non-sensitive plaintext answers for `standard` payloads (filtering out any sensitive key).
   * @param stored stored answers columns
   * @param sensitive sensitive-key map from form definitions
   */
  public nonSensitiveAnswers(stored: StoredAnswers, sensitive: SensitiveKeys): Record<string, unknown> {
    const out: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(stored.answers)) {
      if (!sensitive.has(key)) {
        out[key] = value;
      }
    }

    return out;
  }

  /**
   * Decrypt all sealed sensitive answers on a Registration for `full` payloads only.
   * @param cipher preloaded Organisation cipher
   * @param stored stored answers columns
   */
  public decryptSensitiveRegistrationAnswers(
    cipher: OrganisationCipher,
    stored: StoredAnswers,
  ): Record<string, unknown> {
    if (stored.encryptedAnswers === null) {
      return {};
    }

    return sealedAnswersSchema.parse(JSON.parse(cipher.decrypt(stored.encryptedAnswers)) as unknown);
  }

  /**
   * Decrypt sealed sensitive answers for `full` payloads only, extracting `birthNumber`, `healthNote`, and any
   * remaining sensitive/health custom answers.
   * @param cipher preloaded Organisation cipher
   * @param stored stored answers columns
   */
  public decryptSensitiveParticipantAnswers(
    cipher: OrganisationCipher,
    stored: StoredAnswers,
  ): {
    readonly birthNumber: string | null;
    readonly healthNote: string | null;
    readonly sensitiveAnswers: Record<string, unknown>;
  } {
    if (stored.encryptedAnswers === null) {
      return { birthNumber: null, healthNote: null, sensitiveAnswers: {} };
    }

    const opened: Answers = sealedAnswersSchema.parse(JSON.parse(cipher.decrypt(stored.encryptedAnswers)) as unknown);
    const rawBirthNumber = opened.birthNumber;
    const rawHealthNote = opened.healthNote;
    const birthNumber =
      typeof rawBirthNumber === 'string' && rawBirthNumber.trim() !== '' ? rawBirthNumber.trim() : null;
    const healthNote = typeof rawHealthNote === 'string' && rawHealthNote.trim() !== '' ? rawHealthNote.trim() : null;
    const sensitiveAnswers: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(opened)) {
      if (key !== 'birthNumber' && key !== 'healthNote') {
        sensitiveAnswers[key] = value;
      }
    }

    return { birthNumber, healthNote, sensitiveAnswers };
  }

  /**
   * Resolve file descriptors for a batch of file IDs, minting 15-minute signed download URLs on
   * `<SCHEME>://api.<PLATFORM_DOMAIN>/downloads/{token}` ONLY when permitted by `payloadLevel`,
   * `includeDownloadUrls`, and file sensitivity.
   * @param fileIds file IDs to describe
   * @param options payload level, includeDownloadUrls toggle, and whether the files are health/sensitive
   */
  public async resolveFiles(
    fileIds: readonly string[],
    options: FileResolutionOptions,
  ): Promise<Map<string, WebhookFile>> {
    const unique = [...new Set(fileIds)];

    if (unique.length === 0) {
      return new Map();
    }

    const described = await this.files.describe(unique);
    const allowUrl =
      options.includeDownloadUrls &&
      options.payloadLevel !== 'minimal' &&
      (!options.sensitive || options.payloadLevel === 'full');
    const links = allowUrl
      ? await this.files.links(unique, WEBHOOK_DOWNLOAD_LINK_LIFETIME_MS)
      : new Map<string, FileLink>();
    const apiOrigin = `${this.scheme}://api.${this.domain}`;
    const result = new Map<string, WebhookFile>();

    for (const fileId of unique) {
      const info = described.get(fileId);

      if (info === undefined) {
        continue;
      }

      const base: WebhookFileMetadata = {
        fileId,
        fileName: info.name,
        mimeType: info.contentType,
        size: info.size,
      };
      const link = links.get(fileId);

      if (allowUrl && link !== undefined) {
        const path = link.url.startsWith('/api/') ? link.url.slice('/api'.length) : link.url;

        result.set(fileId, {
          ...base,
          downloadUrl: `${apiOrigin}${path}`,
          downloadUrlExpiresAt: link.expiresAt,
        });
      } else {
        result.set(fileId, base);
      }
    }

    return result;
  }

  /**
   * Resolve strictly metadata-only file descriptors (never minting URLs), e.g. for Health record attachments
   * and Camp letter photos on `standard` payloads.
   * @param fileIds file IDs to describe
   */
  public async resolveFileMetadataOnly(fileIds: readonly string[]): Promise<Map<string, WebhookFileMetadata>> {
    const unique = [...new Set(fileIds)];

    if (unique.length === 0) {
      return new Map();
    }

    const described = await this.files.describe(unique);
    const result = new Map<string, WebhookFileMetadata>();

    for (const fileId of unique) {
      const info = described.get(fileId);

      if (info !== undefined) {
        result.set(fileId, {
          fileId,
          fileName: info.name,
          mimeType: info.contentType,
          size: info.size,
        });
      }
    }

    return result;
  }
}
