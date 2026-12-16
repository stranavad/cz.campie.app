import { Injectable, NotFoundException } from '@nestjs/common';
import ExcelJS from 'exceljs';

import { XLSX_CONTENT_TYPE } from '@repo/schema/files';
import { czechDate, czechDateTime, type Person } from '@repo/schema/shared';
import {
  vypisComplianceState,
  type StartVedouciExportBody,
  type VedouciExport,
  type VypisStatus,
} from '@repo/schema/vedouci';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import { FileService } from '../../../../core/files/file.service.ts';
import { JobQueue } from '../../../../core/jobs/job-queue.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { AdminRepository } from '../../../../repositories/admins/admin/admin.repository.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import type { TurnusEntity } from '../../../../repositories/camps/turnus/turnus.entity.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { OddilRepository } from '../../../../repositories/oddily/oddil/oddil.repository.ts';
import { VedouciExportRepository } from '../../../../repositories/vedouci/vedouci-export/vedouci-export.repository.ts';
import {
  VedouciRepository,
  type VedouciTurnusRow,
} from '../../../../repositories/vedouci/vedouci/vedouci.repository.ts';
import { exportVedouciJob } from '../export-vedouci.job.ts';

type Cell = string | null;

// Exported files hold staff personal data (and opt-in rodná čísla), so they expire 24 hours after creation.
const EXPORT_KEPT_MS = 24 * 60 * 60 * 1000;
// A job finishes in seconds; one still pending longer is considered failed so a new request starts fresh.
const PENDING_FOR_MS = 15 * 60 * 1000;

interface ResolvedAssignment {
  readonly turnus: TurnusEntity;
  readonly row: VedouciTurnusRow;
  readonly oddilName: string | null;
  readonly checkerName: string | null;
}

function checkerNameOf(checker: Person | undefined): string | null {
  if (checker === undefined) {
    return null;
  }

  const parts = [checker.firstName, checker.lastName].filter(
    (part): part is string => part !== null && part.trim() !== '',
  );

  return parts.length > 0 ? parts.join(' ') : checker.email;
}

function formatVypisStatus(status: VypisStatus, issueDate: string | null, turnusStartDate: string): string {
  if (status === 'exempt_pedagogical') {
    return 'Výjimka - pedagogický pracovník';
  }

  if (status === 'exempt_health') {
    return 'Výjimka - zdravotnický pracovník';
  }

  const compliance = vypisComplianceState({ status, issueDate }, turnusStartDate);

  if (compliance === 'ok') {
    return 'Ověřeno';
  }

  if (compliance === 'expired_for_turnus') {
    return 'Neplatný pro turnus';
  }

  return 'Chybí';
}

function formatCampVypisColumn(
  assignments: readonly ResolvedAssignment[],
  pick: (assignment: ResolvedAssignment) => string | null,
): string | null {
  if (assignments.length === 0) {
    return null;
  }

  if (assignments.length === 1) {
    const [only] = assignments;

    return only === undefined ? null : pick(only);
  }

  const parts = assignments.flatMap((assignment) => {
    const value = pick(assignment);

    return value === null ? [] : [`${assignment.turnus.name}: ${value}`];
  });

  return parts.length === 0 ? null : parts.join('; ');
}

@Injectable()
export class VedouciExportService {
  constructor(
    private readonly exports: VedouciExportRepository,
    private readonly vedouci: VedouciRepository,
    private readonly camps: CampRepository,
    private readonly turnusy: TurnusRepository,
    private readonly oddily: OddilRepository,
    private readonly admins: AdminRepository,
    private readonly encryption: EncryptionService,
    private readonly files: FileService,
    private readonly audit: AuditService,
    private readonly jobs: JobQueue,
    private readonly clock: Clock,
  ) {}

  /**
   * Start an asynchronous Excel export of a Camp's or Turnus's Vedoucí, audited; its job builds the encrypted file.
   * @param actor requesting admin
   * @param campId Camp id
   * @param body optional Turnus scope and opt-in rodné číslo flag
   * @throws {Error} when called by the system actor
   * @throws {NotFoundException} when the Camp does not exist or the Turnus does not belong to it
   */
  public async start(actor: Actor, campId: string, body: StartVedouciExportBody): Promise<VedouciExport> {
    if (actor.kind === 'system') {
      throw new Error('An admin starts an export, never the system');
    }

    await this.camps.getByIdOrThrow(campId);
    const turnusId = body.turnusId ?? null;

    if (turnusId !== null) {
      const turnus = await this.turnusy.getById(turnusId);

      if (turnus === null || turnus.campId !== campId) {
        throw new NotFoundException();
      }
    }

    const includeBirthNumber = body.includeBirthNumber;
    const now = this.clock.now();
    const pending = await this.exports.getPending(
      actor.identity,
      { campId, turnusId, includeBirthNumber },
      new Date(now.getTime() - PENDING_FOR_MS),
    );

    if (pending !== null) {
      return { id: pending.id, status: 'pending', file: null };
    }

    const started = await this.exports.create({
      adminId: actor.identity,
      campId,
      turnusId,
      includeBirthNumber,
      createdAt: now,
    });

    await this.audit.record(actor, {
      action: 'export.create',
      target: turnusId === null ? { type: 'camp', id: campId } : { type: 'turnus', id: turnusId },
      change: {
        before: null,
        after: {
          kind: 'vedouci',
          scope: turnusId === null ? 'camp' : 'turnus',
          sensitiveColumns: includeBirthNumber ? ['birthNumber'] : [],
        },
      },
    });
    this.jobs.enqueue(exportVedouciJob, { exportId: started.id });

    return { id: started.id, status: 'pending', file: null };
  }

  /**
   * Poll a Vedoucí export started by the requesting admin, returning a 5-minute signed download link once ready.
   * @param adminId requesting admin id
   * @param exportId export id
   * @throws {NotFoundException} when no such export belongs to this admin
   */
  public async get(adminId: string, exportId: string): Promise<VedouciExport> {
    const found = await this.exports.getById(exportId);

    if (found === null || found.adminId !== adminId) {
      throw new NotFoundException();
    }

    const expiresAt = new Date(found.createdAt.getTime() + EXPORT_KEPT_MS);
    const isExpired = found.status === 'expired' || this.clock.now().getTime() >= expiresAt.getTime();

    if (isExpired) {
      return { id: found.id, status: 'expired', file: null };
    }

    return {
      id: found.id,
      status: found.status,
      file: found.fileId === null ? null : await this.files.link(found.fileId, expiresAt),
    };
  }

  /**
   * Build a pending Vedoucí export's spreadsheet in the background worker and store it encrypted via FileService.
   * @param exportId export id
   */
  public async build(exportId: string): Promise<void> {
    const found = await this.exports.getByIdForUpdate(exportId);

    if (found === null || found.status !== 'pending') {
      return;
    }

    if (this.clock.now().getTime() - found.createdAt.getTime() >= EXPORT_KEPT_MS) {
      await this.exports.expire([found.id]);

      return;
    }

    const camp = await this.camps.getById(found.campId);

    if (camp === null) {
      await this.exports.expire([found.id]);

      return;
    }

    const campTurnusy = await this.turnusy.listByCamp(camp.id);
    const turnusById = new Map(campTurnusy.map((turnus) => [turnus.id, turnus]));
    const targetTurnus = found.turnusId === null ? null : (turnusById.get(found.turnusId) ?? null);

    if (found.turnusId !== null && targetTurnus === null) {
      await this.exports.expire([found.id]);

      return;
    }

    const sheet = await this.vedouciSheet(camp.id, found.turnusId, found.includeBirthNumber, turnusById);
    const fileName = targetTurnus === null ? `vedouci-${camp.slug}.xlsx` : `vedouci-${targetTurnus.startDate}.xlsx`;
    const fileId = await this.files.store(
      { name: fileName, bytes: await spreadsheetOf('Vedoucí', sheet.headers, sheet.rows) },
      { allow: [XLSX_CONTENT_TYPE] },
    );

    await this.exports.complete(exportId, fileId);
  }

  /**
   * Expire the current Organisation's Vedoucí exports started 24 hours ago or earlier and delete their stored files.
   */
  public async expireOld(): Promise<void> {
    const old = await this.exports.lockUnexpiredBefore(new Date(this.clock.now().getTime() - EXPORT_KEPT_MS));

    await this.exports.expire(old.map(({ id }) => id));

    for (const { fileId } of old) {
      if (fileId !== null) {
        await this.files.remove(fileId);
      }
    }
  }

  /**
   * Assemble headers and rows for a Camp-scoped or Turnus-scoped Vedoucí export.
   * Rodné číslo is decrypted strictly inside this job only when `includeBirthNumber` is true.
   * @param campId Camp id
   * @param turnusId optional Turnus filter
   * @param includeBirthNumber whether to include and decrypt rodné číslo
   * @param turnusById Camp Turnusy keyed by id
   */
  private async vedouciSheet(
    campId: string,
    turnusId: string | null,
    includeBirthNumber: boolean,
    turnusById: ReadonlyMap<string, TurnusEntity>,
  ): Promise<{ headers: string[]; rows: Cell[][] }> {
    const all = (await this.vedouci.listByCamp(campId)).toSorted(
      (one, other) =>
        one.lastName.localeCompare(other.lastName, 'cs') ||
        one.firstName.localeCompare(other.firstName, 'cs') ||
        one.id.localeCompare(other.id),
    );
    const allIds = all.map(({ id }) => id);
    const rawAssignments = await this.vedouci.listAssignmentsOf(allIds);
    const relevantAssignments =
      turnusId === null ? rawAssignments : rawAssignments.filter((row) => row.turnusId === turnusId);
    const assignedVedouciIds = new Set(relevantAssignments.map(({ vedouciId }) => vedouciId));
    const people = turnusId === null ? all : all.filter((person) => assignedVedouciIds.has(person.id));

    const checkerIds = [
      ...new Set(
        relevantAssignments.flatMap(({ vypisCheckedByAdminId }) =>
          vypisCheckedByAdminId === null ? [] : [vypisCheckedByAdminId],
        ),
      ),
    ];
    const checkers = await this.admins.listPeopleByIds(checkerIds);
    const oddilByVedouci = new Map<string, string>();

    if (turnusId !== null) {
      const [oddilAssignments, turnusOddily] = await Promise.all([
        this.vedouci.listOddilAssignmentsByTurnus(turnusId),
        this.oddily.listByTurnusIds([turnusId]),
      ]);
      const oddilNameById = new Map(turnusOddily.map((oddil) => [oddil.id, oddil.name]));

      for (const assignment of oddilAssignments) {
        const oddilName = oddilNameById.get(assignment.oddilId);

        if (oddilName !== undefined) {
          oddilByVedouci.set(assignment.vedouciId, oddilName);
        }
      }
    }

    const assignmentsByVedouci = new Map<string, ResolvedAssignment[]>();

    for (const row of relevantAssignments) {
      const turnus = turnusById.get(row.turnusId);

      if (turnus === undefined) {
        continue;
      }

      const resolved: ResolvedAssignment = {
        turnus,
        row,
        oddilName: turnusId === null ? null : (oddilByVedouci.get(row.vedouciId) ?? null),
        checkerName: row.vypisCheckedByAdminId === null ? null : checkerNameOf(checkers.get(row.vypisCheckedByAdminId)),
      };
      const bucket = assignmentsByVedouci.get(row.vedouciId);

      if (bucket === undefined) {
        assignmentsByVedouci.set(row.vedouciId, [resolved]);
      } else {
        bucket.push(resolved);
      }
    }

    for (const bucket of assignmentsByVedouci.values()) {
      bucket.sort(
        (one, other) =>
          one.turnus.startDate.localeCompare(other.turnus.startDate) ||
          one.turnus.name.localeCompare(other.turnus.name, 'cs'),
      );
    }

    const needsBirthNumberDecrypt = includeBirthNumber && people.some((person) => person.encryptedBirthNumber !== null);
    const cipher = needsBirthNumberDecrypt ? await this.encryption.cipher() : null;

    const headers = [
      'Jméno',
      'Příjmení',
      'Funkce',
      'Datum narození',
      ...(includeBirthNumber ? ['Rodné číslo'] : []),
      'Adresa',
      'E-mail',
      'Telefon',
      'Číslo účtu',
      turnusId === null ? 'Turnusy' : 'Oddíl',
      'Výpis - stav',
      'Datum vydání výpisu',
      'Zkontroloval',
      'Datum kontroly',
    ];

    const rows: Cell[][] = people.map((person) => {
      const assignments = assignmentsByVedouci.get(person.id) ?? [];
      const birthNumberCell =
        includeBirthNumber && cipher !== null && person.encryptedBirthNumber !== null
          ? cipher.decrypt(person.encryptedBirthNumber)
          : null;

      if (turnusId !== null) {
        const assignment = assignments[0];

        return [
          person.firstName,
          person.lastName,
          person.role,
          person.birthDate === null ? null : czechDate(person.birthDate),
          ...(includeBirthNumber ? [birthNumberCell] : []),
          person.address,
          person.email,
          person.phone,
          person.bankAccount,
          assignment?.oddilName ?? null,
          assignment === undefined
            ? null
            : formatVypisStatus(assignment.row.vypisStatus, assignment.row.vypisIssueDate, assignment.turnus.startDate),
          assignment?.row.vypisIssueDate === null || assignment === undefined
            ? null
            : czechDate(assignment.row.vypisIssueDate),
          assignment?.checkerName ?? null,
          assignment?.row.vypisCheckedAt === null || assignment === undefined
            ? null
            : czechDateTime(assignment.row.vypisCheckedAt.toISOString()),
        ];
      }

      const turnusNames = assignments.map(({ turnus }) => turnus.name).join(', ');

      return [
        person.firstName,
        person.lastName,
        person.role,
        person.birthDate === null ? null : czechDate(person.birthDate),
        ...(includeBirthNumber ? [birthNumberCell] : []),
        person.address,
        person.email,
        person.phone,
        person.bankAccount,
        turnusNames === '' ? null : turnusNames,
        formatCampVypisColumn(assignments, (item) =>
          formatVypisStatus(item.row.vypisStatus, item.row.vypisIssueDate, item.turnus.startDate),
        ),
        formatCampVypisColumn(assignments, (item) =>
          item.row.vypisIssueDate === null ? null : czechDate(item.row.vypisIssueDate),
        ),
        formatCampVypisColumn(assignments, (item) => item.checkerName),
        formatCampVypisColumn(assignments, (item) =>
          item.row.vypisCheckedAt === null ? null : czechDateTime(item.row.vypisCheckedAt.toISOString()),
        ),
      ];
    });

    return { headers, rows };
  }
}

/**
 * Write a spreadsheet with a bold, frozen and filterable header row.
 * @param name the sheet's name
 * @param headers the column headers
 * @param rows the rows, a cell per header
 */
async function spreadsheetOf(name: string, headers: readonly string[], rows: readonly Cell[][]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });

  sheet.addRow([...headers]).font = { bold: true };

  for (const row of rows) {
    sheet.addRow([...row]);
  }

  sheet.columns.forEach((column, index) => {
    column.width = Math.min(Math.max((headers[index] ?? '').length + 4, 12), 40);
  });
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
