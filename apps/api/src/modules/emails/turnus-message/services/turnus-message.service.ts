import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  resolveTurnusMessageAudience,
  testTurnusMessageBodySchema,
  type AudienceParticipantInput,
  type PreviewTurnusMessageBody,
  type SendTurnusMessageBody,
  type TestTurnusMessageBody,
  type TurnusMessage,
  type TurnusMessageAudienceFilter,
  type TurnusMessageBoardingPlace,
  type TurnusMessageErrorCode,
  type TurnusMessagePreview,
} from '@repo/schema/emails';
import type { FormDefinition } from '@repo/schema/form-engine';
import type { AccessErrorCode, Person } from '@repo/schema/shared';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import type { Env } from '../../../../core/config/env.schema.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { BulkMailThrottle } from '../../../../core/emails/bulk-mail-throttle.ts';
import { EmailService } from '../../../../core/emails/email.service.ts';
import type { Encrypted } from '../../../../core/encryption/cipher.ts';
import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import { JobQueue } from '../../../../core/jobs/job-queue.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { RateLimiter, type RequestLimit } from '../../../../core/rate-limits/rate-limiter.ts';
import { AdminRepository } from '../../../../repositories/admins/admin/admin.repository.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { RegistrationFormRepository } from '../../../../repositories/camps/registration-form/registration-form.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { TurnusMessageRepository } from '../../../../repositories/emails/turnus-message/turnus-message.repository.ts';
import { UndeliverableEmailRepository } from '../../../../repositories/emails/undeliverable-email/undeliverable-email.repository.ts';
import { OddilRepository } from '../../../../repositories/oddily/oddil/oddil.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { CampEmailService } from '../../../camps/camp-email/services/camp-email.service.ts';
import { ChecklistService } from '../../../registrations/checklist/services/checklist.service.ts';
import { LedgerService } from '../../../registrations/ledger/services/ledger.service.ts';
import { sendTestTurnusMessageJob } from '../send-test-turnus-message.job.ts';
import { sendTurnusMessageJob } from '../send-turnus-message.job.ts';
import { turnusMessageEmail } from '../turnus-message.email.tsx';

function displayNameOf(person: Person | undefined): string | null {
  if (person === undefined) {
    return null;
  }

  const full = `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim();

  return full === '' ? person.email : full;
}

/**
 * Extract transport boarding-place options offered by a Camp's registration form definitions.
 * Latest version labels take precedence; historical options referenced in earlier versions stay selectable.
 * @param latest the Camp's latest published form definition, if any
 * @param historical form definitions used by existing Registrations of the Turnus
 */
function boardingPlacesOf(
  latest: FormDefinition | null,
  historical: readonly FormDefinition[],
): TurnusMessageBoardingPlace[] {
  const ordered = latest === null ? historical : [latest, ...historical];
  const byId = new Map<string, string>();
  let transportEnabled = false;

  for (const definition of ordered) {
    const transport = definition.standard.find(({ key }) => key === 'transport');

    if (transport === undefined || transport.state === 'off') {
      continue;
    }

    transportEnabled = true;

    for (const option of transport.options ?? []) {
      if (!byId.has(option.id)) {
        byId.set(option.id, option.label);
      }
    }
  }

  if (!transportEnabled) {
    return [];
  }

  return [...[...byId.entries()].map(([id, label]) => ({ id, label })), { id: 'own', label: null }];
}

// Admin free-form messaging to legal Guardians of Registered Participants of a Turnus, with persisted
// history, audience filtering, undeliverable warnings and per-Organisation bulk mail throttling.
@Injectable()
export class TurnusMessageService {
  private readonly testLimit: RequestLimit;

  constructor(
    private readonly messages: TurnusMessageRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly forms: RegistrationFormRepository,
    private readonly registrations: RegistrationRepository,
    private readonly undeliverable: UndeliverableEmailRepository,
    private readonly oddily: OddilRepository,
    private readonly admins: AdminRepository,
    private readonly organisations: OrganisationRepository,
    private readonly ledger: LedgerService,
    private readonly checklists: ChecklistService,
    private readonly campEmails: CampEmailService,
    private readonly emails: EmailService,
    private readonly bulkMailThrottle: BulkMailThrottle,
    private readonly encryption: EncryptionService,
    private readonly audit: AuditService,
    private readonly jobs: JobQueue,
    private readonly rateLimiter: RateLimiter,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
    config: ConfigService<Env, true>,
  ) {
    this.testLimit = config.get('requestLimits', { infer: true }).testEmail;
  }

  /**
   * List sent free-form messages for a Turnus, newest first.
   * @param turnusId Turnus id
   */
  public async list(turnusId: string): Promise<TurnusMessage[]> {
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const rows = await this.messages.listByTurnus(turnusId);
    const adminIds = [...new Set(rows.flatMap(({ sentByAdminId }) => (sentByAdminId === null ? [] : [sentByAdminId])))];
    const people = await this.admins.listPeopleByIds(adminIds);
    const needsPlaceLabels = rows.some(
      ({ audienceFilter: { boardingPlaceId } }) => boardingPlaceId !== undefined && boardingPlaceId !== 'own',
    );
    const placeLabels = new Map<string, string>();

    if (needsPlaceLabels) {
      const published = await this.forms.listPublished(turnus.campId);
      const places = boardingPlacesOf(null, published.map(({ definition }) => definition).reverse());

      for (const place of places) {
        if (place.label !== null) {
          placeLabels.set(place.id, place.label);
        }
      }
    }

    const needsOddilNames = rows.some(({ audienceFilter: { oddilId } }) => oddilId !== undefined);
    const oddilNames = needsOddilNames
      ? new Map((await this.oddily.listByTurnus(turnusId)).map(({ id, name }) => [id, name]))
      : new Map<string, string>();

    return rows.map((row) => {
      const placeId = row.audienceFilter.boardingPlaceId;
      const placeLabel = placeId === undefined || placeId === 'own' ? null : (placeLabels.get(placeId) ?? null);
      const oddilId = row.audienceFilter.oddilId;
      const oddilName = oddilId === undefined ? null : (oddilNames.get(oddilId) ?? null);

      return row.toDto(
        row.sentByAdminId === null ? null : displayNameOf(people.get(row.sentByAdminId)),
        placeLabel,
        oddilName,
      );
    });
  }

  /**
   * Preview recipient count, skipped undeliverable count, undeliverable Participants with Guardian phone
   * numbers, and available filter metadata for a Turnus audience filter.
   * @param turnusId Turnus id
   * @param filter audience filter
   */
  public async preview(turnusId: string, filter: PreviewTurnusMessageBody): Promise<TurnusMessagePreview> {
    const resolved = await this.resolveAudience(turnusId, filter);

    return {
      recipientCount: resolved.audience.recipients.length,
      skippedUndeliverableCount: resolved.audience.skippedUndeliverableCount,
      undeliverableParticipants: [...resolved.audience.undeliverableParticipants],
      boardingPlaces: resolved.boardingPlaces,
      oddily: resolved.oddily,
      availableFilters: resolved.availableFilters,
    };
  }

  /**
   * Enqueue one preview copy of the drafted message to the logged-in admin's own email, rate-limited.
   * @param actor the signed-in admin
   * @param turnusId Turnus id
   * @param body subject and plain-text body
   */
  public async requestTest(actor: Actor, turnusId: string, body: TestTurnusMessageBody): Promise<void> {
    if (actor.kind !== 'admin' && actor.kind !== 'operator') {
      throw new Error('Only an admin is sent a test Turnus message');
    }

    await this.assertNotSuspended();
    await this.rateLimiter.admit(this.testLimit, { ipAddress: actor.ipAddress, target: actor.identity });
    await this.turnusy.getByIdOrThrow(turnusId);

    const sealedDraft = (await this.encryption.cipher()).encrypt(JSON.stringify(body)).toString('base64');

    this.jobs.enqueue(sendTestTurnusMessageJob, {
      turnusId,
      adminId: actor.identity,
      sealedDraft,
    });
  }

  /**
   * Deliver one preview copy to the requesting admin from a background job.
   * @param turnusId Turnus id
   * @param adminId admin id
   * @param sealedDraft encrypted JSON draft
   */
  public async sendTest(turnusId: string, adminId: string, sealedDraft: string): Promise<void> {
    const turnus = await this.turnusy.getById(turnusId);

    if (turnus === null) {
      return;
    }

    const admin = await this.admins.getByIdOrThrow(adminId);
    const cipher = await this.encryption.cipher();
    const draft = testTurnusMessageBodySchema.parse(
      JSON.parse(cipher.decrypt(Buffer.from(sealedDraft, 'base64') as Encrypted)),
    );
    const sender = await this.campEmails.senderFor(turnus.campId);

    await this.emails.send(
      turnusMessageEmail,
      { subject: draft.subject, body: draft.body },
      { to: [admin.email], sender },
    );
  }

  /**
   * Persist a free-form Turnus message, check per-Organisation bulk mail quota, enqueue one paced
   * notification job per unique deliverable Guardian email, and audit the send.
   * @param actor the signed-in admin
   * @param turnusId Turnus id
   * @param body audience filter, subject and plain-text body
   * @throws {ConflictException} turnus_message_no_recipients when no deliverable Guardian matches the filter
   */
  public async send(actor: Actor, turnusId: string, body: SendTurnusMessageBody): Promise<TurnusMessage> {
    await this.assertNotSuspended();

    const { audience, boardingPlaces, oddily } = await this.resolveAudience(turnusId, body.audienceFilter);

    if (audience.recipients.length === 0) {
      const code: TurnusMessageErrorCode = 'turnus_message_no_recipients';

      throw new ConflictException({ code, message: 'No deliverable recipients for this filter' });
    }

    await this.bulkMailThrottle.admit(audience.recipients.length);

    const sentByAdminId = actor.kind === 'admin' || actor.kind === 'operator' ? actor.identity : null;
    const message = await this.messages.create({
      turnusId,
      sentByAdminId,
      audienceFilter: body.audienceFilter,
      subject: body.subject,
      body: body.body,
      recipientCount: audience.recipients.length,
      skippedUndeliverableCount: audience.skippedUndeliverableCount,
      sentAt: this.clock.now(),
    });

    for (const recipient of audience.recipients) {
      this.jobs.enqueue(sendTurnusMessageJob, {
        messageId: message.id,
        registrationGuardianId: recipient.registrationGuardianId,
      });
    }

    await this.audit.record(actor, {
      action: 'turnus_message.send',
      target: { type: 'turnus', id: turnusId },
      change: {
        before: null,
        after: {
          subject: body.subject,
          audienceStatus: body.audienceFilter.status,
          recipientCount: audience.recipients.length,
          skippedUndeliverableCount: audience.skippedUndeliverableCount,
        },
      },
    });

    const people =
      sentByAdminId === null ? new Map<string, Person>() : await this.admins.listPeopleByIds([sentByAdminId]);
    const placeId = body.audienceFilter.boardingPlaceId;
    const placeLabel =
      placeId === undefined || placeId === 'own'
        ? null
        : (boardingPlaces.find(({ id }) => id === placeId)?.label ?? null);
    const oddilId = body.audienceFilter.oddilId;
    const oddilName = oddilId === undefined ? null : (oddily.find(({ id }) => id === oddilId)?.name ?? null);

    return message.toDto(
      sentByAdminId === null ? null : displayNameOf(people.get(sentByAdminId)),
      placeLabel,
      oddilName,
    );
  }

  /**
   * Deliver one persisted Turnus message to a single Guardian row from a background job.
   * @param messageId Turnus message id
   * @param registrationGuardianId registration_guardians row id
   */
  public async sendToGuardian(messageId: string, registrationGuardianId: string): Promise<void> {
    const message = await this.messages.getById(messageId);

    if (message === null) {
      return;
    }

    const guardian = await this.registrations.getGuardianById(registrationGuardianId);

    if (guardian === null) {
      return;
    }

    const turnus = await this.turnusy.getById(message.turnusId);

    if (turnus === null) {
      return;
    }

    const sender = await this.campEmails.senderFor(turnus.campId);

    await this.emails.send(
      turnusMessageEmail,
      { subject: message.subject, body: message.body },
      { to: [guardian.email], sender },
    );
  }

  /**
   * Refuse sending when the current Organisation is suspended so no history, audit entry or quota is recorded.
   * @throws {ForbiddenException} organisation_suspended when the Organisation is suspended
   */
  private async assertNotSuspended(): Promise<void> {
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);

    if (organisation.status === 'suspended') {
      const code: AccessErrorCode = 'organisation_suspended';

      throw new ForbiddenException({ code, message: 'The Organisation is suspended' });
    }
  }

  /**
   * Load Turnus Registrations, Participants, legal Guardians, checklists, balances and undeliverable marks,
   * then resolve matching recipients and undeliverable Participants via the pure domain helper.
   * @param turnusId Turnus id
   * @param filter audience filter
   */
  private async resolveAudience(turnusId: string, filter: TurnusMessageAudienceFilter) {
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const registrations = await this.registrations.listByTurnus(turnusId);
    const registrationIds = registrations.map(({ id }) => id);
    const participants = await this.registrations.listParticipantsOf(registrationIds);
    const guardians = await this.registrations.listGuardianRowsOf(registrationIds);
    const allGuardianEmails = [...guardians.values()].flatMap((rows) =>
      rows.map(({ email }) => email.trim().toLowerCase()),
    );
    const markedUndeliverable = await this.undeliverable.listMarked(allGuardianEmails);
    const balances = await this.ledger.balancesOf(registrations);
    const versions = new Map(
      (await this.forms.listVersionsByIds([...new Set(registrations.map(({ formVersionId }) => formVersionId))])).map(
        (version) => [version.id, version],
      ),
    );
    const latest = await this.forms.getLatestVersion(turnus.campId);
    const checklists = new Map(
      (await this.checklists.ofLoaded({ turnus, registrations, participants, balances, versions, latest })).map(
        ({ participantId, items }) => [participantId, items],
      ),
    );
    const registrationById = new Map(registrations.map((registration) => [registration.id, registration]));
    const oddilyEnabled = camp.modules.includes('oddily');
    const turnusOddily = oddilyEnabled ? await this.oddily.listByTurnus(turnusId) : [];
    const oddilAssignments = oddilyEnabled
      ? await this.oddily.listAssignmentsOf(participants.map(({ id }) => id))
      : new Map<string, string>();

    const inputs: AudienceParticipantInput[] = participants.flatMap((participant) => {
      const registration = registrationById.get(participant.registrationId);

      if (registration === undefined) {
        return [];
      }

      const balance = balances.get(registration.id);
      const items = checklists.get(participant.id) ?? [];
      const unpaid = (balance?.guardian.balance ?? 0) > 0;
      const transport = registration.answers.transport;

      return [
        {
          participantId: participant.id,
          registrationId: registration.id,
          firstName: participant.firstName,
          lastName: participant.lastName,
          status: participant.status,
          erased: registration.erasedAt !== null,
          unpaid,
          overdue: unpaid && balance?.overdue === true,
          hasUnsignedConsent: items.some(({ kind, done }) => kind === 'consent' && !done),
          hasMissingDocument: items.some(
            ({ kind, state, notYetOpen }) =>
              kind === 'document' && !notYetOpen && (state === 'missing' || state === 'returned'),
          ),
          hasUnfinishedHealthRecord: items.some(({ kind, done }) => kind === 'health_record' && !done),
          boardingPlaceId: typeof transport === 'string' && transport !== '' ? transport : null,
          oddilId: oddilyEnabled ? (oddilAssignments.get(participant.id) ?? null) : null,
        },
      ];
    });

    const audience = resolveTurnusMessageAudience(filter, inputs, guardians, markedUndeliverable);
    const boardingPlaces = boardingPlacesOf(
      latest?.definition ?? null,
      [...versions.values()].map(({ definition }) => definition),
    );

    return {
      audience,
      boardingPlaces,
      oddily: turnusOddily.map(({ id, name }) => ({ id, name })),
      availableFilters: {
        consents: camp.modules.includes('consents'),
        documents: camp.modules.includes('documents'),
        healthRecord: camp.modules.includes('healthRecord'),
        oddily: oddilyEnabled,
      },
    };
  }
}
