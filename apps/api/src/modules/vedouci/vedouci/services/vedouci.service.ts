import { basename, extname } from 'node:path';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import type { FileLink } from '@repo/schema/files';
import { pragueDateOf } from '@repo/schema/shared';
import {
  canCarryoverVypis,
  MAX_VEDOUCI_DOCUMENT_NAME_LENGTH,
  MAX_VEDOUCI_FILE_BYTES,
  VEDOUCI_FILE_CONTENT_TYPES,
  vypisComplianceState,
  type CarryoverVedouciVypisBody,
  type CreateVedouciBody,
  type ListVedouciQuery,
  type RenameVedouciDocumentBody,
  type SetVedouciTurnusyBody,
  type SetVedouciTurnusyResponse,
  type UpdateVedouciBody,
  type UpdateVedouciVypisBody,
  type VedouciCampTurnus,
  type VedouciDetail,
  type VedouciDocument,
  type VedouciErrorCode,
  type VedouciRoster,
  type VedouciTurnusAssignment,
} from '@repo/schema/vedouci';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import type { FileUpload } from '../../../../core/files/file-upload.ts';
import { FileService } from '../../../../core/files/file.service.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { AdminRepository } from '../../../../repositories/admins/admin/admin.repository.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import type { TurnusEntity } from '../../../../repositories/camps/turnus/turnus.entity.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { OddilRepository } from '../../../../repositories/oddily/oddil/oddil.repository.ts';
import type { VedouciEntity } from '../../../../repositories/vedouci/vedouci/vedouci.entity.ts';
import {
  VedouciRepository,
  type VedouciDocumentRow,
  type VedouciTurnusRow,
} from '../../../../repositories/vedouci/vedouci/vedouci.repository.ts';

const VEDOUCI_FILE_LIMITS = { allow: VEDOUCI_FILE_CONTENT_TYPES, maxBytes: MAX_VEDOUCI_FILE_BYTES } as const;

function refused(code: VedouciErrorCode, message: string): BadRequestException {
  return new BadRequestException({ code, message });
}

function actorAdminId(actor: Actor): string | null {
  return actor.kind === 'admin' ? actor.identity : null;
}

function plainAuditFields(entity: VedouciEntity) {
  return {
    firstName: entity.firstName,
    lastName: entity.lastName,
    role: entity.role,
    birthDate: entity.birthDate,
    address: entity.address,
    email: entity.email,
    phone: entity.phone,
    bankAccount: entity.bankAccount,
  };
}

function defaultDocumentName(filename: string): string {
  const base = basename(filename, extname(filename)).trim() || basename(filename).trim();

  return (base === '' ? 'file' : base).slice(0, MAX_VEDOUCI_DOCUMENT_NAME_LENGTH);
}

function toCampTurnus(turnus: TurnusEntity): VedouciCampTurnus {
  return {
    id: turnus.id,
    name: turnus.name,
    startDate: turnus.startDate,
    endDate: turnus.endDate,
  };
}

@Injectable()
export class VedouciService {
  constructor(
    private readonly vedouci: VedouciRepository,
    private readonly camps: CampRepository,
    private readonly turnusy: TurnusRepository,
    private readonly oddily: OddilRepository,
    private readonly admins: AdminRepository,
    private readonly encryption: EncryptionService,
    private readonly files: FileService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  /**
   * List a Camp's Vedoucí roster, optionally filtered to one Turnus, without decrypting rodná čísla.
   * @param campId Camp id
   * @param query optional Turnus filter
   * @throws {NotFoundException} when the Camp does not exist or the filter Turnus does not belong to it
   */
  public async list(campId: string, query: ListVedouciQuery): Promise<VedouciRoster> {
    await this.camps.getByIdOrThrow(campId);
    const campTurnusy = await this.turnusy.listByCamp(campId);
    const turnusById = new Map(campTurnusy.map((turnus) => [turnus.id, turnus]));

    if (query.turnusId !== undefined && !turnusById.has(query.turnusId)) {
      throw new NotFoundException();
    }

    const all = (await this.vedouci.listByCamp(campId)).toSorted(
      (one, other) =>
        one.lastName.localeCompare(other.lastName, 'cs') ||
        one.firstName.localeCompare(other.firstName, 'cs') ||
        one.id.localeCompare(other.id),
    );
    const ids = all.map(({ id }) => id);
    const rawAssignments = await this.vedouci.listAssignmentsOf(ids);
    const documents = await this.vedouci.listDocumentsOf(ids);
    const documentCounts = new Map<string, number>();

    for (const doc of documents) {
      documentCounts.set(doc.vedouciId, (documentCounts.get(doc.vedouciId) ?? 0) + 1);
    }

    const presentedAssignments = await this.presentAssignments(rawAssignments, turnusById);
    const assignmentsByVedouci = new Map<string, VedouciTurnusAssignment[]>();

    for (const assignment of presentedAssignments) {
      const bucket = assignmentsByVedouci.get(assignment.vedouciId);

      if (bucket === undefined) {
        assignmentsByVedouci.set(assignment.vedouciId, [assignment.dto]);
      } else {
        bucket.push(assignment.dto);
      }
    }

    const filtered =
      query.turnusId === undefined
        ? all
        : all.filter((person) =>
            (assignmentsByVedouci.get(person.id) ?? []).some((assignment) => assignment.turnusId === query.turnusId),
          );

    return {
      campId,
      turnusy: campTurnusy.map(toCampTurnus),
      vedouci: filtered.map((person) => ({
        id: person.id,
        campId: person.campId,
        firstName: person.firstName,
        lastName: person.lastName,
        role: person.role,
        birthDate: person.birthDate,
        hasBirthNumber: person.encryptedBirthNumber !== null,
        email: person.email,
        phone: person.phone,
        documentCount: documentCounts.get(person.id) ?? 0,
        turnusAssignments: assignmentsByVedouci.get(person.id) ?? [],
        createdAt: person.createdAt.toISOString(),
        updatedAt: person.updatedAt.toISOString(),
      })),
    };
  }

  /**
   * Load full details of a Vedoucí, auditing any read of an encrypted rodné číslo.
   * @param actor who reads the record
   * @param vedouciId Vedoucí id
   */
  public async get(actor: Actor, vedouciId: string): Promise<VedouciDetail> {
    const entity = await this.vedouci.getByIdOrThrow(vedouciId);

    if (entity.encryptedBirthNumber !== null) {
      await this.audit.record(actor, {
        action: 'vedouci.view_birth_number',
        target: { type: 'vedouci', id: entity.id },
        encryptedFields: ['birthNumber'],
      });
    }

    return this.presentDetail(entity);
  }

  /**
   * Create a Vedoucí in a Camp with optional initial Turnus assignments, audited.
   * @param actor who creates the record
   * @param campId Camp id
   * @param body Vedoucí fields and optional Turnus ids
   * @throws {BadRequestException} vedouci_turnus_mismatch when any Turnus does not belong to the Camp
   */
  public async create(actor: Actor, campId: string, body: CreateVedouciBody): Promise<VedouciDetail> {
    await this.camps.getByIdOrThrow(campId);
    const campTurnusy = await this.turnusy.listByCamp(campId);
    const turnusById = new Map(campTurnusy.map((turnus) => [turnus.id, turnus]));
    const uniqueTurnusIds = [...new Set(body.turnusIds)];

    if (uniqueTurnusIds.some((id) => !turnusById.has(id))) {
      throw refused('vedouci_turnus_mismatch', 'Every Turnus must belong to the same Camp');
    }

    const cipher = body.birthNumber === null ? null : await this.encryption.cipher();
    const now = this.clock.now();
    const created = await this.vedouci.create(
      campId,
      {
        firstName: body.firstName,
        lastName: body.lastName,
        role: body.role,
        birthDate: body.birthDate,
        encryptedBirthNumber: body.birthNumber === null || cipher === null ? null : cipher.encrypt(body.birthNumber),
        address: body.address,
        email: body.email,
        phone: body.phone,
        bankAccount: body.bankAccount,
      },
      now,
    );

    if (uniqueTurnusIds.length > 0) {
      await this.vedouci.addTurnusAssignments(created.id, uniqueTurnusIds);
    }

    await this.audit.record(actor, {
      action: 'vedouci.create',
      target: { type: 'vedouci', id: created.id },
      change: {
        before: null,
        after: {
          ...plainAuditFields(created),
          turnusy: uniqueTurnusIds.map((id) => turnusById.get(id)?.name ?? ''),
        },
      },
      encryptedFields: body.birthNumber !== null ? ['birthNumber'] : [],
    });

    return this.presentDetail(created);
  }

  /**
   * Update a Vedoucí's personal and contact fields (partial patch), re-encrypting rodné číslo only when
   * explicitly provided and changed.
   * @param actor who updates the record
   * @param vedouciId Vedoucí id
   * @param body fields to update
   */
  public async update(actor: Actor, vedouciId: string, body: UpdateVedouciBody): Promise<VedouciDetail> {
    const before = await this.vedouci.lockByIdOrThrow(vedouciId);
    const birthNumberProvided = body.birthNumber !== undefined;
    const needsCipher = birthNumberProvided && (before.encryptedBirthNumber !== null || body.birthNumber !== null);
    const cipher = needsCipher ? await this.encryption.cipher() : null;
    const beforeBirthNumber =
      before.encryptedBirthNumber === null || cipher === null ? null : cipher.decrypt(before.encryptedBirthNumber);
    const birthNumberChanged = birthNumberProvided && beforeBirthNumber !== body.birthNumber;
    const nextEncryptedBirthNumber = birthNumberChanged
      ? body.birthNumber === null || body.birthNumber === undefined || cipher === null
        ? null
        : cipher.encrypt(body.birthNumber)
      : before.encryptedBirthNumber;

    const after = await this.vedouci.update(
      vedouciId,
      {
        firstName: body.firstName ?? before.firstName,
        lastName: body.lastName ?? before.lastName,
        role: body.role === undefined ? before.role : body.role,
        birthDate: body.birthDate === undefined ? before.birthDate : body.birthDate,
        encryptedBirthNumber: nextEncryptedBirthNumber,
        address: body.address === undefined ? before.address : body.address,
        email: body.email === undefined ? before.email : body.email,
        phone: body.phone === undefined ? before.phone : body.phone,
        bankAccount: body.bankAccount === undefined ? before.bankAccount : body.bankAccount,
      },
      this.clock.now(),
    );

    const beforePlain = plainAuditFields(before);
    const afterPlain = plainAuditFields(after);
    const plainChanged = Object.entries(beforePlain).some(
      ([key, value]) => afterPlain[key as keyof typeof afterPlain] !== value,
    );

    if (plainChanged || birthNumberChanged) {
      await this.audit.record(actor, {
        action: 'vedouci.update',
        target: { type: 'vedouci', id: vedouciId },
        change: { before: beforePlain, after: afterPlain },
        encryptedFields: birthNumberChanged ? ['birthNumber'] : [],
      });
    }

    if (!birthNumberProvided && after.encryptedBirthNumber !== null) {
      await this.audit.record(actor, {
        action: 'vedouci.view_birth_number',
        target: { type: 'vedouci', id: vedouciId },
        encryptedFields: ['birthNumber'],
      });
    }

    return this.presentDetail(after);
  }

  /**
   * Hard-delete a Vedoucí together with all Leader documents and výpis scan files via FileService, scrub
   * personal data from prior audit entries, and record the deletion without personal data.
   * @param actor who deletes the record
   * @param vedouciId Vedoucí id
   */
  public async remove(actor: Actor, vedouciId: string): Promise<void> {
    await this.vedouci.lockByIdOrThrow(vedouciId);
    const assignments = await this.vedouci.listAssignmentsOf([vedouciId]);
    const documents = await this.vedouci.listDocumentsOf([vedouciId]);

    // Collect every file id before cascading deletes so zero objects are orphaned in storage.
    const fileIds = [
      ...new Set([
        ...assignments.flatMap(({ vypisFileId }) => (vypisFileId === null ? [] : [vypisFileId])),
        ...documents.map(({ fileId }) => fileId),
      ]),
    ];

    await this.vedouci.remove(vedouciId);

    for (const fileId of fileIds) {
      await this.files.remove(fileId);
    }

    // Scrub personal data from prior audit entries for this Vedoucí so none lingers after hard deletion.
    await this.vedouci.scrubAuditEntries(vedouciId);

    await this.audit.record(actor, {
      action: 'vedouci.remove',
      target: { type: 'vedouci', id: vedouciId },
    });
  }

  /**
   * Replace which Turnusy of the Camp a Vedoucí works at. Removed Turnus assignments cascade their Oddíl
   * assignments and delete any attached výpis scans through FileService.
   * @param actor who makes the change
   * @param vedouciId Vedoucí id
   * @param body Turnus ids to keep assigned
   * @throws {BadRequestException} vedouci_turnus_mismatch when any Turnus does not belong to the Camp
   */
  public async setTurnusy(
    actor: Actor,
    vedouciId: string,
    body: SetVedouciTurnusyBody,
  ): Promise<SetVedouciTurnusyResponse> {
    const entity = await this.vedouci.lockByIdOrThrow(vedouciId);
    const campTurnusy = await this.turnusy.listByCamp(entity.campId);
    const turnusById = new Map(campTurnusy.map((turnus) => [turnus.id, turnus]));
    const nextIds = [...new Set(body.turnusIds)];

    if (nextIds.some((id) => !turnusById.has(id))) {
      throw refused('vedouci_turnus_mismatch', 'Every Turnus must belong to the same Camp');
    }

    const existing = await this.vedouci.listAssignmentsOf([vedouciId]);
    const existingIds = new Set(existing.map(({ turnusId }) => turnusId));
    const nextSet = new Set(nextIds);
    const toAdd = nextIds.filter((id) => !existingIds.has(id));
    const removedRows = existing.filter(({ turnusId }) => !nextSet.has(turnusId));
    const toRemove = removedRows.map(({ turnusId }) => turnusId);
    const removedFileIds = removedRows.flatMap(({ vypisFileId }) => (vypisFileId === null ? [] : [vypisFileId]));

    if (toRemove.length > 0) {
      await this.vedouci.removeTurnusAssignments(vedouciId, toRemove);

      for (const fileId of removedFileIds) {
        await this.files.remove(fileId);
      }
    }

    if (toAdd.length > 0) {
      await this.vedouci.addTurnusAssignments(vedouciId, toAdd);
    }

    if (toAdd.length > 0 || toRemove.length > 0) {
      const sortNames = (ids: readonly string[]) =>
        ids
          .map((id) => turnusById.get(id))
          .filter((turnus): turnus is TurnusEntity => turnus !== undefined)
          .toSorted(
            (one, other) => one.startDate.localeCompare(other.startDate) || one.name.localeCompare(other.name, 'cs'),
          )
          .map(({ name }) => name);

      await this.audit.record(actor, {
        action: 'vedouci.update_turnusy',
        target: { type: 'vedouci', id: vedouciId },
        change: {
          before: { turnusy: sortNames([...existingIds]) },
          after: { turnusy: sortNames(nextIds) },
        },
      });
    }

    const updatedAssignments = await this.vedouci.listAssignmentsOf([vedouciId]);

    return (await this.presentAssignments(updatedAssignments, turnusById)).map(({ dto }) => dto);
  }

  /**
   * Record or clear a Vedoucí's 2027 výpis verification or statutory exemption for a Turnus, audited.
   * @param actor who records the verification
   * @param vedouciId Vedoucí id
   * @param turnusId Turnus id
   * @param body status and optional issueDate
   * @throws {BadRequestException} vedouci_vypis_issue_date_required when status is verified without an issueDate
   * @throws {BadRequestException} vedouci_vypis_issue_date_not_allowed when an issueDate is given for a non-verified status
   * @throws {BadRequestException} vedouci_vypis_issue_date_in_future when issueDate is after today in Prague
   */
  public async updateVypis(
    actor: Actor,
    vedouciId: string,
    turnusId: string,
    body: UpdateVedouciVypisBody,
  ): Promise<VedouciTurnusAssignment> {
    await this.vedouci.lockByIdOrThrow(vedouciId);
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const before = await this.vedouci.getAssignmentOrThrow(vedouciId, turnusId);
    const now = this.clock.now();

    if (body.status === 'verified' && body.issueDate === null) {
      throw refused('vedouci_vypis_issue_date_required', 'A verified výpis requires an issue date');
    }

    if (body.status !== 'verified' && body.issueDate !== null) {
      throw refused('vedouci_vypis_issue_date_not_allowed', 'An issue date is only allowed when status is verified');
    }

    if (body.status === 'verified' && body.issueDate !== null && body.issueDate > pragueDateOf(now)) {
      throw refused('vedouci_vypis_issue_date_in_future', 'A výpis issue date cannot be in the future');
    }

    const isMissing = body.status === 'missing';
    const isVerified = body.status === 'verified';
    const nextIssueDate = isVerified ? body.issueDate : null;
    const clearScan = !isVerified && before.vypisFileId !== null;
    const oldFileId = clearScan ? before.vypisFileId : null;

    const updated = await this.vedouci.updateVypis(vedouciId, turnusId, {
      vypisStatus: body.status,
      vypisIssueDate: nextIssueDate,
      vypisCheckedAt: isMissing ? null : now,
      vypisCheckedByAdminId: isMissing ? null : actorAdminId(actor),
      ...(clearScan ? { vypisFileId: null } : {}),
    });

    if (oldFileId !== null) {
      await this.files.remove(oldFileId);
    }

    await this.audit.record(actor, {
      action: 'vedouci.update_vypis',
      target: { type: 'vedouci', id: vedouciId },
      change: {
        before: {
          turnus: turnus.name,
          vypisStatus: before.vypisStatus,
          vypisIssueDate: before.vypisIssueDate,
          hasScan: before.vypisFileId !== null,
        },
        after: {
          turnus: turnus.name,
          vypisStatus: updated.vypisStatus,
          vypisIssueDate: updated.vypisIssueDate,
          hasScan: updated.vypisFileId !== null,
        },
      },
    });

    return this.presentSingleAssignment(updated, turnus);
  }

  /**
   * Upload or replace the optional encrypted výpis scan for a Vedoucí's Turnus assignment, audited.
   * @param actor who uploads the scan
   * @param vedouciId Vedoucí id
   * @param turnusId Turnus id
   * @param upload uploaded file
   */
  public async uploadVypisScan(
    actor: Actor,
    vedouciId: string,
    turnusId: string,
    upload: FileUpload,
  ): Promise<VedouciTurnusAssignment> {
    await this.vedouci.lockByIdOrThrow(vedouciId);
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const before = await this.vedouci.getAssignmentOrThrow(vedouciId, turnusId);
    const newFileId = await this.files.store(upload, VEDOUCI_FILE_LIMITS);
    const updated = await this.vedouci.setVypisFile(vedouciId, turnusId, newFileId);

    if (before.vypisFileId !== null) {
      await this.files.remove(before.vypisFileId);
    }

    await this.audit.record(actor, {
      action: 'vedouci.upload_vypis_scan',
      target: { type: 'vedouci', id: vedouciId },
      change: {
        before: { turnus: turnus.name, hasScan: before.vypisFileId !== null },
        after: { turnus: turnus.name, hasScan: true },
      },
    });

    return this.presentSingleAssignment(updated, turnus);
  }

  /**
   * Issue a short-lived download link for a Turnus assignment's encrypted výpis scan, audited.
   * @param actor who views the scan
   * @param vedouciId Vedoucí id
   * @param turnusId Turnus id
   * @throws {NotFoundException} vedouci_vypis_scan_missing when no scan is attached
   */
  public async getVypisScanLink(actor: Actor, vedouciId: string, turnusId: string): Promise<FileLink> {
    await this.vedouci.getByIdOrThrow(vedouciId);
    const assignment = await this.vedouci.getAssignmentOrThrow(vedouciId, turnusId);

    if (assignment.vypisFileId === null) {
      const code: VedouciErrorCode = 'vedouci_vypis_scan_missing';

      throw new NotFoundException({ code, message: 'No výpis scan is attached to this Turnus assignment' });
    }

    const turnus = await this.turnusy.getByIdOrThrow(turnusId);

    await this.audit.record(actor, {
      action: 'vedouci.view_vypis_scan',
      target: { type: 'vedouci', id: vedouciId },
      change: { before: null, after: { turnus: turnus.name } },
    });

    return this.files.link(assignment.vypisFileId);
  }

  /**
   * Remove the optional encrypted výpis scan from a Turnus assignment while keeping its verification metadata.
   * @param actor who removes the scan
   * @param vedouciId Vedoucí id
   * @param turnusId Turnus id
   * @throws {NotFoundException} vedouci_vypis_scan_missing when no scan is attached
   */
  public async deleteVypisScan(actor: Actor, vedouciId: string, turnusId: string): Promise<VedouciTurnusAssignment> {
    await this.vedouci.lockByIdOrThrow(vedouciId);
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const before = await this.vedouci.getAssignmentOrThrow(vedouciId, turnusId);

    if (before.vypisFileId === null) {
      const code: VedouciErrorCode = 'vedouci_vypis_scan_missing';

      throw new NotFoundException({ code, message: 'No výpis scan is attached to this Turnus assignment' });
    }

    const updated = await this.vedouci.setVypisFile(vedouciId, turnusId, null);

    await this.files.remove(before.vypisFileId);
    await this.audit.record(actor, {
      action: 'vedouci.remove_vypis_scan',
      target: { type: 'vedouci', id: vedouciId },
      change: {
        before: { turnus: turnus.name, hasScan: true },
        after: { turnus: turnus.name, hasScan: false },
      },
    });

    return this.presentSingleAssignment(updated, turnus);
  }

  /**
   * Carry over a valid výpis verification or statutory exemption from another Turnus of the same Vedoucí,
   * duplicating any encrypted scan via FileService.copy() into an independent stored object.
   * @param actor who performs the carryover
   * @param vedouciId Vedoucí id
   * @param turnusId target Turnus id
   * @param body optional sourceTurnusId
   * @throws {BadRequestException} vedouci_vypis_carryover_unavailable when no eligible source exists
   */
  public async carryoverVypis(
    actor: Actor,
    vedouciId: string,
    turnusId: string,
    body: CarryoverVedouciVypisBody,
  ): Promise<VedouciTurnusAssignment> {
    const entity = await this.vedouci.lockByIdOrThrow(vedouciId);
    const campTurnusy = await this.turnusy.listByCamp(entity.campId);
    const turnusById = new Map(campTurnusy.map((turnus) => [turnus.id, turnus]));
    const targetTurnus = turnusById.get(turnusId);

    if (targetTurnus === undefined) {
      throw new NotFoundException();
    }

    const assignments = await this.vedouci.listAssignmentsOf([vedouciId]);
    const target = assignments.find((row) => row.turnusId === turnusId);

    if (target === undefined) {
      throw new NotFoundException();
    }

    const eligible = assignments
      .filter((row) => {
        if (row.turnusId === turnusId) {
          return false;
        }

        if (body.sourceTurnusId !== undefined && row.turnusId !== body.sourceTurnusId) {
          return false;
        }

        return canCarryoverVypis({ status: row.vypisStatus, issueDate: row.vypisIssueDate }, targetTurnus.startDate);
      })
      .toSorted((one, other) => {
        const oneStart = turnusById.get(one.turnusId)?.startDate ?? '';
        const otherStart = turnusById.get(other.turnusId)?.startDate ?? '';

        return otherStart.localeCompare(oneStart);
      });

    const source = eligible[0];

    if (source === undefined) {
      throw refused(
        'vedouci_vypis_carryover_unavailable',
        'No eligible výpis verification or exemption is available to carry over to this Turnus',
      );
    }

    const sourceTurnus = turnusById.get(source.turnusId);
    const copiedFileId = source.vypisFileId === null ? null : await this.files.copy(source.vypisFileId);
    const previousTargetFileId = target.vypisFileId;

    const updated = await this.vedouci.updateVypis(vedouciId, turnusId, {
      vypisStatus: source.vypisStatus,
      vypisIssueDate: source.vypisIssueDate,
      vypisCheckedAt: this.clock.now(),
      vypisCheckedByAdminId: actorAdminId(actor),
      vypisFileId: copiedFileId,
    });

    if (previousTargetFileId !== null) {
      await this.files.remove(previousTargetFileId);
    }

    await this.audit.record(actor, {
      action: 'vedouci.carryover_vypis',
      target: { type: 'vedouci', id: vedouciId },
      change: {
        before: {
          turnus: targetTurnus.name,
          vypisStatus: target.vypisStatus,
          vypisIssueDate: target.vypisIssueDate,
        },
        after: {
          turnus: targetTurnus.name,
          sourceTurnus: sourceTurnus?.name ?? '',
          vypisStatus: updated.vypisStatus,
          vypisIssueDate: updated.vypisIssueDate,
          copiedScan: copiedFileId !== null,
        },
      },
    });

    return this.presentSingleAssignment(updated, targetTurnus);
  }

  /**
   * Upload an encrypted Leader document for a Vedoucí, defaulting the display name to the filename without extension.
   * @param actor who uploads the document
   * @param vedouciId Vedoucí id
   * @param upload uploaded file
   */
  public async uploadDocument(actor: Actor, vedouciId: string, upload: FileUpload): Promise<VedouciDocument> {
    await this.vedouci.lockByIdOrThrow(vedouciId);
    const fileId = await this.files.store(upload, VEDOUCI_FILE_LIMITS);
    const name = defaultDocumentName(upload.name);
    const created = await this.vedouci.createDocument({
      vedouciId,
      name,
      fileId,
      createdAt: this.clock.now(),
    });

    await this.audit.record(actor, {
      action: 'vedouci_document.create',
      target: { type: 'vedouci', id: vedouciId },
      change: { before: null, after: { name: created.name } },
    });

    return this.presentDocument(created);
  }

  /**
   * Rename a Leader document, audited.
   * @param actor who renames the document
   * @param vedouciId Vedoucí id
   * @param documentId Leader document id
   * @param body new display name
   */
  public async renameDocument(
    actor: Actor,
    vedouciId: string,
    documentId: string,
    body: RenameVedouciDocumentBody,
  ): Promise<VedouciDocument> {
    await this.vedouci.lockByIdOrThrow(vedouciId);
    const before = await this.vedouci.getDocumentOrThrow(vedouciId, documentId);
    const after = await this.vedouci.renameDocument(vedouciId, documentId, body.name);

    if (before.name !== after.name) {
      await this.audit.record(actor, {
        action: 'vedouci_document.rename',
        target: { type: 'vedouci', id: vedouciId },
        change: { before: { name: before.name }, after: { name: after.name } },
      });
    }

    return this.presentDocument(after);
  }

  /**
   * Issue a short-lived download link for an encrypted Leader document, audited.
   * @param actor who opens the document
   * @param vedouciId Vedoucí id
   * @param documentId Leader document id
   */
  public async getDocumentLink(actor: Actor, vedouciId: string, documentId: string): Promise<FileLink> {
    await this.vedouci.getByIdOrThrow(vedouciId);
    const doc = await this.vedouci.getDocumentOrThrow(vedouciId, documentId);

    await this.audit.record(actor, {
      action: 'vedouci_document.view',
      target: { type: 'vedouci', id: vedouciId },
      change: { before: null, after: { name: doc.name } },
    });

    return this.files.link(doc.fileId);
  }

  /**
   * Hard-delete a Leader document and immediately remove its stored object via FileService, audited.
   * @param actor who deletes the document
   * @param vedouciId Vedoucí id
   * @param documentId Leader document id
   */
  public async removeDocument(actor: Actor, vedouciId: string, documentId: string): Promise<void> {
    await this.vedouci.lockByIdOrThrow(vedouciId);
    const removed = await this.vedouci.removeDocument(vedouciId, documentId);

    await this.files.remove(removed.fileId);
    await this.audit.record(actor, {
      action: 'vedouci_document.remove',
      target: { type: 'vedouci', id: vedouciId },
      change: { before: { name: removed.name }, after: null },
    });
  }

  /**
   * Present a full Vedoucí detail DTO including decrypted rodné číslo, Turnus assignments and Leader documents.
   * @param entity Vedoucí entity
   */
  private async presentDetail(entity: VedouciEntity): Promise<VedouciDetail> {
    const campTurnusy = await this.turnusy.listByCamp(entity.campId);
    const turnusById = new Map(campTurnusy.map((turnus) => [turnus.id, turnus]));
    const rawAssignments = await this.vedouci.listAssignmentsOf([entity.id]);
    const presentedAssignments = await this.presentAssignments(rawAssignments, turnusById);
    const rawDocuments = await this.vedouci.listDocumentsOf([entity.id]);
    const documents = await this.presentDocuments(rawDocuments);
    const birthNumber =
      entity.encryptedBirthNumber === null
        ? null
        : (await this.encryption.cipher()).decrypt(entity.encryptedBirthNumber);

    return {
      id: entity.id,
      campId: entity.campId,
      firstName: entity.firstName,
      lastName: entity.lastName,
      role: entity.role,
      birthDate: entity.birthDate,
      birthNumber,
      address: entity.address,
      email: entity.email,
      phone: entity.phone,
      bankAccount: entity.bankAccount,
      turnusAssignments: presentedAssignments.map(({ dto }) => dto),
      documents,
      campTurnusy: campTurnusy.map(toCampTurnus),
      createdAt: entity.createdAt.toISOString(),
      updatedAt: entity.updatedAt.toISOString(),
    };
  }

  /**
   * Present one Turnus assignment DTO.
   * @param row Turnus assignment row
   * @param turnus its Turnus entity
   */
  private async presentSingleAssignment(row: VedouciTurnusRow, turnus: TurnusEntity): Promise<VedouciTurnusAssignment> {
    const [presented] = await this.presentAssignments([row], new Map([[turnus.id, turnus]]));

    if (presented === undefined) {
      throw new NotFoundException();
    }

    return presented.dto;
  }

  /**
   * Present Turnus assignments with compliance state, Oddíl badge, checker name and scan metadata.
   * @param rows Turnus assignment rows
   * @param turnusById Camp Turnusy keyed by id
   */
  private async presentAssignments(
    rows: readonly VedouciTurnusRow[],
    turnusById: ReadonlyMap<string, TurnusEntity>,
  ): Promise<{ vedouciId: string; dto: VedouciTurnusAssignment }[]> {
    if (rows.length === 0) {
      return [];
    }

    const vedouciIds = [...new Set(rows.map(({ vedouciId }) => vedouciId))];
    const turnusIds = [...new Set(rows.map(({ turnusId }) => turnusId))];
    const checkerIds = [
      ...new Set(
        rows.flatMap(({ vypisCheckedByAdminId }) => (vypisCheckedByAdminId === null ? [] : [vypisCheckedByAdminId])),
      ),
    ];
    const scanFileIds = [...new Set(rows.flatMap(({ vypisFileId }) => (vypisFileId === null ? [] : [vypisFileId])))];

    const checkers = await this.admins.listPeopleByIds(checkerIds);
    const scanFiles = await this.files.describe(scanFileIds);
    const oddilAssignments = await this.vedouci.listOddilAssignmentsOfVedouci(vedouciIds);
    const allOddily = await this.oddily.listByTurnusIds(turnusIds);

    const oddilById = new Map(allOddily.map((oddil) => [oddil.id, oddil]));
    const oddilByAssignment = new Map<string, { id: string; name: string }>();

    for (const assignment of oddilAssignments) {
      const oddil = oddilById.get(assignment.oddilId);

      if (oddil !== undefined) {
        oddilByAssignment.set(`${assignment.vedouciId}:${assignment.turnusId}`, { id: oddil.id, name: oddil.name });
      }
    }

    return rows
      .flatMap((row) => {
        const turnus = turnusById.get(row.turnusId);

        if (turnus === undefined) {
          return [];
        }

        const checker = row.vypisCheckedByAdminId === null ? undefined : checkers.get(row.vypisCheckedByAdminId);
        const scan = row.vypisFileId === null ? undefined : scanFiles.get(row.vypisFileId);

        return [
          {
            vedouciId: row.vedouciId,
            dto: {
              id: row.id,
              turnusId: row.turnusId,
              turnusName: turnus.name,
              turnusStartDate: turnus.startDate,
              turnusEndDate: turnus.endDate,
              oddil: oddilByAssignment.get(`${row.vedouciId}:${row.turnusId}`) ?? null,
              vypisStatus: row.vypisStatus,
              vypisCompliance: vypisComplianceState(
                { status: row.vypisStatus, issueDate: row.vypisIssueDate },
                turnus.startDate,
              ),
              vypisIssueDate: row.vypisIssueDate,
              vypisCheckedAt: row.vypisCheckedAt === null ? null : row.vypisCheckedAt.toISOString(),
              vypisCheckedBy:
                row.vypisCheckedByAdminId === null || checker === undefined
                  ? null
                  : {
                      id: row.vypisCheckedByAdminId,
                      firstName: checker.firstName,
                      lastName: checker.lastName,
                    },
              vypisFile:
                row.vypisFileId === null || scan === undefined
                  ? null
                  : {
                      id: row.vypisFileId,
                      name: scan.name,
                      contentType: scan.contentType,
                      size: scan.size,
                    },
            } satisfies VedouciTurnusAssignment,
          },
        ];
      })
      .toSorted(
        (one, other) =>
          other.dto.turnusStartDate.localeCompare(one.dto.turnusStartDate) ||
          one.dto.turnusName.localeCompare(other.dto.turnusName, 'cs'),
      );
  }

  /**
   * Present one Leader document DTO with file metadata.
   * @param row Leader document row
   */
  private async presentDocument(row: VedouciDocumentRow): Promise<VedouciDocument> {
    const [presented] = await this.presentDocuments([row]);

    if (presented === undefined) {
      throw new NotFoundException();
    }

    return presented;
  }

  /**
   * Present Leader document rows with their file content types and sizes.
   * @param rows Leader document rows
   */
  private async presentDocuments(rows: readonly VedouciDocumentRow[]): Promise<VedouciDocument[]> {
    if (rows.length === 0) {
      return [];
    }

    const described = await this.files.describe(rows.map(({ fileId }) => fileId));

    return rows.flatMap((row) => {
      const file = described.get(row.fileId);

      if (file === undefined) {
        return [];
      }

      return [
        {
          id: row.id,
          vedouciId: row.vedouciId,
          name: row.name,
          fileId: row.fileId,
          contentType: file.contentType,
          size: file.size,
          createdAt: row.createdAt.toISOString(),
        },
      ];
    });
  }
}
