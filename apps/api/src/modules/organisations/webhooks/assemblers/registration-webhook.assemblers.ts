import { Injectable } from '@nestjs/common';

import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import type { OrganisationEntity } from '../../../../repositories/organisations/organisation/organisation.entity.ts';
import type { WebhookDeliveryEntity } from '../../../../repositories/organisations/webhook-delivery/webhook-delivery.entity.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import type { AssembledWebhookPayload } from '../services/webhook-payload-assembler.service.ts';
import { WebhookAssemblerContext } from './webhook-assembler.context.ts';

@Injectable()
export class RegistrationWebhookAssemblers {
  constructor(
    private readonly registrations: RegistrationRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly context: WebhookAssemblerContext,
  ) {}

  /**
   * Assemble fresh-from-DB `registration.created` payload across minimal, standard, and full.
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   */
  public async registrationCreated(
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    const registration = await this.registrations.getById(delivery.targetId);

    if (registration === null || registration.erasedAt !== null) {
      return { status: 'erased' };
    }

    const turnus = await this.turnusy.getById(registration.turnusId);
    const camp = turnus === null ? null : await this.camps.getById(turnus.campId);

    if (turnus === null || camp === null) {
      return { status: 'erased' };
    }

    const participants = await this.registrations.listParticipants(registration.id);
    const lines = await this.registrations.listPriceLines(registration.id);
    const totalAmount = lines.reduce((sum, line) => sum + line.amount, 0);
    const minimal = {
      registrationId: registration.id,
      campId: camp.id,
      campName: camp.name,
      turnusId: turnus.id,
      turnusName: turnus.name,
      turnusStartDate: turnus.startDate,
      turnusEndDate: turnus.endDate,
      participantCount: participants.length,
      totalAmount,
      depositTotal: registration.depositTotal ?? 0,
      paymentChoice: registration.paymentChoice,
      source: registration.source,
      submittedAt: registration.submittedAt.toISOString(),
      adminUrl: this.context.adminUrl(`/prihlasky/${registration.id}`),
    };

    if (delivery.payloadLevel === 'minimal') {
      return this.context.finish(delivery, organisation, camp, minimal);
    }

    const guardians = await this.registrations.listGuardians(registration.id);
    const { balance, paymentStatus } = await this.context.balanceOfRegistration(registration);
    const sensitive = await this.context.sensitiveKeysOf(registration, camp.id);
    const prihlaskaFileIds = participants.flatMap(({ prihlaskaFileId }) =>
      prihlaskaFileId === null ? [] : [prihlaskaFileId],
    );
    const prihlaskaFiles = await this.context.resolveFiles(prihlaskaFileIds, {
      payloadLevel: delivery.payloadLevel,
      includeDownloadUrls: delivery.includedDownloadUrls,
      sensitive: false,
    });
    const participantIdByPosition = new Map(participants.map(({ position, id }) => [position, id]));
    const priceLines = lines.map((line) => ({
      kind: line.kind,
      label: line.label,
      amount: line.amount,
      participantId: line.participant === null ? null : (participantIdByPosition.get(line.participant) ?? null),
    }));
    const cipher = delivery.payloadLevel === 'full' ? await this.context.cipherForFull() : null;

    const standardParticipants = participants.map((participant) => {
      const base = {
        ...this.context.formatParticipantSummary(participant),
        status: participant.status,
        answers: this.context.nonSensitiveAnswers(participant, sensitive),
        prihlaskaFile:
          participant.prihlaskaFileId === null ? null : (prihlaskaFiles.get(participant.prihlaskaFileId) ?? null),
      };

      if (cipher === null) {
        return base;
      }

      const decrypted = this.context.decryptSensitiveParticipantAnswers(cipher, participant);

      return {
        ...base,
        birthNumber: decrypted.birthNumber,
        healthNote: decrypted.healthNote,
        sensitiveAnswers: decrypted.sensitiveAnswers,
      };
    });

    const registrationAnswers = this.context.nonSensitiveAnswers(registration, sensitive);

    return this.context.finish(delivery, organisation, camp, {
      ...minimal,
      variableSymbol: registration.variableSymbol,
      paymentStatus,
      amountDueNow: balance.amountDue.amount,
      guardians: this.context.formatGuardians(guardians),
      answers: registrationAnswers,
      ...(cipher === null
        ? {}
        : { sensitiveAnswers: this.context.decryptSensitiveRegistrationAnswers(cipher, registration) }),
      participants: standardParticipants,
      priceLines,
    });
  }

  /**
   * Assemble fresh-from-DB `registration.moved` payload across minimal, standard, and full.
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   */
  public async registrationMoved(
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    const registration = await this.registrations.getById(delivery.targetId);

    if (registration === null || registration.erasedAt !== null) {
      return { status: 'erased' };
    }

    const toTurnus = await this.turnusy.getById(registration.turnusId);
    const camp = toTurnus === null ? null : await this.camps.getById(toTurnus.campId);

    if (toTurnus === null || camp === null) {
      return { status: 'erased' };
    }

    const fromTurnusId = delivery.eventMetadata?.fromTurnusId ?? toTurnus.id;
    const fromTurnus = await this.turnusy.getById(fromTurnusId);
    const participants = await this.registrations.listParticipants(registration.id);
    const lines = await this.registrations.listPriceLines(registration.id);
    const totalAmount = lines.reduce((sum, line) => sum + line.amount, 0);
    const minimal = {
      registrationId: registration.id,
      campId: camp.id,
      campName: camp.name,
      fromTurnusId,
      fromTurnusName: fromTurnus?.name ?? '',
      toTurnusId: toTurnus.id,
      toTurnusName: toTurnus.name,
      toTurnusStartDate: toTurnus.startDate,
      toTurnusEndDate: toTurnus.endDate,
      participantCount: participants.length,
      totalAmount,
      movedAt: delivery.createdAt.toISOString(),
      adminUrl: this.context.adminUrl(`/prihlasky/${registration.id}`),
    };

    if (delivery.payloadLevel === 'minimal') {
      return this.context.finish(delivery, organisation, camp, minimal);
    }

    const guardians = await this.registrations.listGuardians(registration.id);
    const cipher = delivery.payloadLevel === 'full' ? await this.context.cipherForFull() : null;
    const shapedParticipants = participants.map((participant) => {
      const base = {
        ...this.context.formatParticipantSummary(participant),
        status: participant.status,
      };

      if (cipher === null) {
        return base;
      }

      const decrypted = this.context.decryptSensitiveParticipantAnswers(cipher, participant);

      return {
        ...base,
        birthNumber: decrypted.birthNumber,
        healthNote: decrypted.healthNote,
      };
    });

    return this.context.finish(delivery, organisation, camp, {
      ...minimal,
      variableSymbol: registration.variableSymbol,
      guardians: this.context.formatGuardians(guardians),
      participants: shapedParticipants,
    });
  }

  /**
   * Assemble fresh-from-DB `participant.cancelled` payload across minimal, standard, and full.
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   */
  public async participantCancelled(
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    const participant = await this.registrations.getParticipant(delivery.targetId);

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

    const allParticipants = await this.registrations.listParticipants(registration.id);
    const remainingActiveParticipants = allParticipants.filter(({ status }) => status === 'registered').length;
    const minimal = {
      registrationId: registration.id,
      participantId: participant.id,
      campId: camp.id,
      campName: camp.name,
      turnusId: turnus.id,
      turnusName: turnus.name,
      remainingActiveParticipants,
      cancelledAt: delivery.createdAt.toISOString(),
      adminUrl: this.context.adminUrl(`/prihlasky/${registration.id}`),
    };

    if (delivery.payloadLevel === 'minimal') {
      return this.context.finish(delivery, organisation, camp, minimal);
    }

    const guardians = await this.registrations.listGuardians(registration.id);
    const cipher = delivery.payloadLevel === 'full' ? await this.context.cipherForFull() : null;
    const baseParticipant = {
      ...this.context.formatParticipantSummary(participant),
      status: 'cancelled' as const,
    };
    const shapedParticipant =
      cipher === null
        ? baseParticipant
        : {
            ...baseParticipant,
            birthNumber: this.context.decryptSensitiveParticipantAnswers(cipher, participant).birthNumber,
          };

    return this.context.finish(delivery, organisation, camp, {
      ...minimal,
      variableSymbol: registration.variableSymbol,
      participant: shapedParticipant,
      guardians: this.context.formatGuardians(guardians),
    });
  }

  /**
   * Assemble tombstone-only `registration.erased` payload (identical across all payload levels; zero PII).
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   */
  public async registrationErased(
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    const registration = await this.registrations.getById(delivery.targetId);

    if (registration === null) {
      return { status: 'erased' };
    }

    const turnus = await this.turnusy.getById(registration.turnusId);
    const camp = turnus === null ? null : await this.camps.getById(turnus.campId);

    if (turnus === null || camp === null) {
      return { status: 'erased' };
    }

    return this.context.finish(delivery, organisation, camp, {
      registrationId: registration.id,
      campId: camp.id,
      turnusId: turnus.id,
      erasedAt: (registration.erasedAt ?? delivery.createdAt).toISOString(),
      adminUrl: this.context.adminUrl(`/prihlasky/${registration.id}`),
    });
  }
}
