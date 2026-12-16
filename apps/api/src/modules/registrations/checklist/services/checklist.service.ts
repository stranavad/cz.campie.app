import { Injectable, NotFoundException } from '@nestjs/common';

import { REGISTRATION_FIELD_CATALOGUE } from '@repo/schema/camps';
import { checklistOf, type ChecklistItem, type GuardianChecklist, type RequirementState } from '@repo/schema/checklist';
import type { ConsentState } from '@repo/schema/consents';
import type { DocumentSubmissionMode } from '@repo/schema/documents';
import { diffVersions, missingNewAnswers, sensitiveKeys } from '@repo/schema/form-engine';
import {
  DEFAULT_COMPLETE_BY_DAYS_BEFORE_START,
  healthRecordCompleteByDate,
  type HealthRecordRowStatus,
} from '@repo/schema/health';
import type { Balance } from '@repo/schema/pricing';
import { pragueDateOf } from '@repo/schema/shared';

import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import type { RegistrationFormVersionEntity } from '../../../../repositories/camps/registration-form/registration-form.entity.ts';
import { RegistrationFormRepository } from '../../../../repositories/camps/registration-form/registration-form.repository.ts';
import { TurnusCleanupRepository } from '../../../../repositories/camps/turnus-cleanup/turnus-cleanup.repository.ts';
import type { TurnusEntity } from '../../../../repositories/camps/turnus/turnus.entity.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { ConsentSignatureRepository } from '../../../../repositories/consents/consent-signature/consent-signature.repository.ts';
import { ConsentRepository } from '../../../../repositories/consents/consent/consent.repository.ts';
import { DocumentTypeRepository } from '../../../../repositories/documents/document-type/document-type.repository.ts';
import { DocumentUploadRepository } from '../../../../repositories/documents/document-upload/document-upload.repository.ts';
import { HealthFormRepository } from '../../../../repositories/health/health-form/health-form.repository.ts';
import { HealthRecordRepository } from '../../../../repositories/health/health-record/health-record.repository.ts';
import type { ParticipantEntity } from '../../../../repositories/registrations/participant/participant.entity.ts';
import type { RegistrationEntity } from '../../../../repositories/registrations/registration/registration.entity.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { answerOpener } from '../../answers/sealed-answers.helper.ts';
import { LedgerService } from '../../ledger/services/ledger.service.ts';

// A child's checklist with who the child is.
export interface ParticipantChecklist {
  readonly participantId: string;
  readonly registrationId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly items: ChecklistItem[];
}

// What a checklist is gathered from, as a list of a Turnus loads it anyway.
export interface LoadedRegistrations {
  readonly turnus: TurnusEntity;
  readonly registrations: readonly RegistrationEntity[];
  // Every child of the Registrations, Registered or not.
  readonly participants: readonly ParticipantEntity[];
  readonly balances: ReadonlyMap<string, Balance>;
  // The Registrations' form versions by id.
  readonly versions: ReadonlyMap<string, RegistrationFormVersionEntity>;
  readonly latest: RegistrationFormVersionEntity | null;
}

// Each Registered child's checklist, gathered from what every module reports: the money, answers owed to
// fields added later, Consents and document requirements. One Turnus at a time, in a few queries, so the
// portal, admin filters and reminders read the same items.
@Injectable()
export class ChecklistService {
  constructor(
    private readonly registrations: RegistrationRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly forms: RegistrationFormRepository,
    private readonly consents: ConsentRepository,
    private readonly signatures: ConsentSignatureRepository,
    private readonly types: DocumentTypeRepository,
    private readonly uploads: DocumentUploadRepository,
    private readonly healthForms: HealthFormRepository,
    private readonly healthRecords: HealthRecordRepository,
    private readonly turnusCleanups: TurnusCleanupRepository,
    private readonly ledger: LedgerService,
    private readonly encryption: EncryptionService,
    private readonly clock: Clock,
  ) {}

  /**
   * Show the checklists of a guardian's Registration, one per Registered child.
   * @param email the signed-in guardian's email
   * @param registrationId Registration id
   * @throws {NotFoundException} when the guardian has no access to the Registration
   */
  public async forGuardian(email: string, registrationId: string): Promise<GuardianChecklist> {
    const registration = await this.registrations.getByGuardian(email, registrationId);

    if (registration === null) {
      throw new NotFoundException();
    }

    const isLegalGuardian = (await this.registrations.getByGuardian(email, registrationId, false)) !== null;
    const checklists = await this.ofRegistrations(registration.turnusId, [registration]);

    return {
      participants: checklists.map(({ participantId, firstName, lastName, items }) => ({
        id: participantId,
        firstName,
        lastName,
        // Health records are restricted to legal guardians; access emails never see their status.
        items: isLegalGuardian ? items : items.filter(({ kind }) => kind !== 'health_record'),
      })),
    };
  }

  /**
   * Gather the checklists of every Registered child of a Turnus.
   * @param turnusId Turnus id
   */
  public async ofTurnus(turnusId: string): Promise<ParticipantChecklist[]> {
    return this.ofRegistrations(turnusId, await this.registrations.listByTurnus(turnusId));
  }

  /**
   * Gather the checklists of a Registration's Registered children.
   * @param registrationId Registration id
   */
  public async ofRegistration(registrationId: string): Promise<ParticipantChecklist[]> {
    const registration = await this.registrations.getByIdOrThrow(registrationId);

    return this.ofRegistrations(registration.turnusId, [registration]);
  }

  /**
   * Gather the checklists of the Registered children of some of a Turnus's Registrations.
   * @param turnusId the Turnus they are in
   * @param registrations the Registrations
   */
  private async ofRegistrations(
    turnusId: string,
    registrations: readonly RegistrationEntity[],
  ): Promise<ParticipantChecklist[]> {
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);

    return this.ofLoaded({
      turnus,
      registrations,
      participants: await this.registrations.listParticipantsOf(registrations.map(({ id }) => id)),
      balances: await this.ledger.balancesOf(registrations),
      versions: new Map(
        (await this.forms.listVersionsByIds([...new Set(registrations.map(({ formVersionId }) => formVersionId))])).map(
          (version) => [version.id, version],
        ),
      ),
      latest: await this.forms.getLatestVersion(turnus.campId),
    });
  }

  /**
   * Gather the checklists of the Registered children of some of a Turnus's Registrations, from what the
   * caller has loaded already, such as the participant list.
   * @param loaded the Turnus, the Registrations with their children, balances and form versions, and the
   * Camp's latest form version
   */
  public async ofLoaded({
    turnus,
    registrations,
    participants: children,
    balances,
    versions,
    latest,
  }: LoadedRegistrations): Promise<ParticipantChecklist[]> {
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const participants = children.filter(({ status }) => status === 'registered');
    const childIds = participants.map(({ id }) => id);
    const cleaned = await this.turnusCleanups.listCleanedCategories(turnus.id);
    const consentStates = await this.consentStatesOf(camp.id, childIds, cleaned.has('signed_consents'));
    const requirementStates = await this.requirementStatesOf(camp.id, childIds);
    const registrationOf = new Map(registrations.map((registration) => [registration.id, registration]));
    // Whether a required field added later is answered counts the encrypted answers too, so they are opened
    // here only to tell that: only of Registrations whose fields added since include a sensitive one not
    // already stripped by Post-Turnus cleanup.
    const sensitive = sensitiveKeys(latest === null ? [] : [latest.definition], REGISTRATION_FIELD_CATALOGUE);
    const ignoredAnswerKeys = new Set<string>();

    if (cleaned.has('birth_numbers')) {
      ignoredAnswerKeys.add('birthNumber');
    }

    if (cleaned.has('registration_health_note')) {
      for (const [key, level] of sensitive) {
        if (level === 'health') {
          ignoredAnswerKeys.add(key);
        }
      }
    }

    const addedSensitive = (version: RegistrationFormVersionEntity) =>
      latest !== null &&
      diffVersions(version.definition, latest.definition).added.some(
        (key) => sensitive.has(key) && !ignoredAnswerKeys.has(key),
      );
    const owesSensitive = new Set([...versions.values()].filter(addedSensitive).map(({ id }) => id));
    const sealedRegistrations = registrations.filter(({ formVersionId }) => owesSensitive.has(formVersionId));
    const sealedIds = new Set(sealedRegistrations.map(({ id }) => id));
    const open = await answerOpener(this.encryption, [
      ...sealedRegistrations,
      ...participants.filter(({ registrationId }) => sealedIds.has(registrationId)),
    ]);
    const answersOf = (stored: RegistrationEntity | ParticipantEntity, registrationId: string) =>
      sealedIds.has(registrationId) ? open(stored) : stored.answers;
    const openedRegistrations = new Map(
      registrations.map((registration) => [registration.id, answersOf(registration, registration.id)]),
    );
    const modules = {
      consents: camp.modules.includes('consents'),
      documents: camp.modules.includes('documents'),
      healthRecord: camp.modules.includes('healthRecord'),
    };
    const healthRecordState = await this.healthRecordStatesOf(
      camp.id,
      turnus.startDate,
      modules.healthRecord,
      childIds,
    );

    const today = pragueDateOf(this.clock.now());

    return participants.flatMap((participant) => {
      const registration = registrationOf.get(participant.registrationId);
      const balance = registration === undefined ? undefined : balances.get(registration.id);
      const version = registration === undefined ? undefined : versions.get(registration.formVersionId);
      const items =
        registration === undefined || balance === undefined
          ? null
          : checklistOf({
              participantStatus: participant.status,
              modules,
              payment: { amountDue: balance.amountDue.amount, dueDate: balance.amountDue.dueDate },
              missingAnswers:
                version === undefined || latest === null
                  ? 0
                  : missingNewAnswers(
                      version.definition,
                      latest.definition,
                      REGISTRATION_FIELD_CATALOGUE,
                      {
                        registration: openedRegistrations.get(registration.id) ?? {},
                        participant: answersOf(participant, participant.registrationId),
                      },
                      ignoredAnswerKeys,
                    ),
              consents: consentStates.get(participant.id) ?? [],
              healthRecord:
                healthRecordState === null
                  ? null
                  : {
                      complete: healthRecordState.statuses.get(participant.id) === 'filled',
                      cleared:
                        cleaned.has('health_records') && healthRecordState.statuses.get(participant.id) !== 'filled',
                      dueDate: healthRecordState.dueDate,
                    },
              requirements: requirementStates.get(participant.id) ?? [],
              turnusStartDate: turnus.startDate,
              today,
            });

      return items === null
        ? []
        : [
            {
              participantId: participant.id,
              registrationId: participant.registrationId,
              firstName: participant.firstName,
              lastName: participant.lastName,
              items,
            },
          ];
    });
  }

  /**
   * Batch-load Health record completion statuses and the Turnus's soft complete-by date when the Camp's Health
   * record module is on and a form version has been published.
   * @param campId Camp id
   * @param turnusStartDate Turnus start date (YYYY-MM-DD)
   * @param enabled whether the Camp's healthRecord module is switched on
   * @param childIds Participant ids
   */
  private async healthRecordStatesOf(
    campId: string,
    turnusStartDate: string,
    enabled: boolean,
    childIds: readonly string[],
  ): Promise<{ statuses: Map<string, HealthRecordRowStatus>; dueDate: string | null } | null> {
    if (!enabled) {
      return null;
    }

    const latestVersion = await this.healthForms.getLatestVersion(campId);

    if (latestVersion === null) {
      return null;
    }

    const draft = await this.healthForms.getDraft(campId);
    const leadDays = draft === null ? DEFAULT_COMPLETE_BY_DAYS_BEFORE_START : draft.completeByDaysBeforeStart;

    return {
      statuses: await this.healthRecords.listStatusesOf(childIds),
      dueDate: healthRecordCompleteByDate(turnusStartDate, leadDays),
    };
  }

  /**
   * Find each child's state of every Consent of a Camp, by the newest signature (or `'cleared'` when
   * Post-Turnus cleanup already deleted signed Consents for this Turnus).
   * @param campId Camp id
   * @param childIds Participant ids
   * @param consentsCleared whether `signed_consents` has been cleaned on this Turnus
   */
  private async consentStatesOf(
    campId: string,
    childIds: readonly string[],
    consentsCleared: boolean,
  ): Promise<Map<string, { consentId: string; title: string; state: ConsentState | 'cleared' }[]>> {
    const consents = await this.consents.listByCamp(campId);
    const newestVersions = await this.consents.listNewestVersionsOf(consents.map(({ id }) => id));
    const signed = await this.signatures.listNewestOf(childIds);
    const withdrawn = await this.signatures.withdrawnAtOf(signed.map(({ id }) => id));
    const signatureOf = new Map(
      signed.map((signature) => [`${signature.participantId}:${signature.consentId}`, signature]),
    );

    return new Map(
      childIds.map((childId) => [
        childId,
        newestVersions.map(({ consentId, title }) => {
          const signature = signatureOf.get(`${childId}:${consentId}`);
          const state: ConsentState | 'cleared' =
            signature === undefined
              ? consentsCleared
                ? 'cleared'
                : 'unsigned'
              : withdrawn.has(signature.id)
                ? 'withdrawn'
                : 'signed';

          return { consentId, title, state };
        }),
      ]),
    );
  }

  /**
   * Find each child's state of every requirement of a Camp, by the newest document handed in.
   * @param campId Camp id
   * @param childIds Participant ids
   */
  private async requirementStatesOf(
    campId: string,
    childIds: readonly string[],
  ): Promise<
    Map<
      string,
      {
        documentTypeId: string;
        name: string;
        dueDate: string | null;
        state: RequirementState;
        submissionMode: DocumentSubmissionMode;
        openDaysBeforeStart: number | null;
      }[]
    >
  > {
    const requirements = (await this.types.listByCamp(campId)).filter(({ kind }) => kind === 'requirement');
    const newest = new Map<string, RequirementState>();

    // Newest first, so the first seen per child and requirement is its state.
    for (const upload of await this.uploads.listOf(childIds)) {
      const key = `${upload.participantId}:${upload.documentTypeId}`;

      if (!newest.has(key)) {
        newest.set(key, upload.clearedAt !== null ? 'cleared' : upload.status);
      }
    }

    return new Map(
      childIds.map((childId) => [
        childId,
        requirements.map(({ id, name, dueDate, submissionMode, openDaysBeforeStart }) => ({
          documentTypeId: id,
          name,
          dueDate,
          state: newest.get(`${childId}:${id}`) ?? 'missing',
          submissionMode,
          openDaysBeforeStart,
        })),
      ]),
    );
  }
}
