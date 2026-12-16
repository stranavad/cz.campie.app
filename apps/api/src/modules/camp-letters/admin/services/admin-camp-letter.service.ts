import { Injectable, Logger, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';

import {
  buildCampLetterPrintSheets,
  CAMP_LETTER_MAX_PRINT_BATCH_SIZE,
  CAMP_LETTER_PRINT_MODES,
  isCampLetterDuplexMode,
  matchesCampLetterPrintMode,
  sortCampLettersForPrint,
  type AdminCampLetter,
  type AdminTurnusCampLetters,
  type CampLetterQueue,
  type DeclineCampLetterBody,
  type PrintCampLettersBody,
  type ZeroLettersParticipant,
} from '@repo/schema/camp-letters';
import type { GeneratedPdfJob } from '@repo/schema/documents';
import type { FileLink } from '@repo/schema/files';
import { czechDate, pragueDateOf } from '@repo/schema/shared';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { DocumentService } from '../../../../core/documents/document.service.ts';
import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import { FileService } from '../../../../core/files/file.service.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { AdminRepository } from '../../../../repositories/admins/admin/admin.repository.ts';
import { CampLetterEntity } from '../../../../repositories/camp-letters/camp-letter/camp-letter.entity.ts';
import { CampLetterRepository } from '../../../../repositories/camp-letters/camp-letter/camp-letter.repository.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import type { GeneratedPdfJobRow } from '../../../../repositories/documents/pdf-job/generated-pdf-job.repository.ts';
import { OddilRepository } from '../../../../repositories/oddily/oddil/oddil.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import type { ParticipantEntity } from '../../../../repositories/registrations/participant/participant.entity.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { effectiveBranding } from '../../../camps/camp-branding/services/camp-branding.service.ts';
import {
  GeneratedPdfJobService,
  type RenderedPdf,
} from '../../../documents/pdf-jobs/services/generated-pdf-job.service.ts';
import {
  campLettersBadRequest,
  campLettersConflict,
  campLettersForbidden,
  openCampLetterPayload,
} from '../../camp-letter-crypto.ts';
import {
  CampLettersStationeryDocument,
  type StationeryLetterItem,
} from '../../templates/camp-letters-stationery.document.tsx';

const batchJobParamsSchema = z.object({
  mode: z.enum(CAMP_LETTER_PRINT_MODES),
  letterIds: z.array(z.uuid()).min(1).max(CAMP_LETTER_MAX_PRINT_BATCH_SIZE),
});

function formatPersonName(
  person: { readonly email: string; readonly firstName: string | null; readonly lastName: string | null } | undefined,
): string | null {
  if (person === undefined) {
    return null;
  }

  const full = `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim();

  return full === '' ? person.email : full;
}

function safeFileSlug(name: string): string {
  const normalized = name
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, '-')
    .replaceAll(/^-+|-+$/gu, '');

  return normalized === '' ? 'taborova-posta' : normalized.slice(0, 48);
}

function makeTestPostcardSvgDataUrl(accentColour: string, label: string, subtitle: string): string {
  const safeAccent = /^#[0-9a-fA-F]{6}$/.test(accentColour) ? accentColour : '#1d4ed8';
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">',
    `<rect width="640" height="400" rx="16" fill="#f5f1e8" stroke="${safeAccent}" stroke-width="4"/>`,
    `<path d="M40 310L185 150L310 275L425 180L600 310V360H40Z" fill="${safeAccent}" opacity="0.2"/>`,
    `<circle cx="495" cy="105" r="38" fill="${safeAccent}" opacity="0.35"/>`,
    `<rect x="56" y="48" width="20" height="4" fill="${safeAccent}"/><rect x="56" y="48" width="4" height="20" fill="${safeAccent}"/>`,
    `<rect x="564" y="48" width="20" height="4" fill="${safeAccent}"/><rect x="580" y="48" width="4" height="20" fill="${safeAccent}"/>`,
    `<text x="320" y="210" text-anchor="middle" font-family="Noto Sans, Liberation Sans, Arial, sans-serif" font-size="26" font-weight="700" fill="#1c1917">${label}</text>`,
    `<text x="320" y="246" text-anchor="middle" font-family="Noto Sans, Liberation Sans, Arial, sans-serif" font-size="16" fill="#57534e">${subtitle}</text>`,
    '</svg>',
  ].join('');

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

@Injectable()
export class AdminCampLetterService implements OnModuleInit {
  private readonly logger = new Logger(AdminCampLetterService.name);

  constructor(
    private readonly campLetters: CampLetterRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly organisations: OrganisationRepository,
    private readonly registrations: RegistrationRepository,
    private readonly oddily: OddilRepository,
    private readonly admins: AdminRepository,
    private readonly pdfJobs: GeneratedPdfJobService,
    private readonly documents: DocumentService,
    private readonly encryption: EncryptionService,
    private readonly files: FileService,
    private readonly audit: AuditService,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public onModuleInit(): void {
    this.pdfJobs.registerRenderer({
      kind: 'camp_letters_batch',
      render: (job) => this.renderBatch(job),
    });
    this.pdfJobs.registerRenderer({
      kind: 'camp_letters_test_sheet',
      render: (job) => this.renderTestSheet(job),
    });
  }

  /**
   * List a Turnus's Camp letters for one moderation queue (or zero_letters homesick list), with decrypted content,
   * writer moderation email, Oddíl info, late/out-of-dates flags and per-queue counts.
   * @param turnusId Turnus id
   * @param queue requested queue tab
   */
  public async listForTurnus(turnusId: string, queue: CampLetterQueue): Promise<AdminTurnusCampLetters> {
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const today = pragueDateOf(this.clock.now());
    const oddilyEnabled = camp.modules.includes('oddily');
    const campLettersEnabled = camp.modules.includes('campLetters');

    const { allParticipants, participantById, activeParticipants } = await this.loadTurnusParticipants(turnus.id);
    const allParticipantIds = allParticipants.map(({ id }) => id);
    const { oddilById, oddilAssignments } = oddilyEnabled
      ? await this.loadOddilContext(turnus.id, allParticipantIds)
      : {
          oddilById: new Map<string, { name: string; position: number }>(),
          oddilAssignments: new Map<string, string>(),
        };

    // Only keep letters whose Participant currently belongs to a live Registration in this Turnus.
    const rawLetters = await this.campLetters.listByTurnus(turnus.id);
    const liveLetters = rawLetters.filter((letter) => participantById.has(letter.participantId));

    const dueTodayLetters: CampLetterEntity[] = [];
    const upcomingLetters: CampLetterEntity[] = [];
    const printedLetters: CampLetterEntity[] = [];
    const declinedLetters: CampLetterEntity[] = [];
    const participantsWithNonDeclinedLetter = new Set<string>();
    let dueTodayWithPhoto = 0;
    let dueTodayLate = 0;
    let outOfTurnusDatesCount = 0;

    for (const letter of liveLetters) {
      const participant = participantById.get(letter.participantId);

      if (participant === undefined) {
        continue;
      }

      if (letter.status !== 'declined') {
        participantsWithNonDeclinedLetter.add(letter.participantId);
      }

      if (letter.status === 'pending') {
        // Cancelled Participants are excluded from pending/print queues.
        if (participant.status !== 'registered') {
          continue;
        }

        if (letter.targetDeliveryDate < turnus.startDate || letter.targetDeliveryDate > turnus.endDate) {
          outOfTurnusDatesCount += 1;
        }

        if (letter.targetDeliveryDate <= today) {
          dueTodayLetters.push(letter);

          if (letter.photoFileId !== null) {
            dueTodayWithPhoto += 1;
          }

          if (letter.targetDeliveryDate < today) {
            dueTodayLate += 1;
          }
        } else {
          upcomingLetters.push(letter);
        }
      } else if (letter.status === 'printed') {
        printedLetters.push(letter);
      } else {
        declinedLetters.push(letter);
      }
    }

    const zeroLettersList: ZeroLettersParticipant[] = activeParticipants
      .filter((participant) => !participantsWithNonDeclinedLetter.has(participant.id))
      .map((participant) => {
        const oddilId = oddilyEnabled ? (oddilAssignments.get(participant.id) ?? null) : null;
        const oddil = oddilId === null ? undefined : oddilById.get(oddilId);

        return {
          participantId: participant.id,
          registrationId: participant.registrationId,
          firstName: participant.firstName,
          lastName: participant.lastName,
          oddilId,
          oddilName: oddil?.name ?? null,
          oddilPosition: oddil?.position ?? null,
        };
      })
      .sort((left, right) => {
        if (oddilyEnabled) {
          const leftPos = left.oddilPosition ?? Number.MAX_SAFE_INTEGER;
          const rightPos = right.oddilPosition ?? Number.MAX_SAFE_INTEGER;

          if (leftPos !== rightPos) {
            return leftPos - rightPos;
          }
        }

        const lastCmp = left.lastName.localeCompare(right.lastName, 'cs', { sensitivity: 'base' });

        if (lastCmp !== 0) {
          return lastCmp;
        }

        return left.firstName.localeCompare(right.firstName, 'cs', { sensitivity: 'base' });
      })
      .map(({ oddilPosition: _oddilPosition, ...rest }) => rest);

    let selectedEntities: CampLetterEntity[] = [];

    if (queue === 'due_today') {
      selectedEntities = this.sortEntitiesForPrint(
        dueTodayLetters,
        participantById,
        oddilById,
        oddilAssignments,
        oddilyEnabled,
      );
    } else if (queue === 'upcoming') {
      selectedEntities = [...upcomingLetters].sort((left, right) => {
        if (left.targetDeliveryDate !== right.targetDeliveryDate) {
          return left.targetDeliveryDate < right.targetDeliveryDate ? -1 : 1;
        }

        const leftParticipant = participantById.get(left.participantId);
        const rightParticipant = participantById.get(right.participantId);
        const lastCmp = (leftParticipant?.lastName ?? '').localeCompare(rightParticipant?.lastName ?? '', 'cs', {
          sensitivity: 'base',
        });

        if (lastCmp !== 0) {
          return lastCmp;
        }

        return (leftParticipant?.firstName ?? '').localeCompare(rightParticipant?.firstName ?? '', 'cs', {
          sensitivity: 'base',
        });
      });
    } else if (queue === 'printed') {
      selectedEntities = [...printedLetters].sort((left, right) => {
        const leftTime = left.printedAt?.getTime() ?? 0;
        const rightTime = right.printedAt?.getTime() ?? 0;

        if (leftTime !== rightTime) {
          return rightTime - leftTime;
        }

        return right.id.localeCompare(left.id);
      });
    } else if (queue === 'declined') {
      selectedEntities = [...declinedLetters].sort((left, right) => {
        const leftTime = left.declinedAt?.getTime() ?? 0;
        const rightTime = right.declinedAt?.getTime() ?? 0;

        if (leftTime !== rightTime) {
          return rightTime - leftTime;
        }

        return right.id.localeCompare(left.id);
      });
    }

    const letters = await this.presentAdminLetters(
      selectedEntities,
      participantById,
      oddilById,
      oddilAssignments,
      oddilyEnabled,
      turnus,
      today,
    );

    return {
      campId: camp.id,
      campName: camp.name,
      turnusId: turnus.id,
      turnusName: turnus.name,
      startDate: turnus.startDate,
      endDate: turnus.endDate,
      today,
      campLettersEnabled,
      oddilyEnabled,
      queue,
      counts: {
        dueToday: dueTodayLetters.length,
        dueTodayWithPhoto,
        dueTodayWithoutPhoto: dueTodayLetters.length - dueTodayWithPhoto,
        dueTodayLate,
        upcoming: upcomingLetters.length,
        printed: printedLetters.length,
        declined: declinedLetters.length,
        zeroLetters: zeroLettersList.length,
        outOfTurnusDates: outOfTurnusDatesCount,
      },
      letters,
      zeroLettersParticipants: queue === 'zero_letters' ? zeroLettersList : [],
    };
  }

  /**
   * Snapshot an exact set of eligible Camp letters under row locks, enqueue an async 2x A5 PDF job for those
   * exact snapshotted ids, and when `markPrinted` is true atomically transition only those exact ids to `printed`.
   * @param actor requesting admin or operator
   * @param turnusId Turnus id
   * @param body print mode, optional explicit letterIds and markPrinted flag
   * @throws {ForbiddenException} camp_letters_disabled when the Camp's campLetters module is off
   * @throws {NotFoundException} when an explicitly requested letter id does not exist in this Turnus
   * @throws {ConflictException} camp_letter_cancelled_participant or camp_letter_not_pending on invalid explicit ids
   * @throws {BadRequestException} camp_letter_print_empty when zero eligible letters match the requested mode
   */
  public async requestPrintBatch(actor: Actor, turnusId: string, body: PrintCampLettersBody): Promise<GeneratedPdfJob> {
    const adminId = this.requireAdminActor(actor);
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('campLetters')) {
      throw campLettersForbidden('camp_letters_disabled', 'Camp letters are disabled for this Camp');
    }

    const { participantById } = await this.loadTurnusParticipants(turnus.id);
    const now = this.clock.now();
    const today = pragueDateOf(now);
    let candidateLetters: CampLetterEntity[];

    if (body.letterIds !== undefined) {
      const uniqueIds = [...new Set(body.letterIds)];
      const locked = await this.campLetters.listByIdsForUpdate(turnus.id, uniqueIds);

      if (locked.length !== uniqueIds.length) {
        throw new NotFoundException();
      }

      for (const letter of locked) {
        const participant = participantById.get(letter.participantId);

        if (participant === undefined) {
          throw new NotFoundException();
        }

        if (participant.status !== 'registered') {
          throw campLettersConflict(
            'camp_letter_cancelled_participant',
            'Cannot print a Camp letter for a Cancelled Participant',
          );
        }

        if (letter.status === 'declined') {
          throw campLettersConflict('camp_letter_not_pending', 'Cannot print a declined Camp letter');
        }

        if (body.markPrinted && letter.status !== 'pending') {
          throw campLettersConflict(
            'camp_letter_not_pending',
            'Only pending Camp letters can be marked printed in a print batch',
          );
        }
      }

      candidateLetters = locked;
    } else {
      const lockedDue = await this.campLetters.listPendingDueForUpdate(turnus.id, today);

      candidateLetters = lockedDue.filter(
        (letter) => participantById.get(letter.participantId)?.status === 'registered',
      );
    }

    const matching = candidateLetters.filter((letter) =>
      matchesCampLetterPrintMode(letter.photoFileId !== null, body.mode),
    );

    if (matching.length === 0) {
      throw campLettersBadRequest('camp_letter_print_empty', 'No eligible Camp letters match the requested print mode');
    }

    // Cap each PDF batch to bound worker memory and Gotenberg payload size; sort deterministically first so
    // any remaining due-today letters stay pending for the next batch in Oddíl + surname order.
    let snapshotted = matching;

    if (matching.length > CAMP_LETTER_MAX_PRINT_BATCH_SIZE) {
      const sortByOddil = camp.modules.includes('oddily');
      const { oddilById, oddilAssignments } = sortByOddil
        ? await this.loadOddilContext(turnus.id, [...new Set(matching.map(({ participantId }) => participantId))])
        : {
            oddilById: new Map<string, { name: string; position: number }>(),
            oddilAssignments: new Map<string, string>(),
          };

      snapshotted = this.sortEntitiesForPrint(
        matching,
        participantById,
        oddilById,
        oddilAssignments,
        sortByOddil,
      ).slice(0, CAMP_LETTER_MAX_PRINT_BATCH_SIZE);
    }

    const snapshottedIds = snapshotted.map(({ id }) => id);
    const job = await this.pdfJobs.enqueue({
      kind: 'camp_letters_batch',
      campId: camp.id,
      turnusId: turnus.id,
      params: { mode: body.mode, letterIds: snapshottedIds },
      requestedByActorKind: 'admin',
      requestedByActorId: adminId,
    });

    if (body.markPrinted) {
      await this.campLetters.markPrinted(snapshottedIds, {
        printedAt: now,
        printedByAdminId: adminId,
        printBatchId: job.id,
        updatedAt: now,
      });
    }

    await this.audit.record(actor, {
      action: 'camp_letter.print',
      target: { type: 'turnus', id: turnus.id },
      change: {
        before: null,
        after: {
          printMode: body.mode,
          letterCount: String(snapshottedIds.length),
          markPrinted: body.markPrinted,
        },
      },
    });

    return job;
  }

  /**
   * Enqueue a 2-sample duplex alignment test sheet PDF for a Camp so staff can verify printer duplex alignment
   * before camp starts, audited.
   * @param actor requesting admin or operator
   * @param campId Camp id
   * @throws {ForbiddenException} camp_letters_disabled when the Camp's campLetters module is off
   */
  public async requestTestSheet(actor: Actor, campId: string): Promise<GeneratedPdfJob> {
    const adminId = this.requireAdminActor(actor);
    const camp = await this.camps.getByIdOrThrow(campId);

    if (!camp.modules.includes('campLetters')) {
      throw campLettersForbidden('camp_letters_disabled', 'Camp letters are disabled for this Camp');
    }

    const job = await this.pdfJobs.enqueue({
      kind: 'camp_letters_test_sheet',
      campId: camp.id,
      turnusId: null,
      params: {},
      requestedByActorKind: 'admin',
      requestedByActorId: adminId,
    });

    await this.audit.record(actor, {
      action: 'camp_letter.print',
      target: { type: 'camp', id: camp.id },
      change: {
        before: null,
        after: {
          printMode: 'test_sheet',
          letterCount: '2',
          markPrinted: false,
        },
      },
    });

    return job;
  }

  /**
   * Decline a pending Camp letter internally with an optional encrypted reason. Never sends any email to Guardians
   * or writers, and audits targeting the Participant without logging plaintext reason or letter content.
   * @param actor requesting admin or operator
   * @param letterId Camp letter id
   * @param body optional internal decline reason
   * @throws {NotFoundException} when no Camp letter has this id in the current Organisation
   * @throws {ForbiddenException} camp_letters_disabled when the Camp's campLetters module is off
   * @throws {ConflictException} camp_letter_not_pending when the letter is not pending
   */
  public async decline(actor: Actor, letterId: string, body: DeclineCampLetterBody): Promise<AdminCampLetter> {
    const adminId = this.requireAdminActor(actor);
    const letter = await this.campLetters.getByIdForUpdate(letterId);

    if (letter === null) {
      throw new NotFoundException();
    }

    const turnus = await this.turnusy.getByIdOrThrow(letter.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('campLetters')) {
      throw campLettersForbidden('camp_letters_disabled', 'Camp letters are disabled for this Camp');
    }

    if (letter.status !== 'pending') {
      throw campLettersConflict('camp_letter_not_pending', 'Only pending Camp letters can be declined');
    }

    const { participantById } = await this.loadTurnusParticipants(turnus.id);

    if (!participantById.has(letter.participantId)) {
      throw new NotFoundException();
    }

    const cipher = await this.encryption.cipher();
    const encryptedReason = body.reason === null ? null : cipher.encrypt(body.reason);
    const now = this.clock.now();
    const updated = await this.campLetters.decline(letter.id, {
      declinedAt: now,
      declinedByAdminId: adminId,
      encryptedDeclineReason: encryptedReason,
      updatedAt: now,
    });

    await this.audit.record(actor, {
      action: 'camp_letter.decline',
      target: { type: 'participant', id: letter.participantId },
      change: {
        before: {
          status: 'pending',
          targetDeliveryDate: letter.targetDeliveryDate,
          declineReason: null,
        },
        after: {
          status: 'declined',
          targetDeliveryDate: letter.targetDeliveryDate,
          declineReason: encryptedReason,
        },
      },
    });

    return this.presentSingleAdminLetter(updated, turnus, participantById, camp.modules.includes('oddily'));
  }

  /**
   * Restore a declined Camp letter back to pending, clearing its decline metadata and reason, audited.
   * @param actor requesting admin or operator
   * @param letterId Camp letter id
   * @throws {NotFoundException} when no Camp letter has this id in the current Organisation
   * @throws {ForbiddenException} camp_letters_disabled when the Camp's campLetters module is off
   * @throws {ConflictException} camp_letter_not_declined when the letter is not declined
   */
  public async restore(actor: Actor, letterId: string): Promise<AdminCampLetter> {
    this.requireAdminActor(actor);
    const letter = await this.campLetters.getByIdForUpdate(letterId);

    if (letter === null) {
      throw new NotFoundException();
    }

    const turnus = await this.turnusy.getByIdOrThrow(letter.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('campLetters')) {
      throw campLettersForbidden('camp_letters_disabled', 'Camp letters are disabled for this Camp');
    }

    if (letter.status !== 'declined') {
      throw campLettersConflict('camp_letter_not_declined', 'Only declined Camp letters can be restored');
    }

    const { participantById } = await this.loadTurnusParticipants(turnus.id);

    if (!participantById.has(letter.participantId)) {
      throw new NotFoundException();
    }

    const now = this.clock.now();
    const updated = await this.campLetters.restore(letter.id, { updatedAt: now });

    await this.audit.record(actor, {
      action: 'camp_letter.restore',
      target: { type: 'participant', id: letter.participantId },
      change: {
        before: {
          status: 'declined',
          targetDeliveryDate: letter.targetDeliveryDate,
          declineReason: letter.encryptedDeclineReason,
        },
        after: {
          status: 'pending',
          targetDeliveryDate: letter.targetDeliveryDate,
          declineReason: null,
        },
      },
    });

    return this.presentSingleAdminLetter(updated, turnus, participantById, camp.modules.includes('oddily'));
  }

  /**
   * Render a snapshotted Camp letter print batch PDF inside the background worker, resolving each Participant's
   * current Oddíl at print time and pairing front and back A4 pages safely for duplex printing.
   * @param job the pending PDF job row
   */
  private async renderBatch(job: GeneratedPdfJobRow): Promise<RenderedPdf | null> {
    if (job.turnusId === null) {
      return null;
    }

    const parsedResult = batchJobParamsSchema.safeParse(job.params);

    if (!parsedResult.success) {
      return null;
    }

    const parsed = parsedResult.data;
    const turnus = await this.turnusy.getById(job.turnusId);

    if (turnus === null) {
      return null;
    }

    const camp = await this.camps.getById(turnus.campId);

    if (camp === null) {
      return null;
    }

    const { participantById } = await this.loadTurnusParticipants(turnus.id);
    const fetched = await this.campLetters.listByIds(parsed.letterIds);
    // Render every snapshotted letter that still belongs to a live Registration in this Turnus; letters already
    // marked printed stay in the PDF even if their Participant is Cancelled before the worker runs so the PDF
    // contents and the printed state always match 1-to-1.
    const eligible = fetched.filter((letter) => {
      const participant = participantById.get(letter.participantId);

      if (letter.turnusId !== turnus.id || participant === undefined || letter.status === 'declined') {
        return false;
      }

      return letter.status === 'printed' || participant.status === 'registered';
    });

    if (eligible.length === 0) {
      return null;
    }

    const showOddil = camp.modules.includes('oddily');
    const participantIds = [...new Set(eligible.map(({ participantId }) => participantId))];
    const { oddilById, oddilAssignments } = showOddil
      ? await this.loadOddilContext(turnus.id, participantIds)
      : {
          oddilById: new Map<string, { name: string; position: number }>(),
          oddilAssignments: new Map<string, string>(),
        };

    const sorted = this.sortEntitiesForPrint(eligible, participantById, oddilById, oddilAssignments, showOddil);
    const cipher = await this.encryption.cipher();
    const includePhotos = isCampLetterDuplexMode(parsed.mode);
    const items: StationeryLetterItem[] = [];

    for (const letter of sorted) {
      const participant = participantById.get(letter.participantId);

      if (participant === undefined) {
        continue;
      }

      const payload = openCampLetterPayload(cipher, letter.encryptedPayload);
      const oddilId = showOddil ? (oddilAssignments.get(letter.participantId) ?? null) : null;
      const oddilName = oddilId === null ? null : (oddilById.get(oddilId)?.name ?? null);
      const photoDataUrl =
        includePhotos && letter.photoFileId !== null ? await this.readPhotoDataUrl(letter.photoFileId) : null;

      items.push({
        id: letter.id,
        participantFullName: `${participant.firstName} ${participant.lastName}`.trim(),
        oddilName,
        deliveryDateLabel: czechDate(letter.targetDeliveryDate),
        recipientTitle: payload.recipientTitle,
        body: payload.body,
        senderName: payload.senderName,
        photoDataUrl,
      });
    }

    const sheets = buildCampLetterPrintSheets(items, parsed.mode);
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const bytes = await this.documents.render(
      CampLettersStationeryDocument,
      {
        turnusName: turnus.name,
        showOddil,
        sheets,
      },
      branding,
    );

    return {
      fileName: `taborova-posta-${safeFileSlug(turnus.name)}.pdf`,
      bytes,
    };
  }

  /**
   * Render a 2-sample duplex alignment test sheet PDF for a Camp inside the background worker.
   * @param job the pending PDF job row
   */
  private async renderTestSheet(job: GeneratedPdfJobRow): Promise<RenderedPdf | null> {
    if (job.campId === null) {
      return null;
    }

    const camp = await this.camps.getById(job.campId);

    if (camp === null) {
      return null;
    }

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const todayLabel = czechDate(pragueDateOf(this.clock.now()));
    const showOddil = camp.modules.includes('oddily');
    const samples: StationeryLetterItem[] = [
      {
        id: 'test-sample-1',
        participantFullName: 'Anička Nováková',
        oddilName: showOddil ? 'Lišky' : null,
        deliveryDateLabel: todayLabel,
        recipientTitle: 'Ahoj Aničko! (horní polovina A4)',
        body: 'Tohle je první zkušební dopis pro kontrolu oboustranného tisku.\n\nPo vytištění listu na A4 na výšku oboustranně po delší straně zkontrolujte, že za tímto horním dopisem je na zadní straně fotka s popiskem „Anička Nováková“ a oba dopisy jdou čistě rozstřihnout po přerušované čáře uprostřed.',
        senderName: 'Maminka a tatínek',
        photoDataUrl: makeTestPostcardSvgDataUrl(
          branding.accentColour,
          'Zkušební fotka 1 - horní A5',
          'Patří za dopis pro Aničku Novákovou',
        ),
        isTestSample: true,
      },
      {
        id: 'test-sample-2',
        participantFullName: 'Tomáš Dvořák',
        oddilName: showOddil ? 'Medvědi' : null,
        deliveryDateLabel: todayLabel,
        recipientTitle: 'Ahoj Tome! (dolní polovina A4)',
        body: 'Tohle je druhý zkušební dopis pro kontrolu spodní poloviny listu.\n\nPokud jména na zadní straně nesedí se jmény na přední straně, přepněte v ovladači tiskárny překlápění na „po delší straně“ (long-edge).',
        senderName: 'Babička a děda',
        photoDataUrl: makeTestPostcardSvgDataUrl(
          branding.accentColour,
          'Zkušební fotka 2 - dolní A5',
          'Patří za dopis pro Tomáše Dvořáka',
        ),
        isTestSample: true,
      },
    ];
    const sheets = buildCampLetterPrintSheets(samples, 'duplex_all');
    const bytes = await this.documents.render(
      CampLettersStationeryDocument,
      {
        turnusName: 'Zkušební tisk',
        showOddil,
        isTestSheet: true,
        sheets,
      },
      branding,
    );

    return {
      fileName: `taborova-posta-zkusebni-list-${safeFileSlug(camp.name)}.pdf`,
      bytes,
    };
  }

  /**
   * Load live (non-erased) Registrations and Participants of a Turnus.
   * @param turnusId Turnus id
   */
  private async loadTurnusParticipants(turnusId: string): Promise<{
    readonly allParticipants: ParticipantEntity[];
    readonly participantById: Map<string, ParticipantEntity>;
    readonly activeParticipants: ParticipantEntity[];
  }> {
    const registrations = (await this.registrations.listByTurnus(turnusId)).filter(({ erasedAt }) => erasedAt === null);
    const allParticipants = await this.registrations.listParticipantsOf(registrations.map(({ id }) => id));
    const participantById = new Map(allParticipants.map((participant) => [participant.id, participant]));
    const activeParticipants = allParticipants.filter(({ status }) => status === 'registered');

    return { allParticipants, participantById, activeParticipants };
  }

  /**
   * Load Oddíly and Participant assignments for a Turnus.
   * @param turnusId Turnus id
   * @param participantIds Participant ids
   */
  private async loadOddilContext(
    turnusId: string,
    participantIds: readonly string[],
  ): Promise<{
    readonly oddilById: Map<string, { readonly name: string; readonly position: number }>;
    readonly oddilAssignments: Map<string, string>;
  }> {
    const groups = await this.oddily.listByTurnus(turnusId);
    const oddilById = new Map(groups.map((oddil) => [oddil.id, { name: oddil.name, position: oddil.position }]));
    const oddilAssignments = await this.oddily.listAssignmentsOf(participantIds);

    return { oddilById, oddilAssignments };
  }

  /**
   * Sort CampLetterEntity rows by Oddíl (when active), surname, first name, target delivery date and creation time.
   * @param letters entities to sort
   * @param participantById Participants indexed by id
   * @param oddilById Oddíly indexed by id
   * @param oddilAssignments Participant -> Oddíl map
   * @param sortByOddil whether Oddíly ordering is active
   */
  private sortEntitiesForPrint(
    letters: readonly CampLetterEntity[],
    participantById: ReadonlyMap<string, ParticipantEntity>,
    oddilById: ReadonlyMap<string, { readonly name: string; readonly position: number }>,
    oddilAssignments: ReadonlyMap<string, string>,
    sortByOddil: boolean,
  ): CampLetterEntity[] {
    const wrapped = letters.map((entity) => {
      const participant = participantById.get(entity.participantId);
      const oddilId = sortByOddil ? (oddilAssignments.get(entity.participantId) ?? null) : null;
      const oddil = oddilId === null ? undefined : oddilById.get(oddilId);

      return {
        entity,
        id: entity.id,
        oddilPosition: oddil?.position ?? null,
        oddilName: oddil?.name ?? null,
        lastName: participant?.lastName ?? '',
        firstName: participant?.firstName ?? '',
        targetDeliveryDate: entity.targetDeliveryDate,
        createdAt: entity.createdAt.toISOString(),
      };
    });

    return sortCampLettersForPrint(wrapped, { sortByOddil }).map(({ entity }) => entity);
  }

  /**
   * Decrypt and shape a list of Camp letter entities for the admin moderation UI.
   * @param letters entities to present
   * @param participantById Participants indexed by id
   * @param oddilById Oddíly indexed by id
   * @param oddilAssignments Participant -> Oddíl map
   * @param oddilyEnabled whether Oddíly is enabled on the Camp
   * @param turnus Turnus dates for out-of-dates flagging
   * @param today YYYY-MM-DD today in Prague
   */
  private async presentAdminLetters(
    letters: readonly CampLetterEntity[],
    participantById: ReadonlyMap<string, ParticipantEntity>,
    oddilById: ReadonlyMap<string, { readonly name: string; readonly position: number }>,
    oddilAssignments: ReadonlyMap<string, string>,
    oddilyEnabled: boolean,
    turnus: { readonly startDate: string; readonly endDate: string },
    today: string,
  ): Promise<AdminCampLetter[]> {
    if (letters.length === 0) {
      return [];
    }

    const cipher = await this.encryption.cipher();
    const adminIds = [
      ...new Set(
        letters.flatMap((letter) => [
          ...(letter.printedByAdminId === null ? [] : [letter.printedByAdminId]),
          ...(letter.declinedByAdminId === null ? [] : [letter.declinedByAdminId]),
        ]),
      ),
    ];
    const people = await this.admins.listPeopleByIds(adminIds);
    const photoLinks = new Map<string, FileLink>();

    for (const letter of letters) {
      if (letter.photoFileId !== null && !photoLinks.has(letter.photoFileId)) {
        try {
          photoLinks.set(letter.photoFileId, await this.files.link(letter.photoFileId));
        } catch (error: unknown) {
          if (error instanceof NotFoundException) {
            this.logger.warn(`Missing Camp letter photo file ${letter.photoFileId} for letter ${letter.id}`);
          } else {
            throw error;
          }
        }
      }
    }

    return letters.flatMap((letter) => {
      const participant = participantById.get(letter.participantId);

      if (participant === undefined) {
        return [];
      }

      const payload = openCampLetterPayload(cipher, letter.encryptedPayload);
      const declineReason =
        letter.encryptedDeclineReason === null ? null : cipher.decrypt(letter.encryptedDeclineReason);
      const oddilId = oddilyEnabled ? (oddilAssignments.get(letter.participantId) ?? null) : null;
      const oddilName = oddilId === null ? null : (oddilById.get(oddilId)?.name ?? null);
      const isPending = letter.status === 'pending';

      return [
        {
          id: letter.id,
          turnusId: letter.turnusId,
          participantId: letter.participantId,
          registrationId: participant.registrationId,
          participantFirstName: participant.firstName,
          participantLastName: participant.lastName,
          participantStatus: participant.status,
          oddilId,
          oddilName,
          targetDeliveryDate: letter.targetDeliveryDate,
          status: letter.status,
          writerKind: letter.writerKind,
          writerEmail: letter.writerEmail,
          recipientTitle: payload.recipientTitle,
          body: payload.body,
          senderName: payload.senderName,
          hasPhoto: letter.photoFileId !== null,
          photo: letter.photoFileId === null ? null : (photoLinks.get(letter.photoFileId) ?? null),
          isLate: isPending && letter.targetDeliveryDate < today,
          outOfTurnusDates:
            isPending && (letter.targetDeliveryDate < turnus.startDate || letter.targetDeliveryDate > turnus.endDate),
          printedAt: letter.printedAt?.toISOString() ?? null,
          printedByName:
            letter.printedByAdminId === null ? null : formatPersonName(people.get(letter.printedByAdminId)),
          printBatchId: letter.printBatchId,
          declinedAt: letter.declinedAt?.toISOString() ?? null,
          declinedByName:
            letter.declinedByAdminId === null ? null : formatPersonName(people.get(letter.declinedByAdminId)),
          declineReason,
          createdAt: letter.createdAt.toISOString(),
          updatedAt: letter.updatedAt.toISOString(),
        },
      ];
    });
  }

  /**
   * Present a single updated Camp letter entity for decline/restore responses.
   * @param letter updated Camp letter entity
   * @param turnus its Turnus
   * @param participantById Participants indexed by id
   * @param oddilyEnabled whether Oddíly is enabled on the Camp
   * @throws {NotFoundException} when the letter's Participant no longer exists
   */
  private async presentSingleAdminLetter(
    letter: CampLetterEntity,
    turnus: { readonly id: string; readonly startDate: string; readonly endDate: string },
    participantById: ReadonlyMap<string, ParticipantEntity>,
    oddilyEnabled: boolean,
  ): Promise<AdminCampLetter> {
    const { oddilById, oddilAssignments } = oddilyEnabled
      ? await this.loadOddilContext(turnus.id, [letter.participantId])
      : {
          oddilById: new Map<string, { name: string; position: number }>(),
          oddilAssignments: new Map<string, string>(),
        };
    const today = pragueDateOf(this.clock.now());
    const [dto] = await this.presentAdminLetters(
      [letter],
      participantById,
      oddilById,
      oddilAssignments,
      oddilyEnabled,
      turnus,
      today,
    );

    if (dto === undefined) {
      throw new NotFoundException();
    }

    return dto;
  }

  /**
   * Read and inline a Camp letter's decrypted photo as a data URL for Gotenberg rendering.
   * @param fileId stored photo file id
   */
  private async readPhotoDataUrl(fileId: string): Promise<string | null> {
    const photo = await this.files.read(fileId).catch((error: unknown) => {
      if (error instanceof NotFoundException) {
        return null;
      }

      throw error;
    });

    if (photo === null || !photo.contentType.startsWith('image/')) {
      this.logger.warn(`Camp letter photo file ${fileId} is missing or no image`);

      return null;
    }

    return `data:${photo.contentType};base64,${photo.bytes.toString('base64')}`;
  }

  /**
   * Extract the requesting admin id from an admin or support operator actor.
   * @param actor requesting actor
   * @throws {Error} when called without an admin or operator identity
   */
  private requireAdminActor(actor: Actor): string {
    if (actor.kind === 'admin' || actor.kind === 'operator') {
      return actor.identity;
    }

    throw new Error('Expected an admin or operator actor');
  }
}
