import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type {
  FullExportErrorCode,
  OrganisationFullExport,
  StartOrganisationFullExportBody,
} from '@repo/schema/organisations';
import { czechDateTime } from '@repo/schema/shared';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { FileService } from '../../../../core/files/file.service.ts';
import { JobQueue } from '../../../../core/jobs/job-queue.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { AdminRepository } from '../../../../repositories/admins/admin/admin.repository.ts';
import { MembershipRepository } from '../../../../repositories/admins/membership/membership.repository.ts';
import type { OrganisationFullExportEntity } from '../../../../repositories/organisations/organisation-full-export/organisation-full-export.entity.ts';
import { OrganisationFullExportRepository } from '../../../../repositories/organisations/organisation-full-export/organisation-full-export.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import { LoginService } from '../../../admins/login/services/login.service.ts';
import { TotpService } from '../../../admins/totp/services/totp.service.ts';
import type { OrganisationFullExportAlertProps } from '../full-export-alert.email.tsx';
import { buildOrganisationFullExportJob, sendFullExportAlertJob } from '../full-export.jobs.ts';

// Full Organisation export downloads strictly expire 1 hour after completion.
export const FULL_EXPORT_TTL_MS = 60 * 60 * 1000;
// A pending build older than 2 hours is considered stuck and swept by hourly housekeeping.
const STUCK_PENDING_MS = 2 * 60 * 60 * 1000;
const RECENT_EXPORTS_LIMIT = 5;

function fullExportError(code: FullExportErrorCode): HttpException {
  if (code === 'step_up_throttled') {
    return new HttpException(
      { code, message: 'Too many failed step-up attempts, try later' },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  if (code === 'full_export_in_progress') {
    return new ConflictException({ code, message: 'A full Organisation export is already in progress' });
  }

  return new ForbiddenException({ code, message: 'Fresh step-up authentication failed' });
}

function formatAdminLabel(admin: { firstName: string | null; lastName: string | null; email: string }): string {
  const fullName = [admin.firstName, admin.lastName]
    .filter((part): part is string => part !== null && part.trim() !== '')
    .join(' ');

  return fullName === '' ? admin.email : `${fullName} (${admin.email})`;
}

@Injectable()
export class OrganisationFullExportService {
  constructor(
    private readonly exports: OrganisationFullExportRepository,
    private readonly organisations: OrganisationRepository,
    private readonly admins: AdminRepository,
    private readonly memberships: MembershipRepository,
    private readonly login: LoginService,
    private readonly totp: TotpService,
    private readonly files: FileService,
    private readonly audit: AuditService,
    private readonly jobs: JobQueue,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * Verify fresh step-up credentials (TOTP when enabled, current password otherwise), audit the request,
   * immediately enqueue a security alert email to every Owner, and start the asynchronous archive builder.
   * @param actor requesting Owner
   * @param body step-up credential (totpCode or password)
   * @throws {ForbiddenException} step_up_invalid when step-up verification fails
   * @throws {HttpException} 429 step_up_throttled when too many failed attempts occurred
   * @throws {ConflictException} full_export_in_progress when an export build is already pending
   */
  public async start(actor: Actor, body: StartOrganisationFullExportBody): Promise<OrganisationFullExport> {
    if (actor.kind !== 'admin') {
      throw fullExportError('step_up_invalid');
    }

    const admin = await this.admins.getByIdOrThrow(actor.identity);

    await this.verifyStepUp(admin.id, admin.email, actor.ipAddress, body);
    await this.exports.lockStart();

    const now = this.clock.now();

    if (await this.exports.hasPending(new Date(now.getTime() - STUCK_PENDING_MS))) {
      throw fullExportError('full_export_in_progress');
    }

    const created = await this.exports.create({
      requestedByAdminId: admin.id,
      createdAt: now,
    });

    await this.audit.record(actor, {
      action: 'organisation.full_export.create',
      target: { type: 'organisation', id: this.unitOfWork.organisationId },
      change: { before: null, after: { kind: 'full' } },
    });

    const ownerIds = await this.memberships.listOwnerIds();
    const requestedAt = now.toISOString();

    for (const recipientId of ownerIds) {
      this.jobs.enqueue(sendFullExportAlertJob, {
        recipientId,
        requestedByAdminId: admin.id,
        requestedAt,
      });
    }

    this.jobs.enqueue(buildOrganisationFullExportJob, { exportId: created.id });

    return created.toDto(null);
  }

  /**
   * Poll one full Organisation export requested by the signed-in Owner, refusing download links strictly past expiresAt.
   * @param adminId requesting Owner's admin id
   * @param exportId full export id
   * @throws {NotFoundException} when no such export belongs to this Owner in the current Organisation
   */
  public async get(adminId: string, exportId: string): Promise<OrganisationFullExport> {
    const found = await this.exports.getById(exportId);

    if (found === null || found.requestedByAdminId !== adminId) {
      throw new NotFoundException();
    }

    return this.present(found);
  }

  /**
   * List recent full Organisation exports requested by the signed-in Owner in the current Organisation.
   * @param adminId requesting Owner's admin id
   */
  public async list(adminId: string): Promise<OrganisationFullExport[]> {
    const rows = await this.exports.listByAdmin(adminId, RECENT_EXPORTS_LIMIT);

    return Promise.all(rows.map((row) => this.present(row)));
  }

  /**
   * Resolve the recipient address and template props for one Owner's full-export security alert email.
   * @param payload alert job payload
   */
  public async alertNotice(payload: {
    readonly recipientId: string;
    readonly requestedByAdminId: string;
    readonly requestedAt: string;
  }): Promise<{ readonly to: string; readonly props: OrganisationFullExportAlertProps } | null> {
    const people = await this.admins.listPeopleByIds([payload.recipientId, payload.requestedByAdminId]);
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const recipient = people.get(payload.recipientId);
    const requester = people.get(payload.requestedByAdminId);

    if (recipient === undefined) {
      return null;
    }

    return {
      to: recipient.email,
      props: {
        organisation: organisation.displayName,
        requestedBy: requester === undefined ? payload.requestedByAdminId : formatAdminLabel(requester),
        requestedAt: czechDateTime(payload.requestedAt),
      },
    };
  }

  /**
   * Sweep expired full Organisation exports in the current Organisation and delete their encrypted ZIP files
   * via FileService.remove() so no archive outlives its 1-hour expiry window in storage.
   */
  public async expireOld(): Promise<void> {
    const now = this.clock.now();
    const pendingBefore = new Date(now.getTime() - STUCK_PENDING_MS);
    const expired = await this.exports.lockExpired(now, pendingBefore);

    await this.exports.markExpired(expired.map(({ id }) => id));

    for (const { fileId } of expired) {
      if (fileId !== null) {
        await this.files.remove(fileId);
      }
    }
  }

  /**
   * Immediately expire every pending or ready full Organisation export in the current Organisation and delete
   * their stored ZIP files, called on Registration erasure so erased data cannot outlive erasure in an archive.
   */
  public async expireAll(): Promise<void> {
    const active = await this.exports.lockActive();

    await this.exports.markExpired(active.map(({ id }) => id));

    for (const { fileId } of active) {
      if (fileId !== null) {
        await this.files.remove(fileId);
      }
    }
  }

  /**
   * Verify fresh TOTP code when TOTP is enabled on the Owner, or current password re-entry otherwise.
   * @param adminId Owner's admin id
   * @param email Owner's lowercase email
   * @param ipAddress request IP address
   * @param body request step-up payload
   * @throws {ForbiddenException} step_up_invalid on mismatch or wrong credential kind
   * @throws {HttpException} 429 step_up_throttled when rate-limited
   */
  private async verifyStepUp(
    adminId: string,
    email: string,
    ipAddress: string,
    body: StartOrganisationFullExportBody,
  ): Promise<void> {
    const totpEnabled = await this.totp.isEnabled(adminId);

    if (totpEnabled) {
      if (body.totpCode === undefined) {
        throw fullExportError('step_up_invalid');
      }

      try {
        const valid = await this.totp.verifyFreshCode(adminId, body.totpCode);

        if (!valid) {
          throw fullExportError('step_up_invalid');
        }
      } catch (error) {
        if (error instanceof HttpException && error.getStatus() === HttpStatus.TOO_MANY_REQUESTS) {
          throw fullExportError('step_up_throttled');
        }

        throw error;
      }

      return;
    }

    if (body.password === undefined) {
      throw fullExportError('step_up_invalid');
    }

    try {
      await this.login.confirmPassword(email, body.password, ipAddress);
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw fullExportError('step_up_invalid');
      }

      if (error instanceof HttpException && error.getStatus() === HttpStatus.TOO_MANY_REQUESTS) {
        throw fullExportError('step_up_throttled');
      }

      throw error;
    }
  }

  /**
   * Present one full export record, strictly enforcing expiresAt and capping any signed download link to it.
   * @param row full export entity
   */
  private async present(row: OrganisationFullExportEntity): Promise<OrganisationFullExport> {
    const now = this.clock.now().getTime();
    const isExpired =
      row.status === 'expired' ||
      (row.expiresAt !== null && now >= row.expiresAt.getTime()) ||
      (row.status === 'pending' && now >= row.createdAt.getTime() + STUCK_PENDING_MS);

    if (isExpired) {
      return row.toDto(null, 'expired');
    }

    if (row.status === 'ready' && row.fileId !== null && row.expiresAt !== null) {
      return row.toDto(await this.files.link(row.fileId, row.expiresAt));
    }

    return row.toDto(null);
  }
}
