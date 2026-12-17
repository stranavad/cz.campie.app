import { Injectable } from '@nestjs/common';

import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { ConsentSignatureRepository } from '../../../../repositories/consents/consent-signature/consent-signature.repository.ts';
import { ConsentRepository } from '../../../../repositories/consents/consent/consent.repository.ts';
import { DocumentTypeRepository } from '../../../../repositories/documents/document-type/document-type.repository.ts';
import { DocumentUploadRepository } from '../../../../repositories/documents/document-upload/document-upload.repository.ts';
import type { OrganisationEntity } from '../../../../repositories/organisations/organisation/organisation.entity.ts';
import type { WebhookDeliveryEntity } from '../../../../repositories/organisations/webhook-delivery/webhook-delivery.entity.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import type { AssembledWebhookPayload } from '../services/webhook-payload-assembler.service.ts';
import { WebhookAssemblerContext } from './webhook-assembler.context.ts';

@Injectable()
export class ConsentDocumentWebhookAssemblers {
  constructor(
    private readonly consentSignatures: ConsentSignatureRepository,
    private readonly consents: ConsentRepository,
    private readonly documentUploads: DocumentUploadRepository,
    private readonly documentTypes: DocumentTypeRepository,
    private readonly registrations: RegistrationRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly context: WebhookAssemblerContext,
  ) {}

  /**
   * Assemble fresh-from-DB `consent.signed` payload, attaching signed PDF metadata/URL only when generated.
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   */
  public async consentSigned(
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    const signature = await this.consentSignatures.getById(delivery.targetId);

    if (signature === null) {
      return { status: 'erased' };
    }

    const participant = await this.registrations.getParticipant(signature.participantId);

    if (participant === null) {
      return { status: 'erased' };
    }

    const registration = await this.registrations.getById(participant.registrationId);

    if (registration === null || registration.erasedAt !== null) {
      return { status: 'erased' };
    }

    const turnus = await this.turnusy.getById(registration.turnusId);
    const camp = turnus === null ? null : await this.camps.getById(turnus.campId);
    const version = (await this.consents.listVersionsOf([signature.consentId])).find(
      ({ id }) => id === signature.consentVersionId,
    );

    if (turnus === null || camp === null || version === undefined) {
      return { status: 'erased' };
    }

    const declinedItems = version.items
      .filter(({ id, kind }) => kind === 'yes_no' && signature.answers[id] === false)
      .map(({ id, text }) => ({ key: id, label: text }));
    const minimal = {
      signatureId: signature.id,
      consentId: signature.consentId,
      consentVersionId: signature.consentVersionId,
      version: version.version,
      registrationId: registration.id,
      participantId: participant.id,
      campId: camp.id,
      campName: camp.name,
      turnusId: turnus.id,
      turnusName: turnus.name,
      declinedItemCount: declinedItems.length,
      signedAt: signature.signedAt.toISOString(),
      adminUrl: this.context.adminUrl(`/prihlasky/${registration.id}`),
    };

    if (delivery.payloadLevel === 'minimal') {
      return this.context.finish(delivery, organisation, camp, minimal);
    }

    const signedPdf =
      signature.fileId === null
        ? null
        : ((
            await this.context.resolveFiles([signature.fileId], {
              payloadLevel: delivery.payloadLevel,
              includeDownloadUrls: delivery.includedDownloadUrls,
              sensitive: false,
            })
          ).get(signature.fileId) ?? null);

    return this.context.finish(delivery, organisation, camp, {
      ...minimal,
      variableSymbol: registration.variableSymbol,
      consentTitle: version.title,
      participant: this.context.formatParticipantSummary(participant),
      signerName: signature.signerName,
      signerPlace: signature.signerPlace,
      signerEmail: signature.signerEmail,
      declinedItems,
      signedPdf,
    });
  }

  /**
   * Assemble fresh-from-DB `consent.withdrawn` payload.
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   */
  public async consentWithdrawn(
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    const signature = await this.consentSignatures.getById(delivery.targetId);

    if (signature === null) {
      return { status: 'erased' };
    }

    const withdrawal = await this.consentSignatures.getWithdrawalBySignatureId(signature.id);

    if (withdrawal === null) {
      return { status: 'erased' };
    }

    const participant = await this.registrations.getParticipant(signature.participantId);

    if (participant === null) {
      return { status: 'erased' };
    }

    const registration = await this.registrations.getById(participant.registrationId);

    if (registration === null || registration.erasedAt !== null) {
      return { status: 'erased' };
    }

    const turnus = await this.turnusy.getById(registration.turnusId);
    const camp = turnus === null ? null : await this.camps.getById(turnus.campId);
    const version = (await this.consents.listVersionsOf([signature.consentId])).find(
      ({ id }) => id === signature.consentVersionId,
    );

    if (turnus === null || camp === null || version === undefined) {
      return { status: 'erased' };
    }

    const minimal = {
      signatureId: signature.id,
      consentId: signature.consentId,
      consentVersionId: signature.consentVersionId,
      version: version.version,
      registrationId: registration.id,
      participantId: participant.id,
      campId: camp.id,
      campName: camp.name,
      turnusId: turnus.id,
      turnusName: turnus.name,
      withdrawnAt: withdrawal.withdrawnAt.toISOString(),
      adminUrl: this.context.adminUrl(`/prihlasky/${registration.id}`),
    };

    if (delivery.payloadLevel === 'minimal') {
      return this.context.finish(delivery, organisation, camp, minimal);
    }

    return this.context.finish(delivery, organisation, camp, {
      ...minimal,
      variableSymbol: registration.variableSymbol,
      consentTitle: version.title,
      participant: this.context.formatParticipantSummary(participant),
      withdrawnByEmail: withdrawal.withdrawnByEmail,
    });
  }

  /**
   * Assemble fresh-from-DB `document.uploaded` payload. Health-flagged documents (`documentType.health === true`)
   * NEVER receive download URLs on `standard` (only on `full` with `includeDownloadUrls: true`).
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   */
  public async documentUploaded(
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    const upload = await this.documentUploads.getById(delivery.targetId);

    if (upload === null || upload.fileId === null) {
      return { status: 'erased' };
    }

    const participant = await this.registrations.getParticipant(upload.participantId);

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

    const documentType = await this.documentTypes.getByIdOrThrow(upload.documentTypeId);
    const minimal = {
      uploadId: upload.id,
      documentTypeId: documentType.id,
      registrationId: registration.id,
      participantId: participant.id,
      campId: camp.id,
      campName: camp.name,
      turnusId: turnus.id,
      turnusName: turnus.name,
      isHealth: documentType.health,
      status: upload.status,
      uploadedAt: upload.uploadedAt.toISOString(),
      adminUrl: this.context.adminUrl(`/prihlasky/${registration.id}`),
    };

    if (delivery.payloadLevel === 'minimal') {
      return this.context.finish(delivery, organisation, camp, minimal);
    }

    const file = (
      await this.context.resolveFiles([upload.fileId], {
        payloadLevel: delivery.payloadLevel,
        includeDownloadUrls: delivery.includedDownloadUrls,
        sensitive: documentType.health,
      })
    ).get(upload.fileId);

    if (file === undefined) {
      return { status: 'erased' };
    }

    return this.context.finish(delivery, organisation, camp, {
      ...minimal,
      variableSymbol: registration.variableSymbol,
      documentTypeName: documentType.name,
      participant: this.context.formatParticipantSummary(participant),
      file,
    });
  }

  /**
   * Assemble fresh-from-DB `document.reviewed` payload (Approved or Returned). Health-flagged documents NEVER
   * receive download URLs on `standard` (only on `full` with `includeDownloadUrls: true`).
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   */
  public async documentReviewed(
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    const upload = await this.documentUploads.getById(delivery.targetId);

    if (upload === null || (upload.status !== 'approved' && upload.status !== 'returned')) {
      return { status: 'erased' };
    }

    const participant = await this.registrations.getParticipant(upload.participantId);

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

    const documentType = await this.documentTypes.getByIdOrThrow(upload.documentTypeId);
    const minimal = {
      uploadId: upload.id,
      documentTypeId: documentType.id,
      registrationId: registration.id,
      participantId: participant.id,
      campId: camp.id,
      campName: camp.name,
      turnusId: turnus.id,
      turnusName: turnus.name,
      isHealth: documentType.health,
      status: upload.status,
      reviewedAt: delivery.createdAt.toISOString(),
      adminUrl: this.context.adminUrl(`/prihlasky/${registration.id}`),
    };

    if (delivery.payloadLevel === 'minimal') {
      return this.context.finish(delivery, organisation, camp, minimal);
    }

    const file =
      upload.fileId === null
        ? null
        : ((
            await this.context.resolveFiles([upload.fileId], {
              payloadLevel: delivery.payloadLevel,
              includeDownloadUrls: delivery.includedDownloadUrls,
              sensitive: documentType.health,
            })
          ).get(upload.fileId) ?? null);

    return this.context.finish(delivery, organisation, camp, {
      ...minimal,
      variableSymbol: registration.variableSymbol,
      documentTypeName: documentType.name,
      participant: this.context.formatParticipantSummary(participant),
      reviewNote: upload.note,
      file,
    });
  }
}
