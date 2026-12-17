import { Injectable } from '@nestjs/common';

import { CampLetterRepository } from '../../../../repositories/camp-letters/camp-letter/camp-letter.repository.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { openHealthPayload } from '../../../../repositories/health/health-record/health-record-payload.helper.ts';
import { HealthRecordRepository } from '../../../../repositories/health/health-record/health-record.repository.ts';
import type { OrganisationEntity } from '../../../../repositories/organisations/organisation/organisation.entity.ts';
import type { WebhookDeliveryEntity } from '../../../../repositories/organisations/webhook-delivery/webhook-delivery.entity.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { openCampLetterPayload } from '../../../camp-letters/camp-letter-crypto.ts';
import type { AssembledWebhookPayload } from '../services/webhook-payload-assembler.service.ts';
import { WebhookAssemblerContext } from './webhook-assembler.context.ts';

@Injectable()
export class HealthLetterWebhookAssemblers {
  constructor(
    private readonly healthRecords: HealthRecordRepository,
    private readonly campLetters: CampLetterRepository,
    private readonly registrations: RegistrationRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly context: WebhookAssemblerContext,
  ) {}

  /**
   * Assemble fresh-from-DB `health_record.completed` payload. Health answers, medications, and attachment
   * download URLs are strictly omitted on `minimal` and `standard` (which never load the Organisation cipher
   * to decrypt the clinical payload) and emitted only on `full`.
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   */
  public async healthRecordCompleted(
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    const record = await this.healthRecords.getById(delivery.targetId);

    if (record === null) {
      return { status: 'erased' };
    }

    const participant = await this.registrations.getParticipant(record.participantId);

    if (participant === null) {
      return { status: 'erased' };
    }

    const registration = await this.registrations.getById(participant.registrationId);

    if (registration === null || registration.erasedAt !== null) {
      return { status: 'erased' };
    }

    const turnus = await this.turnusy.getById(registration.turnusId);
    const camp = turnus === null ? null : await this.camps.getById(turnus.campId);

    if (turnus === null || camp === null) {
      return { status: 'erased' };
    }

    const attachments = await this.healthRecords.listAttachments(record.id);
    const baseMinimal = {
      healthRecordId: record.id,
      registrationId: registration.id,
      participantId: participant.id,
      campId: camp.id,
      campName: camp.name,
      turnusId: turnus.id,
      turnusName: turnus.name,
      status: 'filled' as const,
      source: record.source,
      attachmentCount: attachments.length,
      completedAt: (record.completedAt ?? delivery.createdAt).toISOString(),
      adminUrl: this.context.adminUrl(`/zdravotnik?turnus=${turnus.id}&participant=${participant.id}`),
    };

    if (delivery.payloadLevel === 'minimal') {
      return this.context.finish(delivery, organisation, camp, {
        ...baseMinimal,
        medicationCount: delivery.eventMetadata?.medicationCount ?? 0,
      });
    }

    const fileIds = attachments.map(({ fileId }) => fileId);

    if (delivery.payloadLevel === 'standard') {
      // Standard deliberately excludes answers, medications, and attachment download URLs without decrypting clinical data.
      const meta = await this.context.resolveFileMetadataOnly(fileIds);
      const attachmentList = fileIds.flatMap((fileId) => {
        const entry = meta.get(fileId);

        return entry === undefined ? [] : [entry];
      });

      return this.context.finish(delivery, organisation, camp, {
        ...baseMinimal,
        medicationCount: delivery.eventMetadata?.medicationCount ?? 0,
        variableSymbol: registration.variableSymbol,
        participant: this.context.formatParticipantSummary(participant),
        attachments: attachmentList,
      });
    }

    const cipher = await this.context.cipherForFull();
    const decrypted = openHealthPayload(cipher, record);
    const resolved = await this.context.resolveFiles(fileIds, {
      payloadLevel: 'full',
      includeDownloadUrls: delivery.includedDownloadUrls,
      sensitive: true,
    });
    const attachmentList = fileIds.flatMap((fileId) => {
      const entry = resolved.get(fileId);

      return entry === undefined ? [] : [entry];
    });

    return this.context.finish(delivery, organisation, camp, {
      ...baseMinimal,
      medicationCount: decrypted.medications.length,
      variableSymbol: registration.variableSymbol,
      participant: this.context.formatParticipantSummary(participant),
      answers: decrypted.answers,
      medications: decrypted.medications,
      attachments: attachmentList,
    });
  }

  /**
   * Assemble fresh-from-DB `health_record.reopened` payload. Health answers and medications are emitted only
   * on `full`.
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   */
  public async healthRecordReopened(
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    const record = await this.healthRecords.getById(delivery.targetId);

    if (record === null) {
      return { status: 'erased' };
    }

    const participant = await this.registrations.getParticipant(record.participantId);

    if (participant === null) {
      return { status: 'erased' };
    }

    const registration = await this.registrations.getById(participant.registrationId);

    if (registration === null || registration.erasedAt !== null) {
      return { status: 'erased' };
    }

    const turnus = await this.turnusy.getById(registration.turnusId);
    const camp = turnus === null ? null : await this.camps.getById(turnus.campId);

    if (turnus === null || camp === null) {
      return { status: 'erased' };
    }

    const minimal = {
      healthRecordId: record.id,
      registrationId: registration.id,
      participantId: participant.id,
      campId: camp.id,
      campName: camp.name,
      turnusId: turnus.id,
      turnusName: turnus.name,
      status: 'in_progress' as const,
      reopenedAt: delivery.createdAt.toISOString(),
      adminUrl: this.context.adminUrl(`/zdravotnik?turnus=${turnus.id}&participant=${participant.id}`),
    };

    if (delivery.payloadLevel === 'minimal') {
      return this.context.finish(delivery, organisation, camp, minimal);
    }

    const standard = {
      ...minimal,
      variableSymbol: registration.variableSymbol,
      participant: this.context.formatParticipantSummary(participant),
    };

    if (delivery.payloadLevel === 'standard') {
      return this.context.finish(delivery, organisation, camp, standard);
    }

    const cipher = await this.context.cipherForFull();
    const decrypted = openHealthPayload(cipher, record);

    return this.context.finish(delivery, organisation, camp, {
      ...standard,
      answers: decrypted.answers,
      medications: decrypted.medications,
    });
  }

  /**
   * Assemble fresh-from-DB `camp_letter.submitted` payload. Encrypted letter content and photo download URL
   * are strictly omitted on `minimal` and `standard` and emitted only on `full`.
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   */
  public async campLetterSubmitted(
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    const letter = await this.campLetters.getById(delivery.targetId);

    if (letter === null) {
      return { status: 'erased' };
    }

    const participant = await this.registrations.getParticipant(letter.participantId);

    if (participant === null) {
      return { status: 'erased' };
    }

    const registration = await this.registrations.getById(participant.registrationId);

    if (registration === null || registration.erasedAt !== null) {
      return { status: 'erased' };
    }

    const turnus = await this.turnusy.getById(registration.turnusId);
    const camp = turnus === null ? null : await this.camps.getById(turnus.campId);

    if (turnus === null || camp === null) {
      return { status: 'erased' };
    }

    const minimal = {
      letterId: letter.id,
      registrationId: registration.id,
      participantId: participant.id,
      campId: camp.id,
      campName: camp.name,
      turnusId: turnus.id,
      turnusName: turnus.name,
      targetDeliveryDate: letter.targetDeliveryDate,
      writerKind: letter.writerKind,
      hasPhoto: letter.photoFileId !== null,
      submittedAt: letter.createdAt.toISOString(),
      adminUrl: this.context.adminUrl('/posta'),
    };

    if (delivery.payloadLevel === 'minimal') {
      return this.context.finish(delivery, organisation, camp, minimal);
    }

    if (delivery.payloadLevel === 'standard') {
      // Standard deliberately excludes letter content and back-side photo download URL.
      const photo =
        letter.photoFileId === null
          ? null
          : ((await this.context.resolveFileMetadataOnly([letter.photoFileId])).get(letter.photoFileId) ?? null);

      return this.context.finish(delivery, organisation, camp, {
        ...minimal,
        variableSymbol: registration.variableSymbol,
        participant: this.context.formatParticipantSummary(participant),
        photo,
      });
    }

    const cipher = await this.context.cipherForFull();
    const decrypted = openCampLetterPayload(cipher, letter.encryptedPayload);
    const photo =
      letter.photoFileId === null
        ? null
        : ((
            await this.context.resolveFiles([letter.photoFileId], {
              payloadLevel: 'full',
              includeDownloadUrls: delivery.includedDownloadUrls,
              sensitive: true,
            })
          ).get(letter.photoFileId) ?? null);

    return this.context.finish(delivery, organisation, camp, {
      ...minimal,
      variableSymbol: registration.variableSymbol,
      participant: this.context.formatParticipantSummary(participant),
      recipientTitle: decrypted.recipientTitle,
      body: decrypted.body,
      senderDisplayName: decrypted.senderName,
      photo,
    });
  }
}
