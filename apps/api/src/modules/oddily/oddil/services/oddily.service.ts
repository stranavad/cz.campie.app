import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import {
  ageOnStart,
  PARTICIPANT_GENDERS,
  type AssignParticipantBody,
  type AssignParticipantResponse,
  type AssignVedouciBody,
  type AssignVedouciResponse,
  type CreateOddilBody,
  type Oddil,
  type OddilBoard,
  type OddilErrorCode,
  type OddilNote,
  type OddilTurnusVedouci,
  type OddilVedouciSummary,
  type ParticipantGender,
  type ReorderOddilyBody,
  type SetParticipantFriendsBody,
  type SetParticipantFriendsResponse,
  type UpdateOddilBody,
  type UpdateOddilNoteBody,
} from '@repo/schema/oddily';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { OddilRepository } from '../../../../repositories/oddily/oddil/oddil.repository.ts';
import type { ParticipantEntity } from '../../../../repositories/registrations/participant/participant.entity.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { VedouciRepository } from '../../../../repositories/vedouci/vedouci/vedouci.repository.ts';
import { RegistrationFormService } from '../../../camps/registration-form/services/registration-form.service.ts';
import { ConsentSignatureService } from '../../../consents/signature/services/consent-signature.service.ts';

const GENDERS: ReadonlySet<string> = new Set(PARTICIPANT_GENDERS);

function genderOf(value: unknown): ParticipantGender | null {
  return typeof value === 'string' && GENDERS.has(value) ? (value as ParticipantGender) : null;
}

function campFriendOf(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();

  return trimmed === '' ? null : trimmed;
}

function refused(code: OddilErrorCode, message: string): BadRequestException {
  return new BadRequestException({ code, message });
}

@Injectable()
export class OddilyService {
  constructor(
    private readonly oddily: OddilRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly registrations: RegistrationRepository,
    private readonly vedouci: VedouciRepository,
    private readonly consentSignatures: ConsentSignatureService,
    private readonly registrationForms: RegistrationFormService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  /**
   * Load the Oddíly board for a Turnus: ordered Oddíly, active Registered Participants (with zero health
   * data, non-clinical Consent warning flag, active symmetric friend links and notes) and whether the
   * Camp's form collects gender.
   * @param turnusId Turnus id
   */
  public async getBoard(turnusId: string): Promise<OddilBoard> {
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const genderFieldEnabled = await this.registrationForms.isGenderEnabled(camp.id);
    const groups = await this.oddily.listByTurnus(turnusId);
    const active = await this.listActiveParticipants(turnusId);
    const activeIds = active.map(({ id }) => id);
    const activeSet = new Set(activeIds);

    const assignments = await this.oddily.listAssignmentsOf(activeIds);
    const notes = await this.oddily.listNotesOf(activeIds);
    const friendEdges = await this.oddily.listFriendEdgesOf(activeIds);
    const friendsByParticipant = new Map<string, string[]>();

    for (const id of activeIds) {
      friendsByParticipant.set(id, []);
    }

    for (const edge of friendEdges) {
      // Filter out edges touching Cancelled or otherwise non-active Participants without deleting history.
      if (!activeSet.has(edge.participantId) || !activeSet.has(edge.friendParticipantId)) {
        continue;
      }

      friendsByParticipant.get(edge.participantId)?.push(edge.friendParticipantId);
      friendsByParticipant.get(edge.friendParticipantId)?.push(edge.participantId);
    }

    const consentFlags = camp.modules.includes('consents')
      ? await this.consentSignatures.hasDeclinedOrMissingOf(camp.id, activeIds)
      : new Map<string, boolean>();
    const vedouciEnabled = camp.modules.includes('vedouci');
    const { byOddil, turnusVedouci } = vedouciEnabled
      ? await this.loadTurnusVedouci(turnusId)
      : { byOddil: new Map<string, OddilVedouciSummary[]>(), turnusVedouci: [] };

    return {
      turnusId,
      genderFieldEnabled,
      vedouciEnabled,
      oddily: groups.map((oddil) => oddil.toDto(byOddil.get(oddil.id) ?? [])),
      participants: active.map((participant) => {
        const noteRow = notes.get(participant.id);

        return {
          id: participant.id,
          registrationId: participant.registrationId,
          firstName: participant.firstName,
          lastName: participant.lastName,
          gender: genderOf(participant.answers.gender),
          ageOnStart: participant.birthDate === null ? null : ageOnStart(participant.birthDate, turnus.startDate),
          oddilId: assignments.get(participant.id) ?? null,
          campFriend: campFriendOf(participant.answers.campFriend),
          campFriendHandled: noteRow?.campFriendHandled ?? false,
          note: noteRow?.note ?? '',
          friendIds: (friendsByParticipant.get(participant.id) ?? []).toSorted(),
          hasDeclinedOrMissingConsent: consentFlags.get(participant.id) ?? false,
        };
      }),
      turnusVedouci,
    };
  }

  /**
   * Create an Oddíl at the end of a Turnus's list, audited.
   * @param actor who does it
   * @param turnusId Turnus id
   * @param body Oddíl name
   */
  public async create(actor: Actor, turnusId: string, body: CreateOddilBody): Promise<Oddil> {
    await this.lockTurnusOrThrow(turnusId);
    const existing = await this.oddily.listByTurnus(turnusId);
    const nextPosition = existing.length === 0 ? 0 : Math.max(...existing.map(({ position }) => position)) + 1;
    const created = await this.oddily.create({
      turnusId,
      name: body.name,
      position: nextPosition,
      createdAt: this.clock.now(),
    });

    await this.audit.record(actor, {
      action: 'oddil.create',
      target: { type: 'oddil', id: created.id },
      change: { before: null, after: { name: created.name, position: created.position } },
    });

    return created.toDto();
  }

  /**
   * Rename an Oddíl within a Turnus, audited.
   * @param actor who does it
   * @param turnusId Turnus id
   * @param oddilId Oddíl id
   * @param body new name
   */
  public async rename(actor: Actor, turnusId: string, oddilId: string, body: UpdateOddilBody): Promise<Oddil> {
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const before = await this.oddily.getByIdInTurnusOrThrow(turnusId, oddilId);
    const after = await this.oddily.rename(turnusId, oddilId, body.name);

    if (before.name !== after.name) {
      await this.audit.record(actor, {
        action: 'oddil.update',
        target: { type: 'oddil', id: oddilId },
        change: { before: { name: before.name }, after: { name: after.name } },
      });
    }

    const assignedVedouci = camp.modules.includes('vedouci')
      ? ((await this.loadTurnusVedouci(turnusId)).byOddil.get(after.id) ?? [])
      : [];

    return after.toDto(assignedVedouci);
  }

  /**
   * Reorder all Oddíly in a Turnus to match the given id sequence, audited.
   * @param actor who does it
   * @param turnusId Turnus id
   * @param body ordered Oddíl ids
   * @throws {BadRequestException} oddil_reorder_mismatch when ids do not match the Turnus's Oddíly exactly
   */
  public async reorder(actor: Actor, turnusId: string, body: ReorderOddilyBody): Promise<Oddil[]> {
    await this.lockTurnusOrThrow(turnusId);
    const existing = await this.oddily.listByTurnus(turnusId);
    const uniqueIds = new Set(body.oddilIds);
    const existingById = new Map(existing.map((oddil) => [oddil.id, oddil]));

    if (
      uniqueIds.size !== body.oddilIds.length ||
      uniqueIds.size !== existing.length ||
      body.oddilIds.some((id) => !existingById.has(id))
    ) {
      throw refused('oddil_reorder_mismatch', 'Ordered Oddíl ids must match the Turnus Oddíly exactly');
    }

    const beforeOrder = existing.map(({ id }) => id);
    const unchangedOrder = beforeOrder.every((id, index) => id === body.oddilIds[index]);

    if (!unchangedOrder) {
      await this.oddily.setPositions(turnusId, body.oddilIds);
      await this.audit.record(actor, {
        action: 'oddil.reorder',
        target: { type: 'turnus', id: turnusId },
        change: {
          before: { oddily: existing.map(({ name }) => name) },
          after: { oddily: body.oddilIds.map((id) => existingById.get(id)?.name ?? '') },
        },
      });
    }

    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const byOddil = camp.modules.includes('vedouci')
      ? (await this.loadTurnusVedouci(turnusId)).byOddil
      : new Map<string, OddilVedouciSummary[]>();

    return (await this.oddily.listByTurnus(turnusId)).map((oddil) => oddil.toDto(byOddil.get(oddil.id) ?? []));
  }

  /**
   * Delete an Oddíl within a Turnus, returning its members to Unassigned via cascade, audited.
   * @param actor who does it
   * @param turnusId Turnus id
   * @param oddilId Oddíl id
   */
  public async remove(actor: Actor, turnusId: string, oddilId: string): Promise<void> {
    await this.lockTurnusOrThrow(turnusId);
    const before = await this.oddily.getByIdInTurnusOrThrow(turnusId, oddilId);

    await this.oddily.remove(turnusId, oddilId);
    await this.audit.record(actor, {
      action: 'oddil.remove',
      target: { type: 'oddil', id: oddilId },
      change: { before: { name: before.name, position: before.position }, after: null },
    });
  }

  /**
   * Assign or unassign an active Participant in a Turnus, optionally moving directly linked active friends
   * together, audited per moved Participant.
   * @param actor who does it
   * @param turnusId Turnus id
   * @param participantId Participant id
   * @param body target Oddíl id (or null for Unassigned) and includeFriends toggle
   * @throws {NotFoundException} when the Participant is not active in the Turnus or the Oddíl is missing
   */
  public async assignParticipant(
    actor: Actor,
    turnusId: string,
    participantId: string,
    body: AssignParticipantBody,
  ): Promise<AssignParticipantResponse> {
    await this.turnusy.getByIdOrThrow(turnusId);
    const active = await this.listActiveParticipants(turnusId);
    const activeSet = new Set(active.map(({ id }) => id));

    if (!activeSet.has(participantId)) {
      throw new NotFoundException();
    }

    // Lock the target Oddíl FOR SHARE so a concurrent delete cannot race the assignment insert.
    const targetOddil =
      body.oddilId === null ? null : await this.oddily.getByIdInTurnusForShare(turnusId, body.oddilId);

    if (body.oddilId !== null && targetOddil === null) {
      throw new NotFoundException();
    }

    const groups = await this.oddily.listByTurnus(turnusId);
    const groupById = new Map(groups.map((oddil) => [oddil.id, oddil]));

    const targets = [participantId];

    if (body.includeFriends) {
      const edges = await this.oddily.listFriendEdgesOf([participantId]);

      for (const edge of edges) {
        const other = edge.participantId === participantId ? edge.friendParticipantId : edge.participantId;

        if (activeSet.has(other) && !targets.includes(other)) {
          targets.push(other);
        }
      }
    }

    const currentAssignments = await this.oddily.listAssignmentsOf(targets);
    const targetOddilName = targetOddil?.name ?? null;
    const now = this.clock.now();
    const movedParticipantIds: string[] = [];

    for (const targetId of targets) {
      const beforeOddilId = currentAssignments.get(targetId) ?? null;

      if (beforeOddilId === body.oddilId) {
        continue;
      }

      if (body.oddilId === null) {
        await this.oddily.removeAssignment(targetId);
      } else {
        await this.oddily.upsertAssignment(targetId, body.oddilId, now);
      }

      const beforeOddilName = beforeOddilId === null ? null : (groupById.get(beforeOddilId)?.name ?? null);

      await this.audit.record(actor, {
        action: 'oddil.assign_participant',
        target: { type: 'participant', id: targetId },
        change: { before: { oddil: beforeOddilName }, after: { oddil: targetOddilName } },
      });
      movedParticipantIds.push(targetId);
    }

    return { movedParticipantIds, oddilId: body.oddilId };
  }

  /**
   * Replace an active Participant's active Friend preferences within the Turnus (symmetric, canonical pairs),
   * silently dropping stale ids of Cancelled or Erased Participants from the same Turnus while leaving
   * historical edges untouched and omitting raw friend identities from the audit diff.
   * @param actor who does it
   * @param turnusId Turnus id
   * @param participantId Participant id
   * @param body friend Participant ids
   * @throws {NotFoundException} when the Participant is not active in the Turnus
   * @throws {BadRequestException} oddil_friend_invalid when any friend id is self, unknown or belongs to
   * another Turnus
   */
  public async setFriends(
    actor: Actor,
    turnusId: string,
    participantId: string,
    body: SetParticipantFriendsBody,
  ): Promise<SetParticipantFriendsResponse> {
    await this.turnusy.getByIdOrThrow(turnusId);
    const { allIds, activeIds } = await this.listTurnusParticipants(turnusId);

    if (!activeIds.has(participantId)) {
      throw new NotFoundException();
    }

    if (body.friendIds.some((id) => id === participantId || !allIds.has(id))) {
      throw refused('oddil_friend_invalid', 'Every friend must be another Participant of the same Turnus');
    }

    const nextIds = [...new Set(body.friendIds.filter((id) => activeIds.has(id)))].toSorted();

    const existingEdges = await this.oddily.listFriendEdgesOf([participantId]);
    const currentActive = new Set<string>();

    for (const edge of existingEdges) {
      const other = edge.participantId === participantId ? edge.friendParticipantId : edge.participantId;

      if (activeIds.has(other)) {
        currentActive.add(other);
      }
    }

    const nextSet = new Set(nextIds);
    const toAdd: [string, string][] = nextIds.filter((id) => !currentActive.has(id)).map((id) => [participantId, id]);
    const toRemove: [string, string][] = [...currentActive]
      .filter((id) => !nextSet.has(id))
      .map((id) => [participantId, id]);

    if (toRemove.length > 0) {
      await this.oddily.removeFriendPairs(toRemove);
    }

    if (toAdd.length > 0) {
      await this.oddily.addFriendPairs(toAdd, this.clock.now());
    }

    if (toAdd.length > 0 || toRemove.length > 0) {
      await this.audit.record(actor, {
        action: 'oddil.update_friends',
        target: { type: 'participant', id: participantId },
        change: {
          before: { friendCount: currentActive.size },
          after: { friendCount: nextIds.length },
        },
      });
    }

    return { participantId, friendIds: nextIds };
  }

  /**
   * Update an active Participant's private Oddíly note and/or campFriendHandled flag, audited without
   * recording raw note text in unencrypted audit diffs.
   * @param actor who does it
   * @param turnusId Turnus id
   * @param participantId Participant id
   * @param body note and/or campFriendHandled fields to update
   * @throws {NotFoundException} when the Participant is not active in the Turnus
   */
  public async updateNote(
    actor: Actor,
    turnusId: string,
    participantId: string,
    body: UpdateOddilNoteBody,
  ): Promise<OddilNote> {
    await this.turnusy.getByIdOrThrow(turnusId);
    const active = await this.listActiveParticipants(turnusId);

    if (!active.some(({ id }) => id === participantId)) {
      throw new NotFoundException();
    }

    const existing = await this.oddily.getNote(participantId);
    const beforeNote = existing?.note ?? '';
    const beforeHandled = existing?.campFriendHandled ?? false;
    const nextNote = body.note ?? beforeNote;
    const nextHandled = body.campFriendHandled ?? beforeHandled;

    if (nextNote !== beforeNote || nextHandled !== beforeHandled) {
      if (nextNote === '' && !nextHandled) {
        await this.oddily.removeNote(participantId);
      } else {
        await this.oddily.upsertNote(participantId, {
          note: nextNote,
          campFriendHandled: nextHandled,
          updatedAt: this.clock.now(),
        });
      }

      await this.audit.record(actor, {
        action: 'oddil.update_note',
        target: { type: 'participant', id: participantId },
        change: {
          before: { hasNote: beforeNote !== '', campFriendHandled: beforeHandled },
          after: { hasNote: nextNote !== '', campFriendHandled: nextHandled },
        },
      });
    }

    return { participantId, note: nextNote, campFriendHandled: nextHandled };
  }

  /**
   * Assign or unassign a Turnus-assigned Vedoucí to an Oddíl within the Turnus, audited.
   * Requires only Oddíly write permission; never requires Vedoucí read.
   * @param actor who makes the assignment
   * @param turnusId Turnus id
   * @param vedouciId Vedoucí id
   * @param body target Oddíl id (or null to unassign)
   * @throws {NotFoundException} when the Turnus or target Oddíl does not exist in the current Organisation
   * @throws {BadRequestException} oddil_vedouci_not_in_turnus when the Vedoucí is not assigned to this Turnus
   */
  public async assignVedouci(
    actor: Actor,
    turnusId: string,
    vedouciId: string,
    body: AssignVedouciBody,
  ): Promise<AssignVedouciResponse> {
    await this.lockTurnusOrThrow(turnusId);
    const turnusAssignment = await this.vedouci.getAssignment(vedouciId, turnusId);

    if (turnusAssignment === null) {
      throw refused('oddil_vedouci_not_in_turnus', 'Vedoucí must be assigned to this Turnus first');
    }

    const targetOddil =
      body.oddilId === null ? null : await this.oddily.getByIdInTurnusForShare(turnusId, body.oddilId);

    if (body.oddilId !== null && targetOddil === null) {
      throw new NotFoundException();
    }

    const current = await this.vedouci.getOddilAssignment(turnusId, vedouciId);
    const beforeOddilId = current?.oddilId ?? null;

    if (beforeOddilId !== body.oddilId) {
      const groups = await this.oddily.listByTurnus(turnusId);
      const groupById = new Map(groups.map((oddil) => [oddil.id, oddil]));

      if (body.oddilId === null) {
        await this.vedouci.removeOddilAssignment(turnusId, vedouciId);
      } else {
        await this.vedouci.upsertOddilAssignment(turnusId, vedouciId, body.oddilId, this.clock.now());
      }

      const beforeOddilName = beforeOddilId === null ? null : (groupById.get(beforeOddilId)?.name ?? null);
      const targetOddilName = targetOddil?.name ?? null;

      await this.audit.record(actor, {
        action: 'oddil.assign_vedouci',
        target: { type: 'vedouci', id: vedouciId },
        change: { before: { oddil: beforeOddilName }, after: { oddil: targetOddilName } },
      });
    }

    return { vedouciId, oddilId: body.oddilId };
  }

  /**
   * Load Turnus-assigned Vedoucí (minimal identity only) and group them by Oddíl for the board.
   * @param turnusId Turnus id
   */
  private async loadTurnusVedouci(turnusId: string): Promise<{
    byOddil: Map<string, OddilVedouciSummary[]>;
    turnusVedouci: OddilTurnusVedouci[];
  }> {
    const staff = await this.vedouci.listTurnusVedouciSummary(turnusId);
    const assignments = await this.vedouci.listOddilAssignmentsByTurnus(turnusId);
    const oddilByVedouci = new Map(assignments.map(({ vedouciId, oddilId }) => [vedouciId, oddilId]));
    const byOddil = new Map<string, OddilVedouciSummary[]>();

    const turnusVedouci = staff.map((person) => {
      const oddilId = oddilByVedouci.get(person.id) ?? null;

      if (oddilId !== null) {
        const bucket = byOddil.get(oddilId);

        if (bucket === undefined) {
          byOddil.set(oddilId, [person]);
        } else {
          bucket.push(person);
        }
      }

      return { ...person, oddilId };
    });

    return { byOddil, turnusVedouci };
  }

  /**
   * Lock a Turnus row for update until the unit of work ends so Oddíly mutations serialize per Turnus.
   * @param turnusId Turnus id
   * @throws {NotFoundException} when the Turnus does not exist in the current Organisation
   */
  private async lockTurnusOrThrow(turnusId: string): Promise<void> {
    const turnus = await this.turnusy.lockById(turnusId);

    if (turnus === null) {
      throw new NotFoundException();
    }
  }

  /**
   * List active (non-Cancelled, non-Erased) Participants of a Turnus sorted by Czech surname and first name.
   * @param turnusId Turnus id
   */
  private async listActiveParticipants(turnusId: string): Promise<ParticipantEntity[]> {
    return (await this.listTurnusParticipants(turnusId)).active;
  }

  /**
   * Load all Participant ids of a Turnus alongside its active (non-Cancelled, non-Erased) Participants.
   * @param turnusId Turnus id
   */
  private async listTurnusParticipants(turnusId: string): Promise<{
    allIds: ReadonlySet<string>;
    active: ParticipantEntity[];
    activeIds: ReadonlySet<string>;
  }> {
    const turnusRegistrations = await this.registrations.listByTurnus(turnusId);
    const liveRegistrationIds = new Set(
      turnusRegistrations.filter(({ erasedAt }) => erasedAt === null).map(({ id }) => id),
    );
    const allParticipants = await this.registrations.listParticipantsOf(turnusRegistrations.map(({ id }) => id));
    const active = allParticipants
      .filter(({ registrationId, status }) => liveRegistrationIds.has(registrationId) && status === 'registered')
      .toSorted(
        (one, other) =>
          one.lastName.localeCompare(other.lastName, 'cs') ||
          one.firstName.localeCompare(other.firstName, 'cs') ||
          one.id.localeCompare(other.id),
      );

    return {
      allIds: new Set(allParticipants.map(({ id }) => id)),
      active,
      activeIds: new Set(active.map(({ id }) => id)),
    };
  }
}
