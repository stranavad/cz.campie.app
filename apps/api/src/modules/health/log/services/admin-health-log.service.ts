import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type {
  cancelHealthIncidentEndpoint,
  cancelParticipantTickEndpoint,
  correctHealthIncidentEndpoint,
  createHealthIncidentEndpoint,
  createParticipantTickEndpoint,
  HealthIncidentEntry,
  HealthIncidentRevision,
  HealthLogActor,
  HealthLogErrorCode,
  HealthLogOddil,
  HealthLogTimelineEntry,
  ListTurnusHealthLogQuery,
  ParticipantTickEntry,
  TurnusHealthLog,
} from '@repo/schema/health';
import type { EndpointBody, Person } from '@repo/schema/shared';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import type { Env } from '../../../../core/config/env.schema.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import type { OrganisationCipher } from '../../../../core/encryption/cipher.ts';
import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import { JobQueue } from '../../../../core/jobs/job-queue.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { AdminRepository } from '../../../../repositories/admins/admin/admin.repository.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import {
  changedHealthIncidentEncryptedFields,
  openHealthIncidentPayload,
  sealHealthIncidentPayload,
  type StoredHealthIncidentPayload,
} from '../../../../repositories/health/health-log/health-log-payload.helper.ts';
import type {
  HealthIncidentEntity,
  HealthIncidentRevisionEntity,
  ParticipantTickEntity,
} from '../../../../repositories/health/health-log/health-log.entity.ts';
import { HealthLogRepository } from '../../../../repositories/health/health-log/health-log.repository.ts';
import { OddilRepository } from '../../../../repositories/oddily/oddil/oddil.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import type { ParticipantEntity } from '../../../../repositories/registrations/participant/participant.entity.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { CampEmailService } from '../../../camps/camp-email/services/camp-email.service.ts';
import { sendHealthIncidentSharedJob } from '../health-incident-shared.job.ts';

type CreateIncidentBody = EndpointBody<typeof createHealthIncidentEndpoint>;
type CorrectIncidentBody = EndpointBody<typeof correctHealthIncidentEndpoint>;
type CancelBody = EndpointBody<typeof cancelHealthIncidentEndpoint> &
  EndpointBody<typeof cancelParticipantTickEndpoint>;
type CreateTickBody = EndpointBody<typeof createParticipantTickEndpoint>;

function badRequest(code: HealthLogErrorCode, message: string): BadRequestException {
  return new BadRequestException({ code, message });
}

function conflict(code: HealthLogErrorCode, message: string): ConflictException {
  return new ConflictException({ code, message });
}

function requireAdminId(actor: Actor): string {
  if (actor.kind !== 'admin' && actor.kind !== 'operator') {
    throw new Error('Only an admin may modify the Camp health log');
  }

  return actor.identity;
}

function actorOf(adminId: string | null, people: ReadonlyMap<string, Person>): HealthLogActor | null {
  if (adminId === null) {
    return null;
  }

  const person = people.get(adminId);

  if (person === undefined) {
    return null;
  }

  return { id: adminId, email: person.email, firstName: person.firstName, lastName: person.lastName };
}

function validateVisibility(body: {
  readonly visibleToGuardians: boolean;
  readonly notifyGuardians: boolean;
  readonly guardianDescription: string | null;
}): void {
  if (body.notifyGuardians && !body.visibleToGuardians) {
    throw badRequest(
      'health_incident_not_visible_to_guardians',
      'Guardian notification requires the incident to be visible to guardians',
    );
  }

  if (body.visibleToGuardians && (body.guardianDescription === null || body.guardianDescription === '')) {
    throw badRequest(
      'health_incident_guardian_description_required',
      'Guardian wording is required when sharing an incident with guardians',
    );
  }
}

// Append-only, encrypted Camp health log for admins with Health read/write: unified Turnus timeline,
// immutable Health incident revisions, soft cancellation, non-shifting Tick numbering and opt-in portal emails.
@Injectable()
export class AdminHealthLogService {
  private readonly scheme: string;
  private readonly domain: string;

  constructor(
    private readonly healthLog: HealthLogRepository,
    private readonly registrations: RegistrationRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly organisations: OrganisationRepository,
    private readonly oddily: OddilRepository,
    private readonly admins: AdminRepository,
    private readonly campEmails: CampEmailService,
    private readonly encryption: EncryptionService,
    private readonly audit: AuditService,
    private readonly jobs: JobQueue,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
    config: ConfigService<Env, true>,
  ) {
    this.scheme = config.get('PLATFORM_SCHEME', { infer: true });
    this.domain = config.get('PLATFORM_DOMAIN', { infer: true });
  }

  /**
   * Read the unified Camp health log timeline for a Turnus (strictly by snapshotted `turnus_id`), merging
   * decrypted latest revisions of Health incidents and Ticks newest-first. Audits `health_log.view`.
   * @param actor admin with Health read
   * @param turnusId Turnus id
   * @param query optional Participant filter and cancelled inclusion flag
   */
  public async listByTurnus(actor: Actor, turnusId: string, query: ListTurnusHealthLogQuery): Promise<TurnusHealthLog> {
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const options = { participantId: query.participantId, includeCancelled: query.includeCancelled ?? false };
    const incidents = await this.healthLog.listIncidentsByTurnus(turnus.id, options);
    const ticks = await this.healthLog.listTicksByTurnus(turnus.id, options);
    const latestRevisions = await this.healthLog.listLatestRevisionsOf(incidents.map(({ id }) => id));

    const participantIds = [
      ...new Set([
        ...incidents.map(({ participantId }) => participantId),
        ...ticks.map(({ participantId }) => participantId),
      ]),
    ];
    const participantsById = new Map(
      (await this.registrations.listParticipantsByIds(participantIds)).map((participant) => [
        participant.id,
        participant,
      ]),
    );
    const oddilByParticipant = await this.loadOddilyForTurnus(turnus.id, participantIds);

    const adminIds = [
      ...new Set(
        [
          ...incidents.flatMap(({ createdByAdminId, cancelledByAdminId }) => [createdByAdminId, cancelledByAdminId]),
          ...ticks.flatMap(({ foundByAdminId, cancelledByAdminId }) => [foundByAdminId, cancelledByAdminId]),
        ].filter((id): id is string => id !== null),
      ),
    ];
    const people = await this.admins.listPeopleByIds(adminIds);
    const cipher = incidents.length > 0 || ticks.length > 0 ? await this.encryption.cipher() : null;

    const entries: HealthLogTimelineEntry[] = [];

    for (const incident of incidents) {
      const revisionInfo = latestRevisions.get(incident.id);
      const participant = participantsById.get(incident.participantId);

      if (revisionInfo === undefined || participant === undefined || cipher === null) {
        continue;
      }

      entries.push(
        this.presentIncident(
          incident,
          revisionInfo.latest,
          revisionInfo.count,
          participant,
          oddilByParticipant.get(participant.id) ?? null,
          people,
          cipher,
        ),
      );
    }

    for (const tick of ticks) {
      const participant = participantsById.get(tick.participantId);

      if (participant === undefined || cipher === null) {
        continue;
      }

      entries.push(this.presentTick(tick, participant, oddilByParticipant.get(participant.id) ?? null, people, cipher));
    }

    entries.sort((left, right) => {
      const leftWhen = left.kind === 'incident' ? left.occurredAt : left.foundAt;
      const rightWhen = right.kind === 'incident' ? right.occurredAt : right.foundAt;

      return (
        rightWhen.localeCompare(leftWhen) ||
        right.createdAt.localeCompare(left.createdAt) ||
        right.id.localeCompare(left.id)
      );
    });

    const healthIncidentSharedEmailEnabled = await this.campEmails.isEnabled(camp.id, 'health_incident_shared');

    await this.audit.record(actor, {
      action: 'health_log.view',
      target: { type: 'turnus', id: turnus.id },
    });

    return {
      turnus: {
        id: turnus.id,
        campId: camp.id,
        campName: camp.name,
        name: turnus.name,
        startDate: turnus.startDate,
        endDate: turnus.endDate,
      },
      campHealthLogEnabled: camp.modules.includes('campHealthLog'),
      healthIncidentSharedEmailEnabled,
      entries,
    };
  }

  /**
   * Read the full immutable revision history of one Health incident (oldest first) for an admin with Health
   * read. Audits `health_log.view` targeting the Participant.
   * @param actor admin with Health read
   * @param incidentId Health incident id
   */
  public async listIncidentRevisions(actor: Actor, incidentId: string): Promise<HealthIncidentRevision[]> {
    const incident = await this.healthLog.getIncidentByIdOrThrow(incidentId);
    const revisions = await this.healthLog.listRevisions(incident.id);
    const people = await this.admins.listPeopleByIds([
      ...new Set(revisions.map(({ createdByAdminId }) => createdByAdminId)),
    ]);
    const cipher = revisions.length > 0 ? await this.encryption.cipher() : null;

    await this.audit.record(actor, {
      action: 'health_log.view',
      target: { type: 'participant', id: incident.participantId },
    });

    return revisions.map((revision) => {
      if (cipher === null) {
        throw new Error('Cipher unavailable for incident revision');
      }

      const payload = openHealthIncidentPayload(cipher, revision.encryptedPayload);

      return {
        id: revision.id,
        revisionNumber: revision.revisionNumber,
        occurredAt: payload.occurredAt,
        description: payload.description,
        procedure: payload.procedure,
        signature: payload.signature,
        guardianDescription: payload.guardianDescription,
        createdAt: revision.createdAt.toISOString(),
        createdBy: actorOf(revision.createdByAdminId, people),
      };
    });
  }

  /**
   * Create a new encrypted Health incident (revision 1) snapshotted to the given Turnus, optionally enqueueing
   * the calm portal-link notification email to both legal Guardians. Audited.
   * @param actor admin with Health write
   * @param turnusId Turnus id
   * @param body clinical text, optional Guardian wording, visibility and notification switches
   * @throws {NotFoundException} when the Turnus or Registered Participant in that Turnus does not exist
   */
  public async createIncident(actor: Actor, turnusId: string, body: CreateIncidentBody): Promise<HealthIncidentEntry> {
    const adminId = requireAdminId(actor);
    validateVisibility(body);

    const turnus = await this.turnusy.getByIdOrThrow(turnusId);

    if (body.notifyGuardians) {
      await this.requireNotificationAvailable(turnus.campId);
    }

    const { registration, participant } = await this.lockActiveParticipantForTurnus(turnus.id, body.participantId);

    if (body.id !== undefined) {
      const existing = await this.healthLog.getIncidentById(body.id);

      if (existing !== null) {
        if (existing.turnusId !== turnus.id || existing.participantId !== participant.id) {
          throw conflict('health_log_id_conflict', 'The Health incident id already belongs to another entry');
        }

        const revisions = await this.healthLog.listRevisions(existing.id);
        const latest = revisions.at(-1);

        if (latest === undefined) {
          throw new Error('Health incident has no revisions');
        }

        const cipher = await this.encryption.cipher();
        const people = await this.admins.listPeopleByIds([
          ...new Set(
            [existing.createdByAdminId, existing.cancelledByAdminId].filter((id): id is string => id !== null),
          ),
        ]);
        const oddilByParticipant = await this.loadOddilyForTurnus(turnus.id, [participant.id]);

        return this.presentIncident(
          existing,
          latest,
          revisions.length,
          participant,
          oddilByParticipant.get(participant.id) ?? null,
          people,
          cipher,
        );
      }
    }

    const cipher = await this.encryption.cipher();
    const now = this.clock.now();
    const occurredAt = new Date(body.occurredAt);
    const payload: StoredHealthIncidentPayload = {
      occurredAt: occurredAt.toISOString(),
      description: body.description,
      procedure: body.procedure,
      signature: body.signature,
      guardianDescription: body.guardianDescription,
    };

    const incident = await this.healthLog.createIncidentIfAbsent({
      ...(body.id === undefined ? {} : { id: body.id }),
      turnusId: turnus.id,
      participantId: participant.id,
      occurredAt,
      visibleToGuardians: body.visibleToGuardians,
      notifiedGuardiansAt: body.notifyGuardians ? now : null,
      createdAt: now,
      createdByAdminId: adminId,
    });

    if (incident === null) {
      throw conflict('health_log_id_conflict', 'The Health incident id is already in use');
    }

    const revision = await this.healthLog.createRevision({
      incidentId: incident.id,
      revisionNumber: 1,
      encryptedPayload: sealHealthIncidentPayload(cipher, payload),
      createdAt: now,
      createdByAdminId: adminId,
    });

    await this.audit.record(actor, {
      action: 'health_log.incident_create',
      target: { type: 'participant', id: participant.id },
      change: {
        before: null,
        after: {
          occurredAt: incident.occurredAt.toISOString(),
          revisionNumber: 1,
          visibleToGuardians: incident.visibleToGuardians,
          notifyGuardians: body.notifyGuardians,
        },
      },
      encryptedFields: changedHealthIncidentEncryptedFields(null, payload),
    });

    if (body.notifyGuardians) {
      await this.enqueueGuardianNotifications(registration.id, incident.id);
    }

    const people = await this.admins.listPeopleByIds([adminId]);
    const oddilByParticipant = await this.loadOddilyForTurnus(turnus.id, [participant.id]);

    return this.presentIncident(
      incident,
      revision,
      1,
      participant,
      oddilByParticipant.get(participant.id) ?? null,
      people,
      cipher,
    );
  }

  /**
   * Correct a non-cancelled Health incident by appending immutable `revision_number + 1` while preserving all
   * prior encrypted revisions. Audited.
   * @param actor admin with Health write
   * @param incidentId Health incident id
   * @param body updated clinical text, optional Guardian wording, visibility and notification switches
   * @throws {ConflictException} health_incident_cancelled when the incident was already soft-cancelled
   */
  public async correctIncident(
    actor: Actor,
    incidentId: string,
    body: CorrectIncidentBody,
  ): Promise<HealthIncidentEntry> {
    const adminId = requireAdminId(actor);
    validateVisibility(body);

    const { incident: existing, participant, registration } = await this.lockLiveIncident(incidentId);

    if (existing.cancelledAt !== null) {
      throw conflict('health_incident_cancelled', 'A cancelled Health incident cannot be corrected');
    }

    if (body.notifyGuardians) {
      const turnus = await this.turnusy.getByIdOrThrow(existing.turnusId);

      await this.requireNotificationAvailable(turnus.campId);
    }

    const revisions = await this.healthLog.listRevisions(existing.id);
    const latest = revisions.at(-1);

    if (latest === undefined) {
      throw new Error('Health incident has no revisions');
    }

    if (body.expectedRevisionNumber !== undefined && latest.revisionNumber !== body.expectedRevisionNumber) {
      throw conflict('health_incident_stale', 'The Health incident was updated by someone else');
    }

    const cipher = await this.encryption.cipher();
    const beforePayload = openHealthIncidentPayload(cipher, latest.encryptedPayload);
    const occurredAt = new Date(body.occurredAt);
    const afterPayload: StoredHealthIncidentPayload = {
      occurredAt: occurredAt.toISOString(),
      description: body.description,
      procedure: body.procedure,
      signature: body.signature,
      guardianDescription: body.guardianDescription,
    };
    const now = this.clock.now();
    const nextRevisionNumber = latest.revisionNumber + 1;

    const revision = await this.healthLog.createRevision({
      incidentId: existing.id,
      revisionNumber: nextRevisionNumber,
      encryptedPayload: sealHealthIncidentPayload(cipher, afterPayload),
      createdAt: now,
      createdByAdminId: adminId,
    });

    const updated = await this.healthLog.updateIncidentMetadata(existing.id, {
      occurredAt,
      visibleToGuardians: body.visibleToGuardians,
      ...(body.notifyGuardians ? { notifiedGuardiansAt: now } : {}),
    });

    await this.audit.record(actor, {
      action: 'health_log.incident_correct',
      target: { type: 'participant', id: existing.participantId },
      change: {
        before: {
          occurredAt: existing.occurredAt.toISOString(),
          revisionNumber: latest.revisionNumber,
          visibleToGuardians: existing.visibleToGuardians,
        },
        after: {
          occurredAt: updated.occurredAt.toISOString(),
          revisionNumber: nextRevisionNumber,
          visibleToGuardians: updated.visibleToGuardians,
          notifyGuardians: body.notifyGuardians,
        },
      },
      encryptedFields: changedHealthIncidentEncryptedFields(beforePayload, afterPayload),
    });

    if (body.notifyGuardians) {
      await this.enqueueGuardianNotifications(registration.id, updated.id);
    }

    const people = await this.admins.listPeopleByIds([
      ...new Set([updated.createdByAdminId, updated.cancelledByAdminId].filter((id): id is string => id !== null)),
    ]);
    const oddilByParticipant = await this.loadOddilyForTurnus(updated.turnusId, [participant.id]);

    return this.presentIncident(
      updated,
      revision,
      nextRevisionNumber,
      participant,
      oddilByParticipant.get(participant.id) ?? null,
      people,
      cipher,
    );
  }

  /**
   * Soft-cancel an erroneous Health incident with an encrypted reason, hiding it from Guardians immediately
   * while preserving the row and all encrypted revisions for clinical audit integrity. Audited.
   * @param actor admin with Health write
   * @param incidentId Health incident id
   * @param body cancellation reason
   * @throws {ConflictException} health_incident_cancelled when the incident was already soft-cancelled
   */
  public async cancelIncident(actor: Actor, incidentId: string, body: CancelBody): Promise<HealthIncidentEntry> {
    const adminId = requireAdminId(actor);
    const { incident: existing, participant } = await this.lockLiveIncident(incidentId);

    if (existing.cancelledAt !== null) {
      throw conflict('health_incident_cancelled', 'The Health incident is already cancelled');
    }

    const cipher = await this.encryption.cipher();
    const now = this.clock.now();
    const cancelled = await this.healthLog.cancelIncident(existing.id, {
      cancelledAt: now,
      cancelledByAdminId: adminId,
      encryptedCancelReason: cipher.encrypt(body.reason),
    });

    await this.audit.record(actor, {
      action: 'health_log.incident_cancel',
      target: { type: 'participant', id: existing.participantId },
      change: {
        before: { cancelledAt: null },
        after: { cancelledAt: now.toISOString() },
      },
      encryptedFields: ['cancelReason'],
    });

    const revisions = await this.healthLog.listRevisions(cancelled.id);
    const latest = revisions.at(-1);

    if (latest === undefined) {
      throw new Error('Health incident has no revisions');
    }

    const people = await this.admins.listPeopleByIds([...new Set([cancelled.createdByAdminId, adminId])]);
    const oddilByParticipant = await this.loadOddilyForTurnus(cancelled.turnusId, [participant.id]);

    return this.presentIncident(
      cancelled,
      latest,
      revisions.length,
      participant,
      oddilByParticipant.get(participant.id) ?? null,
      people,
      cipher,
    );
  }

  /**
   * Record an append-only Tick snapshotted to the Turnus, assigning the next sequential per-Participant number
   * under the Participant row lock so numbers never shift even if an earlier Tick is soft-cancelled. Audited.
   * @param actor admin with Health write
   * @param turnusId Turnus id
   * @param body Participant, body-map side and coordinates, removal status, found time and optional note
   * @throws {NotFoundException} when the Turnus or Registered Participant in that Turnus does not exist
   */
  public async createTick(actor: Actor, turnusId: string, body: CreateTickBody): Promise<ParticipantTickEntry> {
    const adminId = requireAdminId(actor);
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    // Lock Registration then Participant so concurrent Erasure/Move and Tick sequence assignment serialize cleanly.
    const { participant } = await this.lockActiveParticipantForTurnus(turnus.id, body.participantId);

    if (body.id !== undefined) {
      const existing = await this.healthLog.getTickById(body.id);

      if (existing !== null) {
        if (existing.turnusId !== turnus.id || existing.participantId !== participant.id) {
          throw conflict('health_log_id_conflict', 'The Tick id already belongs to another entry');
        }

        const cipher = await this.encryption.cipher();
        const people = await this.admins.listPeopleByIds([
          ...new Set([existing.foundByAdminId, existing.cancelledByAdminId].filter((id): id is string => id !== null)),
        ]);
        const oddilByParticipant = await this.loadOddilyForTurnus(turnus.id, [participant.id]);

        return this.presentTick(existing, participant, oddilByParticipant.get(participant.id) ?? null, people, cipher);
      }
    }

    const sequenceNumber = await this.healthLog.nextTickSequenceNumber(participant.id);
    const cipher = await this.encryption.cipher();
    const now = this.clock.now();
    const tick = await this.healthLog.createTickIfAbsent({
      ...(body.id === undefined ? {} : { id: body.id }),
      turnusId: turnus.id,
      participantId: participant.id,
      sequenceNumber,
      side: body.side,
      xPct: body.xPct,
      yPct: body.yPct,
      removalStatus: body.removalStatus,
      foundAt: new Date(body.foundAt),
      encryptedNote: body.note === null ? null : cipher.encrypt(body.note),
      foundByAdminId: adminId,
      createdAt: now,
    });

    if (tick === null) {
      throw conflict('health_log_id_conflict', 'The Tick id is already in use');
    }

    await this.audit.record(actor, {
      action: 'health_log.tick_create',
      target: { type: 'participant', id: participant.id },
      change: {
        before: null,
        after: {
          sequenceNumber: tick.sequenceNumber,
          side: tick.side,
          removalStatus: tick.removalStatus,
          foundAt: tick.foundAt.toISOString(),
        },
      },
      encryptedFields: body.note === null ? [] : ['note'],
    });

    const people = await this.admins.listPeopleByIds([adminId]);
    const oddilByParticipant = await this.loadOddilyForTurnus(turnus.id, [participant.id]);

    return this.presentTick(tick, participant, oddilByParticipant.get(participant.id) ?? null, people, cipher);
  }

  /**
   * Soft-cancel an erroneous Tick with an encrypted reason, preserving its sequence number and all clinical
   * fields unchanged. Audited.
   * @param actor admin with Health write
   * @param tickId Tick id
   * @param body cancellation reason
   * @throws {ConflictException} health_tick_cancelled when the Tick was already soft-cancelled
   */
  public async cancelTick(actor: Actor, tickId: string, body: CancelBody): Promise<ParticipantTickEntry> {
    const adminId = requireAdminId(actor);
    const initial = await this.healthLog.getTickByIdOrThrow(tickId);
    const participant = await this.registrations.getParticipantOrThrow(initial.participantId);
    const registration = await this.registrations.lockByIdOrThrow(participant.registrationId);

    if (registration.erasedAt !== null) {
      throw new NotFoundException();
    }

    const existing = await this.healthLog.lockTickByIdOrThrow(tickId);

    if (existing.cancelledAt !== null) {
      throw conflict('health_tick_cancelled', 'The Tick is already cancelled');
    }

    const cipher = await this.encryption.cipher();
    const now = this.clock.now();
    const cancelled = await this.healthLog.cancelTick(existing.id, {
      cancelledAt: now,
      cancelledByAdminId: adminId,
      encryptedCancelReason: cipher.encrypt(body.reason),
    });

    await this.audit.record(actor, {
      action: 'health_log.tick_cancel',
      target: { type: 'participant', id: existing.participantId },
      change: {
        before: { sequenceNumber: existing.sequenceNumber, cancelledAt: null },
        after: { sequenceNumber: cancelled.sequenceNumber, cancelledAt: now.toISOString() },
      },
      encryptedFields: ['cancelReason'],
    });

    const people = await this.admins.listPeopleByIds([...new Set([cancelled.foundByAdminId, adminId])]);
    const oddilByParticipant = await this.loadOddilyForTurnus(cancelled.turnusId, [participant.id]);

    return this.presentTick(cancelled, participant, oddilByParticipant.get(participant.id) ?? null, people, cipher);
  }

  /**
   * Send the calm `health_incident_shared` notification email to one legal Guardian from the background job,
   * linking straight to the portal and carrying strictly zero clinical text.
   * @param incidentId Health incident id
   * @param guardianId registration_guardians row id
   */
  public async sendIncidentSharedEmail(incidentId: string, guardianId: string): Promise<void> {
    const incident = await this.healthLog.getIncidentById(incidentId);

    if (incident === null || incident.cancelledAt !== null || !incident.visibleToGuardians) {
      return;
    }

    const participant = await this.registrations.getParticipantOrThrow(incident.participantId);
    const registration = await this.registrations.getByIdOrThrow(participant.registrationId);

    if (registration.erasedAt !== null) {
      return;
    }

    const recipientEmail = await this.registrations.getGuardianEmailById(registration.id, guardianId);

    if (recipientEmail === null) {
      return;
    }

    const turnus = await this.turnusy.getByIdOrThrow(incident.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('campHealthLog')) {
      return;
    }

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);

    await this.campEmails.send(turnus.campId, 'health_incident_shared', {
      values: { deti: `${participant.firstName} ${participant.lastName}`, turnus: turnus.name },
      to: [recipientEmail],
      actionHref: `${this.scheme}://${organisation.subdomain}.${this.domain}/portal/${registration.id}`,
    });
  }

  /**
   * Ensure both the Camp health log module and the `health_incident_shared` email type are enabled before
   * stamping `notifiedGuardiansAt` and queueing Guardian notification emails.
   * @param campId Camp id
   * @throws {BadRequestException} health_incident_notification_unavailable when either switch is off
   */
  private async requireNotificationAvailable(campId: string): Promise<void> {
    const camp = await this.camps.getByIdOrThrow(campId);

    if (
      !camp.modules.includes('campHealthLog') ||
      !(await this.campEmails.isEnabled(camp.id, 'health_incident_shared'))
    ) {
      throw badRequest(
        'health_incident_notification_unavailable',
        'Guardian notification is unavailable while the Camp health log module or notification email is disabled',
      );
    }
  }

  /**
   * Lock a Registration then its Participant (matching Erasure/Health record lock order) and verify the
   * Participant is Registered in the target Turnus and not erased.
   * @param turnusId Turnus id
   * @param participantId Participant id
   */
  private async lockActiveParticipantForTurnus(turnusId: string, participantId: string) {
    const initial = await this.registrations.getParticipantOrThrow(participantId);
    const registration = await this.registrations.lockByIdOrThrow(initial.registrationId);
    const participant = await this.registrations.lockParticipantOrThrow(participantId);

    if (registration.erasedAt !== null || registration.turnusId !== turnusId || participant.status !== 'registered') {
      throw new NotFoundException();
    }

    return { registration, participant };
  }

  /**
   * Lock a Health incident's Registration before locking the incident row itself so concurrent Erasure never
   * races or deadlocks with incident corrections or cancellations.
   * @param incidentId Health incident id
   */
  private async lockLiveIncident(incidentId: string) {
    const initial = await this.healthLog.getIncidentByIdOrThrow(incidentId);
    const participant = await this.registrations.getParticipantOrThrow(initial.participantId);
    const registration = await this.registrations.lockByIdOrThrow(participant.registrationId);

    if (registration.erasedAt !== null) {
      throw new NotFoundException();
    }

    const incident = await this.healthLog.lockIncidentByIdOrThrow(incidentId);

    return { incident, participant, registration };
  }

  /**
   * Enqueue one notification job per legal Guardian row id of a Registration (never access emails).
   * @param registrationId Registration id
   * @param incidentId Health incident id
   */
  private async enqueueGuardianNotifications(registrationId: string, incidentId: string): Promise<void> {
    const guardianIds = await this.registrations.listGuardianIds(registrationId);

    for (const guardianId of guardianIds) {
      this.jobs.enqueue(sendHealthIncidentSharedJob, {
        incidentId,
        guardianId,
      });
    }
  }

  /**
   * Resolve each Participant's Oddíl in a Turnus for display and search filtering.
   * @param turnusId Turnus id
   * @param participantIds Participant ids
   */
  private async loadOddilyForTurnus(
    turnusId: string,
    participantIds: readonly string[],
  ): Promise<Map<string, HealthLogOddil>> {
    if (participantIds.length === 0) {
      return new Map();
    }

    const oddilyList = await this.oddily.listByTurnus(turnusId);

    if (oddilyList.length === 0) {
      return new Map();
    }

    const oddilById = new Map(oddilyList.map((oddil) => [oddil.id, { id: oddil.id, name: oddil.name }]));
    const assignments = await this.oddily.listAssignmentsOf(participantIds);
    const result = new Map<string, HealthLogOddil>();

    for (const [participantId, oddilId] of assignments) {
      const oddil = oddilById.get(oddilId);

      if (oddil !== undefined) {
        result.set(participantId, oddil);
      }
    }

    return result;
  }

  /**
   * Shape one decrypted Health incident entry for the admin timeline.
   * @param incident incident header row
   * @param latest latest encrypted revision row
   * @param revisionCount total revision count
   * @param participant Participant entity
   * @param oddil Participant's Oddíl in this Turnus, if any
   * @param people resolved admin names by id
   * @param cipher Organisation cipher
   */
  private presentIncident(
    incident: HealthIncidentEntity,
    latest: HealthIncidentRevisionEntity,
    revisionCount: number,
    participant: ParticipantEntity,
    oddil: HealthLogOddil | null,
    people: ReadonlyMap<string, Person>,
    cipher: OrganisationCipher,
  ): HealthIncidentEntry {
    const payload = openHealthIncidentPayload(cipher, latest.encryptedPayload);

    return {
      kind: 'incident',
      id: incident.id,
      turnusId: incident.turnusId,
      participantId: incident.participantId,
      participantFirstName: participant.firstName,
      participantLastName: participant.lastName,
      oddil,
      occurredAt: incident.occurredAt.toISOString(),
      description: payload.description,
      procedure: payload.procedure,
      signature: payload.signature,
      guardianDescription: payload.guardianDescription,
      visibleToGuardians: incident.visibleToGuardians,
      notifiedGuardiansAt: incident.notifiedGuardiansAt?.toISOString() ?? null,
      revisionCount,
      cancelledAt: incident.cancelledAt?.toISOString() ?? null,
      cancelledBy: actorOf(incident.cancelledByAdminId, people),
      cancelReason: incident.encryptedCancelReason === null ? null : cipher.decrypt(incident.encryptedCancelReason),
      createdAt: incident.createdAt.toISOString(),
      createdBy: actorOf(incident.createdByAdminId, people),
    };
  }

  /**
   * Shape one decrypted Tick entry for the admin timeline.
   * @param tick Tick row
   * @param participant Participant entity
   * @param oddil Participant's Oddíl in this Turnus, if any
   * @param people resolved admin names by id
   * @param cipher Organisation cipher
   */
  private presentTick(
    tick: ParticipantTickEntity,
    participant: ParticipantEntity,
    oddil: HealthLogOddil | null,
    people: ReadonlyMap<string, Person>,
    cipher: OrganisationCipher,
  ): ParticipantTickEntry {
    return {
      kind: 'tick',
      id: tick.id,
      turnusId: tick.turnusId,
      participantId: tick.participantId,
      participantFirstName: participant.firstName,
      participantLastName: participant.lastName,
      oddil,
      sequenceNumber: tick.sequenceNumber,
      side: tick.side,
      xPct: tick.xPct,
      yPct: tick.yPct,
      removalStatus: tick.removalStatus,
      foundAt: tick.foundAt.toISOString(),
      note: tick.encryptedNote === null ? null : cipher.decrypt(tick.encryptedNote),
      foundBy: actorOf(tick.foundByAdminId, people),
      cancelledAt: tick.cancelledAt?.toISOString() ?? null,
      cancelledBy: actorOf(tick.cancelledByAdminId, people),
      cancelReason: tick.encryptedCancelReason === null ? null : cipher.decrypt(tick.encryptedCancelReason),
      createdAt: tick.createdAt.toISOString(),
    };
  }
}
