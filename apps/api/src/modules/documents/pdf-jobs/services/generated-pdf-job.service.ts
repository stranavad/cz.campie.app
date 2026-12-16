import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import type { GeneratedPdfActorKind, GeneratedPdfJob, GeneratedPdfJobKind } from '@repo/schema/documents';
import type { AccessErrorCode } from '@repo/schema/shared';

import { allows, type MemberAccess } from '../../../../core/access/permission.ts';
import { FileService } from '../../../../core/files/file.service.ts';
import { JobQueue } from '../../../../core/jobs/job-queue.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import {
  GeneratedPdfJobRepository,
  type GeneratedPdfJobRow,
} from '../../../../repositories/documents/pdf-job/generated-pdf-job.repository.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { generatePdfJob } from '../generate-pdf.job.ts';

// Download access to any short-lived generated PDF cuts off strictly 1 hour after creation; hourly housekeeping
// sweeps the stored ciphertext within at most 2 hours.
export const GENERATED_PDF_TTL_MS = 60 * 60 * 1000;

export interface RenderedPdf {
  readonly fileName: string;
  readonly bytes: Buffer;
}

export interface PdfJobRenderer {
  readonly kind: GeneratedPdfJobKind;
  render(job: GeneratedPdfJobRow): Promise<RenderedPdf | null>;
}

export interface EnqueuePdfJobInput {
  readonly kind: GeneratedPdfJobKind;
  readonly campId?: string | null;
  readonly turnusId?: string | null;
  readonly participantId?: string | null;
  readonly params?: Record<string, unknown>;
  readonly requestedByActorKind: GeneratedPdfActorKind;
  readonly requestedByActorId: string;
}

// Shared short-lived async PDF job pipeline: enqueues BullMQ work, dispatches to registered renderers (E11, E15,
// E16), stores encrypted PDFs via FileService, gates polling and 5-minute signed links strictly by actor ownership
// and 1-hour expiry, and sweeps expired files on hourly housekeeping.
@Injectable()
export class GeneratedPdfJobService {
  private readonly renderers = new Map<GeneratedPdfJobKind, PdfJobRenderer>();

  constructor(
    private readonly pdfJobs: GeneratedPdfJobRepository,
    private readonly registrations: RegistrationRepository,
    private readonly files: FileService,
    private readonly jobs: JobQueue,
    private readonly clock: Clock,
  ) {}

  /**
   * Register a renderer for a PDF job kind (called on module init by feature services).
   * @param renderer renderer implementation for a unique kind
   */
  public registerRenderer(renderer: PdfJobRenderer): void {
    this.renderers.set(renderer.kind, renderer);
  }

  /**
   * Create a pending PDF job expiring in 1 hour and enqueue its background rendering job.
   * @param input job kind, optional entity scope, params and requesting actor
   */
  public async enqueue(input: EnqueuePdfJobInput): Promise<GeneratedPdfJob> {
    const createdAt = this.clock.now();
    const expiresAt = new Date(createdAt.getTime() + GENERATED_PDF_TTL_MS);
    const created = await this.pdfJobs.create({
      kind: input.kind,
      campId: input.campId ?? null,
      turnusId: input.turnusId ?? null,
      participantId: input.participantId ?? null,
      params: input.params ?? {},
      requestedByActorKind: input.requestedByActorKind,
      requestedByActorId: input.requestedByActorId,
      createdAt,
      expiresAt,
    });

    this.jobs.enqueue(generatePdfJob, { jobId: created.id });

    return {
      id: created.id,
      kind: created.kind,
      status: created.status,
      expiresAt: created.expiresAt.toISOString(),
      file: null,
    };
  }

  /**
   * Poll a PDF job owned by the requesting admin, re-checking the permission for its kind and returning a
   * 5-minute signed download link strictly while now < expiresAt.
   * @param adminId requesting admin id
   * @param member requesting admin's current membership access
   * @param jobId job id
   * @throws {NotFoundException} when no such job belongs to this admin
   * @throws {ForbiddenException} permission_denied when the membership no longer holds the permission for this job
   */
  public async getForAdmin(adminId: string, member: MemberAccess, jobId: string): Promise<GeneratedPdfJob> {
    const job = await this.pdfJobs.getById(jobId);

    if (job === null || job.requestedByActorKind !== 'admin' || job.requestedByActorId !== adminId) {
      throw new NotFoundException();
    }

    if (!this.memberCanAccessJob(member, job)) {
      const code: AccessErrorCode = 'permission_denied';

      throw new ForbiddenException({ code, message: 'The membership lacks the permission this PDF job requires' });
    }

    return this.present(job);
  }

  /**
   * Poll a PDF job owned by a guardian's Registration, returning a 5-minute signed download link strictly while
   * now < expiresAt.
   * @param email signed-in guardian's email
   * @param registrationId Registration id
   * @param jobId job id
   * @throws {NotFoundException} when the guardian has no access to the Registration or the job is not theirs
   */
  public async getForGuardian(email: string, registrationId: string, jobId: string): Promise<GeneratedPdfJob> {
    const registration = await this.registrations.getByGuardian(email, registrationId);

    if (registration === null) {
      throw new NotFoundException();
    }

    const job = await this.pdfJobs.getById(jobId);

    if (job === null || job.requestedByActorKind !== 'guardian' || job.requestedByActorId !== registrationId) {
      throw new NotFoundException();
    }

    return this.present(job);
  }

  /**
   * Render a pending PDF job in the background worker and store its encrypted PDF via FileService.
   * Rendering runs outside any row lock so slow renderer calls never stall concurrent transactions.
   * @param jobId job id
   * @throws {Error} when no renderer is registered for the job's kind
   */
  public async process(jobId: string): Promise<void> {
    const job = await this.pdfJobs.getById(jobId);

    if (job === null || job.status !== 'pending') {
      return;
    }

    if (this.clock.now().getTime() >= job.expiresAt.getTime()) {
      await this.pdfJobs.expire([job.id]);

      return;
    }

    const renderer = this.renderers.get(job.kind);

    if (renderer === undefined) {
      throw new Error(`No PDF renderer registered for kind '${job.kind}'`);
    }

    const rendered = await renderer.render(job);
    const locked = await this.pdfJobs.getByIdForUpdate(jobId);

    if (locked === null || locked.status !== 'pending') {
      return;
    }

    const now = this.clock.now();

    if (now.getTime() >= locked.expiresAt.getTime()) {
      await this.pdfJobs.expire([locked.id]);

      return;
    }

    if (rendered === null) {
      await this.pdfJobs.fail(locked.id, now);

      return;
    }

    const fileId = await this.files.store({ name: rendered.fileName, bytes: rendered.bytes });

    await this.pdfJobs.complete(locked.id, fileId, now);
  }

  /**
   * Sweep expired PDF jobs in the current Organisation and delete their encrypted stored objects via FileService.
   */
  public async expireOld(): Promise<void> {
    const expired = await this.pdfJobs.lockExpiredAt(this.clock.now());

    if (expired.length === 0) {
      return;
    }

    const fileIds = expired.flatMap(({ fileId }) => (fileId === null ? [] : [fileId]));

    await this.pdfJobs.expire(expired.map(({ id }) => id));

    for (const fileId of new Set(fileIds)) {
      await this.files.remove(fileId);
    }
  }

  /**
   * Verify that the requesting admin's current membership still holds the permission required to read this job.
   * @param member requesting admin's current membership access
   * @param job the job row
   */
  private memberCanAccessJob(member: MemberAccess, job: GeneratedPdfJobRow): boolean {
    switch (job.kind) {
      case 'posudek':
      case 'bezinfekcnost':
        return (
          allows(member, { area: 'registrations', level: 'read' }) || allows(member, { area: 'health', level: 'read' })
        );
      case 'registration_confirmation':
      case 'attendance_confirmation':
      case 'nastupni_listina':
      case 'camp_letters_batch':
      case 'camp_letters_test_sheet':
        return allows(member, { area: 'registrations', level: 'read' });
      case 'nesouhlasy':
        return (
          allows(member, { area: 'registrations', level: 'read' }) || allows(member, { area: 'oddily', level: 'read' })
        );
      case 'oddily_overview':
        return allows(member, { area: 'oddily', level: 'read' });
      case 'karta_oddilu':
        if (!allows(member, { area: 'oddily', level: 'read' })) {
          return false;
        }

        if (job.params.includeGuardianPhones === true) {
          return allows(member, { area: 'registrations', level: 'read' });
        }

        return true;
      case 'health_summary_medic':
      case 'health_summary_oddily':
      case 'medication_schedule':
      case 'health_log':
      case 'tick_departure_slip':
        return allows(member, { area: 'health', level: 'read' });
      case 'bezinfekcnost_vedoucich':
        return allows(member, { area: 'health', level: 'read' }) || allows(member, { area: 'vedouci', level: 'read' });
    }
  }

  /**
   * Shape a PDF job for polling, enforcing the strict 1-hour expiry cutoff before issuing a 5-minute link.
   * @param job the job row
   */
  private async present(job: GeneratedPdfJobRow): Promise<GeneratedPdfJob> {
    const isExpired = job.status === 'expired' || this.clock.now().getTime() >= job.expiresAt.getTime();

    if (isExpired) {
      return {
        id: job.id,
        kind: job.kind,
        status: 'expired',
        expiresAt: job.expiresAt.toISOString(),
        file: null,
      };
    }

    return {
      id: job.id,
      kind: job.kind,
      status: job.status,
      expiresAt: job.expiresAt.toISOString(),
      file: job.status === 'ready' && job.fileId !== null ? await this.files.link(job.fileId, job.expiresAt) : null,
    };
  }
}
